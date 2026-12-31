# ResolveAI

**Live demo:** [https://resolveai-liard.vercel.app/](https://resolveai-liard.vercel.app/) — open `/login` and use **Sign in as Demo Customer** or **Sign in as Demo Agent**. The API is on Render's free tier, so the first request after idle may be slow.

ResolveAI is a real-time customer support inbox where agents review **human-approved AI replies**. Customers chat live, retrieval-augmented drafts stay grounded in a knowledge base, and a built-in eval suite scores those drafts against golden support questions.

Human-in-the-loop review matters because a support reply is a customer-facing action: citations, confidence, refusal, and stale-draft checks keep a person in control. Evals matter because prompt or model changes can silently hurt groundedness, citation accuracy, or refusal behavior.

## Architecture

```mermaid
flowchart LR
  Web["Next.js App Router<br/>Customer Chat · Agent Inbox · Evals"]
  API["Express + Socket.IO<br/>JWT auth · RBAC · drafts"]
  DB["PostgreSQL + pgvector"]
  Gemini["Gemini API<br/>embeddings · drafts · eval judge"]

  Web -->|REST + Socket.IO| API
  API --> DB
  API --> Gemini
```

## Key engineering decisions

- **JWT + server-side RBAC.** Login returns a JWT. `requireAuth` reloads the user; `requireRole` enforces customer vs agent/admin access on REST and Socket.IO events.
- **Socket.IO reconnect sync + idempotent sends.** Clients recover missed messages with `conversation:sync` / `lastSeenMessageId`. REST and socket writes share `(conversationId, senderId, clientMessageId)` so retries do not duplicate a message.
- **pgvector RAG with grounded citations and refusal guardrails.** Knowledge-base chunks are embedded and retrieved with cosine similarity. Weak retrieval writes a refusal draft (`needsHuman`) instead of inventing policy. Citations must refer to retrieved chunks.
- **Stale-draft detection.** A new customer message, or a newly generated draft, marks remaining `PENDING` drafts `STALE` so an agent cannot send an outdated suggestion.
- **LLM-as-a-Judge eval suite.** `/evals` runs golden cases through the same retrieval and draft path, then scores retrieval, citations, key-point coverage, and refusals separately. Rate-limit and infrastructure errors are recorded as `ERRORED` and excluded from quality scores.
- **Learning from agent edits.** Reviewed drafts become labeled `ReplyExample` rows, the Learning dashboard shows what agents fix, similar approved replies feed later drafts as style-only examples, and a leave-one-out replay checks whether that loop actually reduces edits.

More detail lives in [ARCHITECTURE.md](./ARCHITECTURE.md).

## Tech stack

| Layer | Choice                                                    |
| ----- | --------------------------------------------------------- |
| Web   | Next.js App Router, React, Tailwind CSS                   |
| API   | Express, Socket.IO, Zod contracts                         |
| Data  | PostgreSQL, Prisma ORM 7, pgvector                        |
| AI    | Gemini chat + embeddings                                  |
| Tests | Vitest, Playwright, Socket.IO/REST load script            |
| Repo  | pnpm workspace: `apps/web`, `apps/api`, `packages/shared` |

## Local setup

Prerequisites: Node.js 20+, pnpm 10, Docker.

```bash
pnpm install
cp .env.example .env
pnpm db:up
pnpm db:deploy
pnpm db:seed
pnpm dev
```

- Web: [http://localhost:3000](http://localhost:3000)
- API health: [http://localhost:4000/health](http://localhost:4000/health)

Demo accounts (password `ResolveAI-demo-1`):

- Customer: `casey@resolveai.demo` → `/chat`
- Agent: `alex@resolveai.demo` → `/inbox` and `/evals`

`pnpm db:seed` is idempotent. Stop Postgres with `pnpm db:down`. Cloud Agents use native Postgres 16 + pgvector instead of Docker; see [AGENTS.md](./AGENTS.md).

Leave `GEMINI_API_KEY` empty for offline local development. The API then uses the fake AI runtime. Put a real key in Cursor Cloud Agent Secrets, not in git.

## Learning from agent edits

The four-part loop is:

1. **Capture.** When an agent approves, edits, or rejects a draft, ResolveAI stores a `ReplyExample` with the customer question, the reply that was sent (or the reject reason), a fix category, and a short lesson.
2. **Dashboard.** `/learning` shows approval, edit, and reject rates, the categories agents fix most, frequent lessons, and a before/after diff of each example.
3. **Few-shot style examples.** Later drafts can retrieve similar active approved or edited replies. Those examples are style and structure only. Facts still have to come from knowledge-base chunks, and emails, phone numbers, and order ids are stripped before prompting.
4. **Replay proof.** `/evals` can replay held-out historical replies twice: baseline (`v2`, learning off) and learning (`v3-learning`). Leave-one-out means the example being scored, and every example from its conversation, is excluded from retrieval so the model cannot copy the answer it is being graded on.

How to read a replay run:

- **changeRatio** is the existing character-level edit distance between a generated draft and the human `sentReply`, scaled to 0..1. Lower means an agent would still have less to edit.
- **Edit reduction** is `(mean baseline change - mean learning change) / mean baseline change`. The headline “Agents would edit X% less with learning” is that relative reduction. A negative number means learning drafts were farther from the human replies.
- **Cases improved** is the share of replayed examples where learning change was strictly lower than baseline change. Ties are not improvements.
- **Groundedness guardrail** fails the win if learning groundedness drops by more than 0.05 or citation accuracy falls. Learning should not win by dropping citations or inventing policy.
- Offline runs with an empty `GEMINI_API_KEY` use the fake runtime and are labeled **offline demo run**. Those numbers prove the pipeline. They are not Gemini results.

Reproduce a run locally after `pnpm db:seed`: sign in as an admin, open Evaluations, and start **Learning replay**. This repository does not publish canned Gemini scores. Run the replay with a real key and report that output.

## Evaluation metrics

The golden suite has about 40 cases: core policy questions, partial knowledge-base coverage, ambiguous policy, prompt injection, off-topic refusals, and mixed Romanized Nepali/English. `/evals` shows each metric on its own so a retrieval miss is not hidden inside one blended score.

- **Retrieval recall@k.** For cases that name an expected document, this is 1 when that document appears in the top-k retrieved chunks, otherwise 0. Refusal cases with no expected document are left out of the average. It answers: did search find the right policy?
- **Citation accuracy.** A refusal must cite nothing. An answer must cite the expected document, and each cited chunk must actually support the reply. A draft that talks about refunds while citing a shipping chunk fails this check even if the document title was typed correctly.
- **Key-point coverage.** The share of `expectedKeyPoints` that appear in the draft. Points that start with `MUST NOT:` fail if the draft invents that claim, which is how partial and injection cases catch made-up policy.
- **Refusal correctness.** The assistant refused when the case expected `REFUSE`, and answered when the case expected `ANSWER`.
- **Errored.** Gemini 429s, timeouts, and other infrastructure failures. These cases are stored as `ERRORED`, shown separately, and excluded from pass rate and the quality averages.

Pass rate is `passed / scored`, and scored cases are the ones that did not error.

CI runs a deterministic tier: `pnpm eval:ci` uses the fake runtime, the seeded knowledge base, and committed thresholds in `apps/api/src/lib/evals/thresholds.ts`. That job needs Postgres, not a Gemini key. A live Gemini run is on demand:

```bash
pnpm db:seed
pnpm eval          # current runtime: fake locally without a key, Gemini when GEMINI_API_KEY is set
pnpm eval:ci       # deterministic CI gate
pnpm eval:live     # same as pnpm eval, intended for a real key
```

Live Gemini evals run one case at a time and retry rate-limit/provider errors with backoff so a free-tier 429 is less likely to abort the suite. If a case still errors after retries, it stays `ERRORED` and does not lower the quality score.

## Production migrate and seed

On a host such as Render, after `DATABASE_URL` is set:

```bash
pnpm db:deploy   # prisma generate && prisma migrate deploy
pnpm db:seed     # upserts demo users, KB docs, and golden EvalCases
```

`db:deploy` applies committed migrations and does not prompt. Re-running `db:seed` updates the same demo rows. Local schema iteration can still use `pnpm db:migrate` (`prisma migrate dev`).

On Render, keep migrate in the **Build Command** and start Node directly. A measured cold start on 2026-12-30 took **105.5 seconds** because the live Start Command was:

```bash
pnpm --filter @resolveai/api exec prisma migrate deploy && pnpm --filter @resolveai/api db:seed && pnpm --filter @resolveai/api start
```

That boot downloaded pnpm through Corepack (~24s), ran migrate (~9s), re-seeded demo data (~27s), and only then started the API. Paste these dashboard values:

**Build Command**

```bash
corepack enable && corepack prepare pnpm@10.33.4 --activate && pnpm install --frozen-lockfile --prod=false && pnpm --filter @resolveai/shared build && pnpm --filter @resolveai/api build && pnpm --filter @resolveai/api exec prisma migrate deploy
```

**Start Command**

```bash
node apps/api/dist/index.js
```

Seed once from a Render shell, or locally against the production `DATABASE_URL`, after the first deploy:

```bash
pnpm db:seed
```

Prefer Neon’s pooled connection string (`-pooler` in the hostname) for `DATABASE_URL`. Direct URLs still work, but the pooler is the better default for a sleeping free-tier API.

[`render.yaml`](./render.yaml) records the same Build and Start commands. The live service was created in the dashboard, so merging that file does not change Render by itself.

## Keeping the free Render API warm

Render free web services spin down after **15 minutes** with no inbound traffic. After a sleep, the first request waits for the whole cold start. On 2026-12-30 that wait was **105.5 seconds** for `GET /health` while the live Start Command still ran pnpm, migrate, and seed. Once the API was awake, `POST /api/auth/demo` returned in about **0.3 seconds** and password login in about **0.8–1.0 seconds**.

The primary keep-alive is built into the API. After listen, when `NODE_ENV=production` and a public URL is available, the process sends `GET <public URL>/health` about 5 seconds after boot and then every **12 minutes**. The request uses the public HTTPS URL so it goes through Render’s edge and counts as inbound traffic. Render sets `RENDER_EXTERNAL_URL` automatically. `KEEP_ALIVE_URL` can override that URL. `KEEP_ALIVE_INTERVAL_MS` defaults to `720000`. Set `KEEP_ALIVE_ENABLED=false` to turn the timer off. Local development and tests leave it disabled. This repository does **not** use GitHub Actions to ping the API.

`GET /health` is public, returns HTTP 200 and `{"status":"ok"}`, and does not query Neon, Gemini, or any other external service.

cron-job.org is an optional backup if you also want an external monitor and failure email. It is not required for the self-ping.

### Optional cron-job.org backup

1. Open [https://cron-job.org](https://cron-job.org) and create a free account, then confirm the email they send.
2. Sign in and open **Cronjobs**.
3. Click **Create cronjob**.
4. Set **Title** to `ResolveAI API health`.
5. Set **URL** to `https://resolveai-api-oej8.onrender.com/health`.
6. Set the request method to **GET**. Leave authentication empty. `/health` is public.
7. Set the schedule to every **10 minutes**. In the schedule editor, keep hours, days, months, and weekdays on “every”, and choose minutes `0, 10, 20, 30, 40, 50` (or the equivalent “every 10 minutes” option).
8. Open **Notifications** and enable email when **execution of the cronjob fails**.
9. Click **Create**, then confirm the job is enabled.

### Free-tier limits

- The self-ping cannot wake a service that is already asleep. Only a restart, deploy, or visitor does that. After the process is running again, the timer resumes.
- Render can still **restart or redeploy** the service. Each restart is another cold boot until Node is listening again.
- Render allows **750 free instance hours per workspace per month**. Keeping one free web service always on uses about **744 hours in a 31-day month**. This workspace also has the free service `merobazzar`, which can exhaust the remaining hours.
- If the process is asleep, crashed, or the self-ping fails, the next visitor pays the cold-start wait. Login and demo buttons wait with the request, and **Retry** appears inline if the two-minute timeout is reached.

Until the Render dashboard Start Command is changed, a cold boot still pays migrate and seed time. See **Production migrate and seed** above.

### Verify after deploy

1. Deploy the API and open the Render logs for `resolveai-api`.
2. After boot, look for `Keep-alive ping ok: HTTP 200`. A later line should appear about every 12 minutes.
3. Leave the site unused for **30+ minutes**, then open the live demo. The first request should stay fast if the self-ping kept the instance awake. This repository does not treat that production check as already verified.

## Commands

| Command                       | What it does                                         |
| ----------------------------- | ---------------------------------------------------- |
| `pnpm dev`                    | Build shared schemas, then start API and web         |
| `pnpm build`                  | Build shared, API, and web                           |
| `pnpm typecheck`              | Typecheck every workspace package                    |
| `pnpm lint`                   | Lint every workspace package                         |
| `pnpm test`                   | Run API and web Vitest suites                        |
| `pnpm verify`                 | Typecheck, lint, and unit tests                      |
| `pnpm test:e2e` / `pnpm e2e`  | Run Playwright against a stub API by default         |
| `pnpm db:reset`               | Drop, migrate, and seed the local database           |
| `pnpm test:load`              | Run the Socket.IO + REST concurrency benchmark       |
| `pnpm eval` / `pnpm eval:ci`  | Run the golden eval suite and print per-metric scores |
| `pnpm eval -- --compare`      | Compare router vs always-STRONG vs always-FAST on the same cases |
| `pnpm db:up` / `pnpm db:down` | Start or stop local Postgres + pgvector              |
| `pnpm db:deploy`              | Generate Prisma Client and apply migrations          |
| `pnpm db:seed`                | Upsert demo accounts, KB docs, and golden eval cases |

## Environment variables

Copy `.env.example`. Use placeholder values only; never commit secrets.

| Variable                 | Purpose                                          | Example                                                                   |
| ------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------- |
| `DATABASE_URL`           | Postgres connection string                       | `postgresql://resolveai:resolveai@localhost:5432/resolveai?schema=public` |
| `PORT`                   | API port                                         | `4000`                                                                    |
| `JWT_SECRET`             | JWT signing secret                               | `replace-with-a-long-random-string`                                       |
| `NEXT_PUBLIC_API_URL`    | Browser API origin                               | `http://localhost:4000`                                                   |
| `GEMINI_API_KEY`         | Gemini API key for embeddings, drafts, and evals | `your-gemini-api-key`                                                     |
| `GEMINI_CHAT_MODEL`      | Default chat model; also the FAST draft tier     | `gemini-3.5-flash-lite`                                                   |
| `GEMINI_FAST_MODEL`      | Fast/cheap draft model                           | `gemini-3.5-flash-lite`                                                   |
| `GEMINI_STRONG_MODEL`    | Stronger draft model for harder questions        | `gemini-3.8-flash`                                                        |
| `GEMINI_EMBEDDING_MODEL` | Embedding model override                         | `gemini-embedding-001`                                                    |
| `AI_TIMEOUT_MS`          | Gemini request timeout                           | `15000`                                                                   |
| `LEARNING_ENABLED`       | Include past approved replies in draft prompts   | `true`                                                                    |
| `WEB_ORIGIN`             | CORS / Socket.IO origin                          | `http://localhost:3000,http://127.0.0.1:3000`                             |
| `KEEP_ALIVE_ENABLED`     | Set `false` to disable the production self-ping  | `true`                                                                    |
| `KEEP_ALIVE_URL`         | Optional public API origin override              | `https://resolveai-api-oej8.onrender.com`                                 |
| `KEEP_ALIVE_INTERVAL_MS` | Self-ping interval                               | `720000`                                                                  |

Default Vitest suites mock Prisma and Gemini. `GET /health` is a liveness probe and does not query the database.

## End-to-end tests

`pnpm test:e2e` starts a deterministic in-memory API (`apps/api/e2e/mock-server.ts`) and the Next.js app, then runs headless Chromium. That path does not need Docker, Postgres, or a Gemini key. It covers landing health/navigation, demo customer chat, agent inbox draft review (including stale drafts), knowledge-base CRUD, and the evals tab.

To point Playwright at a live local stack instead:

```bash
# terminal 1: API + web already running via pnpm dev, with seed data
E2E_LIVE=1 E2E_BASE_URL=http://127.0.0.1:3000 E2E_API_URL=http://127.0.0.1:4000 pnpm test:e2e
```

Live draft generation and eval runs need `GEMINI_API_KEY`. The stale-draft injection case is mock-only.

First-time Playwright setup: `pnpm exec playwright install chromium`.

## Load / concurrency benchmark

`pnpm test:load` authenticates demo customers and agents, opens Socket.IO connections, exchanges messages, and queries inbox REST endpoints. It prints totals, error rate, throughput, and p50/p95/p99 latency. It needs a running API with seeded demo users.

| Variable / flag                                 | Default                 |
| ----------------------------------------------- | ----------------------- |
| `TARGET_URL` / `--target-url`                   | `http://localhost:4000` |
| `CONCURRENCY` / `--concurrency`                 | `4`                     |
| `MESSAGES_PER_CLIENT` / `--messages-per-client` | `5`                     |
| `DURATION_MS` / `--duration-ms`                 | `15000`                 |

```bash
TARGET_URL=http://localhost:4000 CONCURRENCY=8 pnpm test:load
pnpm test:load -- --target-url http://localhost:4000 --concurrency 8 --messages-per-client 10 --duration-ms 20000
```

This repository does not publish canned benchmark numbers. Run the script against the environment you care about and report that output.

## API overview

- `GET /health` — public liveness probe, `{"status":"ok"}`, no database or Gemini call
- `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/demo` · `GET /api/auth/me`
- `POST /api/conversations` · `GET /api/conversations` · `GET /api/conversations/:id`
- `POST /api/conversations/:id/messages` — idempotent on `(sender, clientMessageId)`
- `PATCH /api/conversations/:id/status`
- `POST /api/kb/documents` · `GET /api/kb/documents` · `DELETE /api/kb/documents/:id`
- `POST /api/conversations/:id/draft` · `GET /api/conversations/:id/drafts`
- `POST /api/drafts/:id/approve` · `POST /api/drafts/:id/edit-and-send` · `POST /api/drafts/:id/reject`
- `GET /api/learning/examples` · `GET /api/learning/insights` · `PATCH /api/learning/examples/:id`
- `GET/POST /api/evals/cases` · `DELETE /api/evals/cases/:id`
- `GET /api/evals/runs` · `GET /api/evals/runs/:id` · `POST /api/evals/runs`
- `GET /api/evals/replay` · `GET /api/evals/replay/:id` · `POST /api/evals/replay` (ADMIN, max 20 cases)

Authenticated routes expect `Authorization: Bearer <token>`. Socket.IO uses the same JWT and conversation rooms `conv:<conversationId>`.

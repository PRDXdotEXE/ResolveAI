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
- **LLM-as-a-Judge eval suite.** `/evals` runs golden cases through the same retrieval and draft path, then scores refusal/citation checks plus Gemini groundedness and relevance.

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

Render free web services spin down after **15 minutes** with no inbound traffic. After a sleep, sign-in waits for the whole cold start. On 2026-12-30 that wait was **105.5 seconds** for `GET /health`. Once the API was awake, `POST /api/auth/demo` returned in about **0.3 seconds** and password login in about **0.8–1.0 seconds**.

This repo includes a GitHub Actions workflow, [`.github/workflows/keep-render-awake.yml`](.github/workflows/keep-render-awake.yml), that `GET`s the public `/health` URL every **5 minutes**. The job keeps retrying through `502` responses for up to 3 minutes, because a cold boot can outlast a short curl retry loop.

- The workflow uses the repository variable `RENDER_HEALTH_URL` when it is set, and otherwise falls back to `https://resolveai-api-oej8.onrender.com/health`.
- `/health` is public and cheap: it runs `SELECT 1` and a pgvector extension check. It does not call Gemini.
- GitHub scheduled workflows can start late or skip runs. From 2026-12-29 13:46 UTC to 2026-12-30 01:50 UTC the previous 10-minute workflow ran only three times, with gaps of about 7 hours and 5 hours. Two of those runs failed after ~52 seconds of `502`s, which is shorter than the measured 105-second boot.
- GitHub also **auto-disables** scheduled workflows after 60 days of no repository activity. Re-enable the workflow from the Actions tab if that happens.
- One always-on free Render web service uses about 720 hours in a 30-day month, which fits inside Render’s **750 free instance hours/month**.
- Required backup: point a free external monitor (UptimeRobot or cron-job.org) at `https://resolveai-api-oej8.onrender.com/health` every 5 minutes. GitHub cron alone is not reliable enough to keep the free instance awake.
- Vercel Hobby cron jobs run once per day, so they cannot replace a 5-minute ping.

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
| `GEMINI_CHAT_MODEL`      | Chat model override                              | `gemini-3.5-flash-lite`                                                   |
| `GEMINI_EMBEDDING_MODEL` | Embedding model override                         | `gemini-embedding-001`                                                    |
| `AI_TIMEOUT_MS`          | Gemini request timeout                           | `15000`                                                                   |
| `LEARNING_ENABLED`       | Include past approved replies in draft prompts   | `true`                                                                    |
| `WEB_ORIGIN`             | CORS / Socket.IO origin                          | `http://localhost:3000,http://127.0.0.1:3000`                             |

Default Vitest suites mock Prisma and Gemini. Set `RUN_DB_TESTS=1` to enable the live `/health` database test.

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

- `GET /health` — database `SELECT 1` plus pgvector extension check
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

Authenticated routes expect `Authorization: Bearer <token>`. Socket.IO uses the same JWT and conversation rooms `conv:<conversationId>`.

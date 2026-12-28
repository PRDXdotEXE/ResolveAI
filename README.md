# ResolveAI

Real-time customer support inbox with human-approved AI replies and an evaluation tab.

This repository is a pnpm TypeScript monorepo. Step 1 scaffolded the apps, shared schemas, local Postgres with pgvector, tests, and CI. Step 2 adds the inbox schema, JWT authentication with server-side RBAC, and the conversations/messages REST API. Step 3 adds authenticated Socket.IO messaging, typing indicators, read receipts, and reconnect recovery. Step 4 adds knowledge-base upload, pgvector retrieval, and human-approved Gemini drafts. Step 5 adds the clickable Customer Chat, HITL Agent Inbox, and Knowledge Base UI. Step 6 adds the agent Evals tab, golden-case scoring, and Gemini model defaults.

Prisma ORM 7 is pinned so the project keeps `apps/api/prisma/schema.prisma`. pgvector is enabled there with `previewFeatures = ["postgresqlExtensions"]` and `extensions = [vector]`.

## Prerequisites

- Node.js 20 or newer
- pnpm 10
- Docker (for local PostgreSQL + pgvector)

## Repository layout

```text
apps/web          Next.js App Router UI
apps/api          Express + Socket.IO API
packages/shared   Zod schemas shared by web and api
```

## Local setup

```bash
# 1. Install dependencies
pnpm install

# 2. Copy environment defaults (do not commit .env)
cp .env.example .env

# 3. Start PostgreSQL with pgvector
pnpm db:up

# 4. Generate the Prisma client and apply the schema
pnpm --filter @resolveai/api prisma:generate
pnpm --filter @resolveai/api exec prisma migrate deploy

# 5. Seed a demo customer, agent, conversation, and sample KB documents
pnpm db:seed

# 6. Run the API and web app together
pnpm dev
```

Then open:

- Web: [http://localhost:3000](http://localhost:3000)
- API health: [http://localhost:4000/health](http://localhost:4000/health)

Use **Sign in as Demo Customer** or **Sign in as Demo Agent** on `/login`, `/chat`, or `/inbox`. Seeded demo accounts (password `ResolveAI-demo-1`):

- Customer: `casey@resolveai.demo`
- Agent: `alex@resolveai.demo`

Customer Chat lives at `/chat`. The agent workspace, AI draft review, and knowledge-base manager live at `/inbox`. Golden-case evaluation lives at `/evals`.

Stop the database with `pnpm db:down`.

## Useful commands

| Command          | What it does                                               |
| ---------------- | ---------------------------------------------------------- |
| `pnpm dev`       | Build shared schemas, then start API and web               |
| `pnpm build`     | Build shared, API, and web                                 |
| `pnpm lint`      | Lint every workspace package                               |
| `pnpm typecheck` | Typecheck every workspace package                          |
| `pnpm test`      | Run API and web Vitest suites                              |
| `pnpm db:up`     | Start local Postgres + pgvector                            |
| `pnpm db:down`   | Stop the local database                                    |
| `pnpm db:seed`   | Insert demo users, a sample conversation, and KB documents |

## API overview

- `GET /health` — database `SELECT 1` plus pgvector extension check
- `POST /api/auth/register` — create a customer account
- `POST /api/auth/login` — exchange email and password for a JWT
- `POST /api/auth/demo` — sign in as the seeded demo customer or agent
- `GET /api/auth/me` — current authenticated user
- `POST /api/conversations` — customer creates a conversation
- `GET /api/conversations` — cursor-paginated conversation list
- `GET /api/conversations/:id` — conversation details and messages (`after` returns messages created after that message id)
- `POST /api/conversations/:id/messages` — send a message, idempotent on `(sender, clientMessageId)`
- `PATCH /api/conversations/:id/status` — agent/admin status updates
- `POST /api/kb/documents` — agent/admin upload; chunks and embeds the document
- `GET /api/kb/documents` — list knowledge-base documents with chunk counts
- `DELETE /api/kb/documents/:id` — delete a document and its chunks
- `POST /api/conversations/:id/draft` — retrieve KB context and generate a grounded Gemini draft
- `GET /api/conversations/:id/drafts` — list drafts newest-first
- `POST /api/drafts/:id/approve` — send the pending draft as an agent message
- `POST /api/drafts/:id/edit-and-send` — send an edited body and store the edit summary
- `POST /api/drafts/:id/reject` — reject a pending draft without messaging the customer
- `GET /api/evals/cases` — list golden eval cases
- `POST /api/evals/cases` — create a golden eval case
- `DELETE /api/evals/cases/:id` — delete a golden eval case
- `GET /api/evals/runs` — list eval runs newest-first with summary metrics
- `GET /api/evals/runs/:id` — eval run summary and per-case results
- `POST /api/evals/runs` — run the eval suite (`promptVersion` and `caseIds` optional)

Send `Authorization: Bearer <token>` on authenticated routes.

Socket.IO uses the same JWT (`auth.token` or `Authorization` header). Clients join `conv:<conversationId>` and exchange `message:send` / `message:new`, `typing:start` / `typing:stop`, `messages:read` / `messages:read_receipt`, and `conversation:sync` for missed-message recovery. Agents also receive `draft:ready` and `draft:stale`. The web helper lives in `apps/web/lib/socket.ts`. REST calls from the UI go through the typed client in `apps/web/lib/api.ts`. `NEXT_PUBLIC_API_URL` overrides the API origin; otherwise production builds use `https://resolveai-api-oej8.onrender.com` and local development uses `http://localhost:4000`.

## Environment variables

See `.env.example`:

- `DATABASE_URL`
- `PORT`
- `JWT_SECRET`
- `NEXT_PUBLIC_API_URL`
- `GEMINI_API_KEY`
- `GEMINI_CHAT_MODEL` (default `gemini-3.5-flash-lite`)
- `GEMINI_EMBEDDING_MODEL` (default `gemini-embedding-001`)
- `AI_TIMEOUT_MS` (default `15000`)

Set `RUN_DB_TESTS=1` to enable the live `/health` database test. The default Vitest suite mocks Prisma and Gemini and does not need Docker or a live API key.

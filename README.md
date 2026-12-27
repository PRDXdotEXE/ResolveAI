# ResolveAI

Real-time customer support inbox with human-approved AI replies and an evaluation tab.

This repository is a learning-first pnpm TypeScript monorepo. Step 1 is the scaffold: apps, shared schemas, local Postgres with pgvector, tests, and CI. Core product logic is intentionally left for you to implement.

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

# 4. Generate the Prisma client
pnpm --filter @resolveai/api prisma:generate

# 5. Run the API and web app together
pnpm dev
```

Then open:

- Web: [http://localhost:3000](http://localhost:3000)
- API health: [http://localhost:4000/health](http://localhost:4000/health)

Stop the database with `pnpm db:down`.

## Useful commands

| Command          | What it does                                 |
| ---------------- | -------------------------------------------- |
| `pnpm dev`       | Build shared schemas, then start API and web |
| `pnpm build`     | Build shared, API, and web                   |
| `pnpm lint`      | Lint every workspace package                 |
| `pnpm typecheck` | Typecheck every workspace package            |
| `pnpm test`      | Run API Vitest suite                         |
| `pnpm db:up`     | Start local Postgres + pgvector              |
| `pnpm db:down`   | Stop the local database                      |

## What to implement next

1. Add your first Prisma models in `apps/api/prisma/schema.prisma` and create a migration.
2. Replace the starter `/health` response with a real database and pgvector check.
3. Enable the skipped health test in `apps/api/src/routes/health.test.ts`.
4. Build Customer Chat, Agent Inbox, and the Eval Tab on top of the shared Zod schemas.
5. Record the first architecture decision in `ARCHITECTURE.md`.

## Environment variables

See `.env.example`:

- `DATABASE_URL`
- `PORT`
- `NEXT_PUBLIC_API_URL`
- `GEMINI_API_KEY`

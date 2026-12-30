# ResolveAI agent guide

pnpm monorepo: Next.js web, Express + Socket.IO API, shared Zod contracts, Postgres + pgvector.

## Architecture

| Path | Role |
| --- | --- |
| `apps/web` | Next.js App Router UI: landing, `/login`, `/chat`, `/inbox`, `/evals`, `/kb` |
| `apps/api` | Express REST + Socket.IO, Prisma 7, JWT auth, RAG drafts, evals |
| `apps/api/prisma` | Schema, migrations, seed (`casey@resolveai.demo`, `alex@resolveai.demo`) |
| `apps/api/src/lib/rag` | Gemini providers plus offline fake runtime in `fake.ts` |
| `packages/shared` | `@resolveai/shared` Zod schemas and Socket.IO event names — the API contract |
| `e2e` | Playwright specs (mock API by default) |

## First-time setup

```bash
cp .env.example .env
pnpm install --frozen-lockfile
pnpm --filter @resolveai/api prisma:generate
bash .cursor/ensure-postgres.sh   # or: pnpm db:up   if Docker is available
pnpm db:deploy
pnpm db:seed
pnpm exec playwright install --with-deps chromium
```

Local `.env` defaults work offline. Leave `GEMINI_API_KEY` empty to use the fake AI runtime. Put a real key in Cursor Cloud Agent Secrets, never in git.

## Run

```bash
pnpm dev          # shared build, then API :4000 and web :3000
```

- Web: http://localhost:3000 or http://127.0.0.1:3000
- API health: http://localhost:4000/health

Demo login: `POST /api/auth/demo` with `{ "role": "CUSTOMER" }` or `{ "role": "AGENT" }`. Password for email login: `ResolveAI-demo-1`.

- Customer: `casey@resolveai.demo` → `/chat`
- Agent: `alex@resolveai.demo` → `/inbox` and `/evals`

## Checks

```bash
pnpm verify                 # typecheck + lint + unit tests
pnpm typecheck
pnpm lint
pnpm test                   # Vitest
pnpm --filter @resolveai/api test
pnpm --filter @resolveai/web test
pnpm --filter @resolveai/api exec vitest run src/routes/auth.test.ts
pnpm --filter @resolveai/web exec vitest run lib/api.test.ts
pnpm e2e                    # Playwright, mock API. Stop `pnpm dev` first if :3000 is busy.
pnpm db:reset               # drop, migrate, seed
```

Single Playwright file: `pnpm exec playwright test e2e/landing.spec.ts`

Live E2E against a running stack:

```bash
E2E_LIVE=1 E2E_BASE_URL=http://127.0.0.1:3000 E2E_API_URL=http://127.0.0.1:4000 pnpm e2e
```

## Conventions

- Change request/response shapes in `packages/shared` first; API and web both parse those Zod schemas.
- Keep Socket.IO events backward compatible (`packages/shared/src/socket.ts`).
- Keep `jsdom` pinned at `26.1.0`.
- Test behavior, not implementation. Fix root causes. For UI changes, prove it with Playwright screenshots.

## Screenshots

Save UI proof under `/opt/cursor/artifacts/` (not git):

```bash
pnpm exec playwright test e2e/landing.spec.ts --headed=false
# or a one-off capture:
pnpm exec playwright screenshot --viewport-size=1280,720 http://127.0.0.1:3000/login /opt/cursor/artifacts/login.png
```

## Cursor Cloud

`install`/`start` live in `.cursor/environment.json`. After boot, API and web should already be in tmux sessions `api` and `web`. Postgres is local, not Docker. If a server is missing: `bash .cursor/start.sh`, then `pnpm dev`.

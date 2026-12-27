# ResolveAI architecture

This file is a living decision log. Write each entry in your own words after you make a real choice.

## Decision Log template

Copy this block for every decision:

```md
### Entry #N — short title

**Problem**
What question or constraint forced a choice?

**Decision**
What did you choose, and where does it live in the repo?

**Trade-offs**
What did you gain, what did you give up, and what would make you revisit this?
```

## Entries

### Entry #1 — Monorepo split, shared Zod contracts, and one Postgres database

**Problem**
ResolveAI needs a customer chat UI, an agent inbox, and an API that will later retrieve knowledge-base chunks with embeddings. Those surfaces have to agree on request and response shapes, and local development has to stay small enough to run without a separate vector database.

**Decision**
The repo is a pnpm workspace with `apps/web` (Next.js), `apps/api` (Express), and `packages/shared` (Zod schemas and inferred types). Auth, conversation, message, pagination, health, and error contracts live in `@resolveai/shared` so the API validates with the same schemas the web app can import. Persistence is a single PostgreSQL instance with the `vector` extension, modeled in `apps/api/prisma/schema.prisma`. Relational inbox data and future `KbChunk.embedding` values share that database.

**Trade-offs**
A monorepo keeps schema changes and API work in one pull request, at the cost of coordinating builds (`packages/shared` must compile before the apps typecheck). Shared Zod schemas catch contract drift early, but they also mean a breaking field change is a cross-package change. One Postgres database avoids operating a second store for Step 4 retrieval, while coupling transactional inbox traffic and vector search to the same instance. That is acceptable at this scale; a dedicated vector store would be worth revisiting if retrieval volume or isolation needs grow.

### Entry #2 — JWT authentication, server-side RBAC, and message idempotency

**Problem**
Customers, agents, and admins share conversation endpoints, but they must not see or mutate the same data. Chat clients also retry sends, so a duplicated `POST` cannot create two copies of the same customer or agent message.

**Decision**
Passwords are hashed with bcryptjs. Successful register and login return a JWT signed with `JWT_SECRET`. `requireAuth` verifies the token and loads the user from the database; `requireRole(...roles)` then enforces server-side RBAC. Customers can only list and open their own conversations. Agents and admins can list every conversation and are the only roles allowed to `PATCH /api/conversations/:id/status`. Message writes carry a client-generated `clientMessageId`. The unique index on `(conversationId, clientMessageId)` makes a retry return the original row instead of inserting a duplicate.

**Trade-offs**
JWTs keep the API stateless and easy to test, but logout and role changes stay valid until the token expires unless the server reloads the user on each request, which `requireAuth` does for identity while still trusting the signed role until expiry only as a hint. Server-side RBAC is the source of truth; hiding buttons in the UI is not enough. The idempotency key is simple and works over plain HTTP retries, but clients must generate a stable `clientMessageId` per send attempt. A later Socket.IO path should reuse the same uniqueness rule so REST retries and live sends cannot diverge.

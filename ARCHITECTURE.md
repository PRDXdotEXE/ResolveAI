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
Passwords are hashed with bcryptjs. Successful register and login return a JWT signed with `JWT_SECRET`. `requireAuth` verifies the token and loads the user from the database; `requireRole(...roles)` then enforces server-side RBAC. Customers can only list and open their own conversations. Agents and admins can list every conversation and are the only roles allowed to `PATCH /api/conversations/:id/status`. Message writes carry a client-generated `clientMessageId`. The unique index on `(conversationId, senderId, clientMessageId)` makes a same-sender retry return the original row instead of inserting a duplicate, while still allowing two participants to reuse the same client key.

**Trade-offs**
JWTs keep the API stateless and easy to test, but logout and role changes stay valid until the token expires unless the server reloads the user on each request, which `requireAuth` does for identity while still trusting the signed role until expiry only as a hint. Server-side RBAC is the source of truth; hiding buttons in the UI is not enough. The idempotency key is simple and works over plain HTTP retries, but clients must generate a stable `clientMessageId` per send attempt. The Socket.IO path reuses the same uniqueness rule so REST retries and live sends cannot diverge.

### Entry #3 — Re-check socket identity, keyset pagination, and boundary validation

**Problem**
A live inbox socket can outlast the handshake: tokens expire, users disappear, and roles change. Conversation lists also mix status filters with Prisma cursor pagination, and HTTP/Socket.IO boundaries were accepting values that Postgres or bcrypt cannot store or compare safely.

**Decision**
Every privileged Socket.IO event re-verifies the handshake token and reloads the current user, matching `requireAuth`. Pagination uses an explicit `(createdAt, id)` keyset after the cursor row is proven to exist and sit inside the caller’s scope. Shared Zod schemas reject NUL bytes and passwords longer than 72 UTF-8 bytes, registration maps unique-email races to `409`, and the Express error boundary maps oversized bodies and malformed URIs to `413`/`400`. `JWT_SECRET` is required at boot and before a register insert.

**Trade-offs**
Per-event user reloads add a database read to each socket action, which is the same cost REST already pays and keeps RBAC honest after a demotion. Keyset pagination is more verbose than Prisma `cursor` + `skip`, but it keeps filtered pages stable when the cursor row later changes status.

### Entry #3 — JWT WebSocket handshake auth, room RBAC, and lastSeenMessageId recovery

**Problem**
Live inbox traffic cannot wait for the next REST poll, and a dropped browser tab must not leak another customer's thread or lose messages that arrived while the socket was down. Socket.IO connections also sit outside Express middleware, so the same JWT and role checks have to run at handshake and again on every event.

**Decision**
Every Socket.IO handshake authenticates with the existing JWT verifier, reading `socket.handshake.auth.token` or an `Authorization: Bearer` header, then reloads the user from the database. Missing or invalid tokens never reach the connection handler. Each conversation uses a `conv:<conversationId>` room. `AGENT` and `ADMIN` sockets also join an `agents` room so the inbox can learn about new customer messages without opening every thread. `conversation:join`, `message:send`, `typing:*`, `messages:read`, and `conversation:sync` all re-check access: a `CUSTOMER` may only touch conversations they own, while agents and admins may access any conversation. REST `POST /api/conversations/:id/messages` and socket `message:send` share the same Zod body schema and `(conversationId, clientMessageId)` uniqueness, then emit `message:new`. After a reconnect, the client sends `conversation:sync` with `lastSeenMessageId`, or calls `GET /api/conversations/:id?after=`, and receives every later message in chronological order.

**Trade-offs**
Handshake auth keeps unauthenticated sockets off the server, but a stolen token still works until expiry, same as REST. Room membership is a delivery optimization; authorization still happens on the event, so a client that guesses a room name cannot read or write without passing RBAC. `lastSeenMessageId` recovery is simple and duplicate-safe when the client merges by message id, but it loads the conversation timeline to find the watermark. That is acceptable at inbox scale; a `(conversationId, createdAt, id)` cursor query would be the next step if threads grow large.

### Entry #4 — RAG chunking, pgvector retrieval, grounded Gemini drafts, and HITL stale-draft review

**Problem**
Agents need draft replies that stay tied to ResolveAI policy, not model memory. The same conversation can receive a new customer message while a draft is waiting, so an old suggestion must not be sendable after the question has changed. Gemini also has to be optional in CI, which cannot depend on Docker or a live API key.

**Decision**
Knowledge-base uploads are validated with shared Zod schemas, split by a deterministic overlapping chunker, embedded as 768-d vectors, and stored on `KbChunk`. Retrieval uses pgvector cosine distance (`1 - (embedding <=> query)`) with top-K 4 and a 0.35 similarity floor. If nothing clears the floor, the API writes a refusal draft (`needsHuman: true`, empty citations) and skips the chat model. Otherwise Gemini must return structured JSON; the API parses that payload with Zod and keeps only citations whose `chunkId` was actually retrieved. Drafts move through `PENDING -> APPROVED | EDITED | REJECTED | STALE`. Only `PENDING` drafts can be reviewed. A new customer message, or a newly generated draft, marks remaining `PENDING` rows `STALE` and emits `draft:stale` to the `agents` room. Approve and edit-and-send reuse the shared message pipeline so `message:new` still broadcasts. Tests inject a fake LLM/embedding runtime; live Gemini calls use `AbortController` timeouts and retry transient 429/5xx responses.

**Trade-offs**
Character chunking with sentence/paragraph preference is easy to unit-test and does not need a tokenizer, but it is coarser than token-aware splitters. A single Postgres instance keeps inbox rows and vectors together, while retrieval quality still depends on the embedding model and the 0.35 floor. Refusing when retrieval is weak avoids hallucinated policy, at the cost of more drafts that a human must write from scratch. In-memory rate limits protect the draft and upload endpoints in one process; a multi-instance deploy would need a shared limiter.

### Entry #5 — Typed web client, persisted JWT auth, and a live HITL inbox

**Problem**
The API, Socket.IO rooms, and draft lifecycle were already in place, but the Next.js app was still a set of placeholders. Customers and agents needed a clickable loop that could sign in, chat in real time, recover missed messages, and review grounded drafts without inventing a second contract.

**Decision**
`apps/web/lib/api.ts` is the only REST boundary. It reads `NEXT_PUBLIC_API_URL` (default `http://localhost:4000`), sends `Authorization: Bearer` when a session exists, and parses every success and error body with the shared Zod contracts. `AuthProvider` stores the JWT in `localStorage`, revalidates it with `GET /api/auth/me` on mount, and exposes login, register, and logout. Customer Chat (`/chat`) and the Agent Inbox (`/inbox`) reuse `apps/web/lib/socket.ts` for `conversation:join`, `message:send` with a `crypto.randomUUID()` idempotency key, typing, read receipts, and `conversation:sync` after reconnect. The inbox listens on the agents room for `message:new`, `draft:ready`, and `draft:stale`, then keeps Approve / Edit & Send / Reject disabled unless the latest draft is `PENDING`. Knowledge-base list, create, and delete live in the same inspector so a newly added policy can be cited on the next draft. Demo Customer and Demo Agent buttons use the seeded `prisma/seed.ts` accounts so both sides of the loop can be opened immediately.

**Trade-offs**
A browser-stored JWT is simple and matches the existing stateless API, but XSS would expose the token until expiry. Loading a full thread by walking keyset pages is easy to reason about at inbox scale and avoids a new “latest message” endpoint, while a dedicated preview field would be cheaper if queues grow. The UI hides agent-only actions from customers, but the API remains the authorization source of truth.

### Entry #6 — Golden-case evals on the live RAG path, with a Gemini judge

**Problem**
The inbox can already draft grounded replies, but there was no repeatable way to tell whether a prompt or model change made answers, citations, or refusals worse. Evals also had to stay honest: scoring a stub would not measure production retrieval or Gemini JSON drafts.

**Decision**
`EvalCase`, `EvalRun`, and `EvalCaseResult` store a golden dataset and each scored execution. `POST /api/evals/runs` sends every selected question through the same embedding, pgvector retrieval, and Gemini draft pipeline used by the inbox, then applies deterministic refusal and citation checks plus a Zod-validated Gemini judge for groundedness and relevance. Cases run with concurrency 3, and a single case failure is stored on that result instead of aborting the run. `/evals` is agent-only in the UI, matching `requireAuth` + `AGENT`/`ADMIN` on `/api/evals/*`. Knowledge-base reseeding now embeds replacement chunks before deleting the previous ones, and the code defaults moved to `gemini-3.5-flash-lite` and `gemini-embedding-001` while still honoring `GEMINI_CHAT_MODEL` and `GEMINI_EMBEDDING_MODEL`.

**Trade-offs**
Running evals synchronously keeps the API small and returns a completed run in one request, at the cost of a longer POST while Gemini scores each case. An LLM judge adds groundedness and relevance signals that string matching cannot, but it also adds cost and some score variance. Deterministic citation and refusal checks remain the pass/fail floor so a generous judge cannot hide a missing citation or a missed refusal.

### Entry #7 — Deterministic Playwright flows, a live load script, and production migrate/seed

**Problem**
The product loop is clickable, but interviewers still need a way to replay the customer, agent, knowledge-base, and eval flows without a Gemini key, plus a production-safe migrate/seed path and a concurrency harness whose metrics helpers are themselves tested.

**Decision**
`pnpm test:e2e` starts an in-memory Express + Socket.IO stub and the Next.js app, then drives the real UI. `E2E_LIVE=1` points the same specs at a local seeded stack. `pnpm test:load` talks to a live API over REST and Socket.IO and prints latency percentiles from helpers covered by Vitest. Production deploys use `pnpm db:deploy` (`prisma migrate deploy`) and the existing idempotent `pnpm db:seed`.

**Trade-offs**
The stub keeps CI independent of Docker and Gemini, at the cost of not exercising pgvector or live model output. The load script measures a real process, so its numbers are environment-specific and are not checked into the README.

### Entry #8 — Show the AI draft only while the customer is waiting

**Problem**
After an agent approved a draft, the inbox still showed the full AI Draft card, a faded Approve/Edit/Reject row, and Generate AI Draft above the composer. Gemini also copied knowledge-base chunk ids into the reply, so customers saw tokens such as `[cmy7h64zi00043ge0qvczu9gy]`.

**Decision**
The inbox draft area is derived from the thread: it appears only when the latest message is from the customer and that turn has not already been approved, edited, rejected, or answered. Approve, edit-and-send, reject, and a manual reply hide the card immediately from local state, and a reload uses the same rule. Edit copies the draft into the existing composer and send uses `POST /api/drafts/:id/edit-and-send`. The card renders `[1]`, `[2]` markers that match numbered source chips. Approve and edit-and-send strip chunk ids from `finalText` and the customer message on the server, while the stored `citations` JSON stays unchanged.

**Trade-offs**
Hiding the card after reject means the agent writes the next reply by hand unless the customer writes again. Keeping raw ids in `draftText` preserves the original model output for evals, at the cost of converting them in the UI and stripping them only when a reply is sent.

### Entry #9 — Keep sign-in fast by treating cold start as the real bottleneck

**Problem**
Opening the live app sometimes made demo sign-in, password login, and registration sit for a long time. The auth handlers themselves were already cheap: demo login is a user lookup plus JWT, and bcrypt cost is 10. The delay came from a sleeping Render free instance whose Start Command re-ran pnpm, migrate, and seed before Node listened.

**Decision**
Keep `/api/auth/demo` as a lookup and token sign. Probe public `GET /health` as soon as the web app loads, keep wake state internal, and give the visitor a Retry button after a two-minute timeout on the blocked login or connection control. Safe reads and login may wait for `/health` and retry once. Message sends and draft generation stay manual so a wake retry cannot duplicate them. A successful REST response or Socket.IO connect marks the API awake; a socket blip does not put the app back into a global waking state. Keep the API warm with a built-in production self-ping to the public `/health` URL every 12 minutes. cron-job.org is an optional backup. Do not use GitHub Actions for that schedule. Document the Render dashboard change that starts `node apps/api/dist/index.js` and moves `prisma migrate deploy` into the Build Command.

**Trade-offs**
A 12-minute self-ping uses free instance hours to keep the demo snappy. The timer cannot wake a service that is already asleep; a restart or visitor has to start the process first. Restarts and redeploys still cold boot. One always-on free service uses about 744 of the workspace’s 750 monthly hours, and `merobazzar` shares that quota. The dashboard Start Command change is manual; until it is pasted in, a cold start still pays the migrate/seed cost.

### Entry #10 — Keep Generate available while the customer is still waiting

**Problem**
On the live inbox, most demo learning threads ended with an unanswered customer message, but the AI draft card and Generate button never appeared. `POST /api/conversations/:id/draft` still returned 201. The inbox hid the card whenever that customer turn already had an approved, edited, or rejected draft. Seed stored those reviewed drafts without posting the agent reply, so the customer still looked unanswered and the agent had no way to generate.

**Decision**
`inboxDraftArea` now keys only off the latest message and a pending draft for that turn. If the customer spoke last, the card stays visible: a pending draft can be reviewed, otherwise Generate is available. Approve and edit-and-send still hide the card because they append the agent reply. Seed now writes that reply for approved and edited demo examples so those threads look answered after the next seed. Generation errors stay on the card as an alert.

**Trade-offs**
Rejecting a draft leaves Generate on screen so the agent can request another suggestion instead of being forced into a manual reply. Threads whose latest message is already from the agent stay quiet.

### Entry #11 — Production safeguards for abuse, AI failure, and reused PII

**Problem**
The live demo sits on a public Render URL. Auth, chat sends, Gemini drafts, and knowledge-base uploads can be hammered. Gemini can time out or 429. Agent edits reused as learning examples can still contain emails, Nepali phone numbers, or card-like digits.

**Decision**
Keep the existing in-memory limiter and extend it to demo/login/register (per IP), customer and agent message sends over HTTP and Socket.IO (per user, shared bucket), plus the Gemini-backed draft, upload, and eval routes. `trust proxy` honors `X-Forwarded-For` only when the direct peer is loopback or a private hop, which is how Render presents the client. `/health` stays unlimited and does not query the database so the keep-alive never trips a limit or depends on Neon. When draft generation fails, the inbox enters an explicit `unavailable` state: “AI draft unavailable. Reply manually or retry.” The composer stays usable, and no AI text is sent without agent approval. Learning reuse redacts emails, Nepali mobiles (`98XXXXXXXX`, `+977`), and card-like numbers before examples or labels go back into a prompt.

**Trade-offs**
An in-memory store is enough for one free Render instance and resets on restart, so a second instance would not share counters. Moving to Redis would mean storing the same `{ key, timestamps }` window in a shared `INCR`/`EXPIRE` or sorted-set, keyed the same way. Limits stay loose (30 auth attempts / 15 minutes / IP, 60 messages / minute / user) so a demo walkthrough and the 5-minute health ping succeed. Redaction is regex-based, so an unusual identifier can still slip through, and stored inbox rows keep the original customer text for the human agent.

### Entry #12 — Rule-based Gemini draft routing with one fallback

**Problem**
Every draft used one chat model. Easy, well-retrieved questions do not need the stronger model, but a hard or ambiguous question should not be sent to the cheap model just to save tokens. The choice has to be explainable to the agent, and a failed model still cannot skip human approval.

**Decision**
Draft generation now runs a rule-based router after retrieval and before the LLM call. FAST maps to `gemini-3.5-flash-lite` and STRONG maps to `gemini-3.8-flash`, both overridable with `GEMINI_FAST_MODEL` and `GEMINI_STRONG_MODEL`. FAST is used only when retrieval is confident, the thread is short, and the question is not ambiguous, conflicting, or instruction-like. Otherwise the router picks STRONG. If the chosen model errors, times out, or returns 429 after the existing Gemini backoff, the other tier is tried once. Only then does the inbox show the existing unavailable state. The chosen tier, served model, reason codes, fallback flag, latency, and tokens are stored on the draft. Eval runs can force ROUTER, FAST, or STRONG and report quality, latency, and estimated cost per route.

**Trade-offs**
A second LLM call to classify difficulty would add latency and cost on every draft, including the easy ones the router is meant to keep cheap. Rules can mis-route a hard question that happens to retrieve well; that is why multi-intent wording, close retrieval scores, and conflicting policy windows force STRONG. The fake runtime still answers every route the same way, so CI stays deterministic and live Gemini comparisons need a real key.

# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are support agents working a live inbox. Their job is to review an AI-drafted reply, check citations against the knowledge base, then approve, edit, or reject before anything reaches the customer.

Customers write in a real-time chat thread. They need a clear conversation, timely replies, and no sense that a model is sending messages on its own.

Recruiters and reviewers also open the public demo. They need to understand the product quickly, sign in with a demo account, and see the human-approval loop without setup.

These audience facts come from the explicit task brief and the repository README, demo accounts, and route copy. They were not reconfirmed in a live interview because this run is an unattended polish pass with the product facts already specified.

## Product Purpose

ResolveAI is a real-time support inbox where AI drafts grounded, cited replies and a human agent approves them. Success means a customer gets a timely answer that a person actually reviewed, and an agent can see why the draft said what it said.

## Positioning

The product is not an autonomous chatbot. Retrieval stays tied to the team's own documents, drafts carry citations and confidence, weak retrieval refuses instead of inventing policy, and ResolveAI cannot send a customer reply until a person approves, edits, or rejects it.

## Operating Context

- Public landing page, then `/login` or `/register`.
- Customers land on `/chat`. Agents land on `/inbox`, with `/knowledge`, `/evals`, `/learning`, `/analytics`, and `/settings`.
- Demo login: customer `casey@resolveai.demo`, agent `alex@resolveai.demo`.
- Local development can run without a Gemini key; the API then uses the offline fake runtime.
- The live demo API can be slow to wake on a free host. Login stays usable while it wakes, and Retry appears inline if the wait times out. Demo accounts can switch between Agent and Customer without signing out.

## Capabilities and Constraints

- Real-time customer chat with typing, read receipts, and reconnect sync.
- Agent inbox with queues, search, status filters, conversation thread, and AI draft review.
- Drafts show confidence, grounding, citations, learned-from examples, stale state, an "AI draft unavailable" fallback, and rate-limit copy.
- Knowledge base documents are the only sources drafts may cite.
- Evaluations score golden cases, including split quality metrics and a per-category breakdown.
- Learning dashboard shows approval, edit, and reject patterns from reviewed drafts.
- This polish pass must not change API behavior, auth, or data logic.
- Accessibility must stay at least as good as the current UI: contrast, focus states, and keyboard navigation.

## Brand Commitments

- Product name: ResolveAI.
- Tagline in the current UI: "Smarter Support. Always in Control."
- Named visual system in the current sign-in panel: Midnight Intelligence.
- The landing page is midnight; the working product is a bright inbox. Current product copy calls that contrast intentional.
- Voice is plain and operational: a person stays in control, citations matter, and the model does not send on its own.

## Evidence on Hand

- README.md, ARCHITECTURE.md, seeded demo conversations, knowledge-base documents, golden eval cases, and reply examples.
- Live demo linked from the README.
- No customer testimonials, pricing, or third-party benchmarks are in the repo. Future work must not invent them.

## Product Principles

1. A person sends the customer-facing reply. The model only drafts.
2. Every draft should be inspectable: sources, confidence, and refusal when the knowledge is not enough.
3. Agents work a queue; the interface should keep status, citations, and the next action obvious.
4. Failure states stay honest. If a draft cannot be generated or a request is rate-limited, say so and keep manual reply available.
5. The public demo should show the real product, not a second marketing-only experience.

## Accessibility & Inclusion

Keep WCAG AA contrast for text, visible keyboard focus, labeled controls, and keyboard-reachable primary actions. Do not rely on color alone for draft status, grounding, or errors.

# Architecture

The browser sends ticket and review commands to a loopback Express backend. The backend connects to a dedicated PostgreSQL database and the hosted Meko MCP and REST endpoints. The Gemini API adapter selects its model by role, validates structured output with Zod and records actual provider usage before processing the answer.

## Processing a ticket

1. Submission inserts the ticket and its queued event atomically. The worker takes a PostgreSQL advisory lock for the ticket. Triage creates a Meko conversation using the stable ticket ID as its session ID, classifies the issue and performs a cross-source context search.
2. The search records the source status, scores, text, attribution and verification status. Meko supplies every candidate. Application review records can suppress rejected or superseded candidates. Verified candidates receive preference within the same confidence band.
3. At 0.75 or above the assigned specialist attempts reuse and checks its own retrieval and current merchant evidence. A previous resolution must contain a cause and fix. The applicability decision must cite a verbatim current SQL value. At 0.50–0.75 the specialist augments the evidence. Lower scores trigger full diagnosis. The trace records the attempted and final policy.
4. Agents choose named SQL reads. The driver binds the merchant parameter, executes a read-only transaction, applies a 1.5-second statement timeout and caps each query at 20 rows. Unknown read names and raw SQL are rejected before database access. Specialists can also retrieve Meko context and runbooks.
5. Uncorroborated resolutions escalate. Successful diagnoses write a Markdown artifact, validate the returned SHA-256, add an explicit durable memory and save the conversation turn with a decision trace. The evidence describes proposed support steps. The application does not mutate payments.
6. The review API binds updates and deletion to the original writer. Promotion requires approval or correction, a live preview, a digest of the exact text and ticket identity, a separate affirmative POST and an acknowledgement naming the promoted ID.
7. Weak KB searches create ticket-linked gaps. The curator can inspect native shortfalls, draft a runbook and submit its exact approved content for indexing. The verification step checks indexing and replays retrieval. Each before/after observation is preserved.

Ticket state, detail and SSE history are durable in PostgreSQL. SSE uses increasing trace IDs and accepts Last-Event-ID on reconnect. A missing provider leaves the ticket blocked. A remote write with an ambiguous outcome leaves it in needs_reconciliation. Review the stored artifact and memory identifiers before further writes. Hosted writes and PostgreSQL transactions cannot commit atomically.

## Locations

| Concern | Files |
| --- | --- |
| UI and data access | web/main.tsx, web/api.ts, web/proof.tsx |
| HTTP routes and environment | server/app.ts, server/api.ts, server/config.ts |
| Gemini and Meko adapters | server/llm.ts, server/meko.ts |
| Triage, specialist decisions, traces and SQL | server/workflow.ts, server/store.ts, server/evidence.ts |
| Review, curator and KB upload | server/review.ts, server/gaps.ts, server/knowledge.ts |
| Database bootstrap and seed | server/db.ts, db/migrations/, db/seed.sql, server/catalog.ts |
| Evaluation and measurements | eval/, server/metrics.ts |

## API

Paths below are relative to /api. Write requests use application/json. Errors carry an error message and requestId. The API supplies configuration variable names without their values.

| Method and path | Request or result |
| --- | --- |
| GET /health, /scenarios | Database mode and missing configuration, or six merchant scenarios |
| GET /tickets | Non-evaluation tickets, newest first |
| POST /tickets | title, description and customer (scenario merchant ID). Returns 202 and ticket ID |
| GET /tickets/:id | Ticket, resolution, evidence, ordered events and usage ledger |
| GET /tickets/:id/events | SSE with durable event IDs. Optional after cursor |
| POST /tickets/:id/process | Start or retry a specialist when no durable learning has begun |
| POST /tickets/:id/status | expected current status and target status. Records an operator move while protecting active processing and reconciliation |
| POST /tickets/:id/review | action=approve, correct with cause/fix/reason, or reject with reason |
| GET /tickets/:id/promotion | Exact reviewed remote text, digest, notice and identity |
| POST /tickets/:id/promotion | confirmed=true and digest from preview |
| GET /gaps | Ticket-linked gaps, draft, digest, indexing state and replay report |
| POST /learning/inspect | Native status and shortfalls, or a labelled trace fallback |
| POST /gaps/:id/draft | Generate a grounded curator draft |
| POST /gaps/:id/approve | confirmed=true and current draft digest |
| POST /gaps/:id/verify | Check indexing and replay the approved query when complete |
| GET /metrics | Recorded operational measurements and latest complete evaluation |
| GET /meko | Authenticated REST datapack summary and discovered MCP tool names |

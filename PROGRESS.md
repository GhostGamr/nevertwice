# NeverTwice progress

## 1 · Repository audit

- Verified the working tree, local and remote branches, checkpoint and initial commit. The original README and icon are the only tracked inputs.
- Implemented but unverified, partially implemented, and broken application features at baseline: none. There was no application.
- Missing: phases 2–12, source, tests, environment template, separate original specification and budget. The continuation request supplies the acceptance criteria used here.
- Baseline make test and make dev both failed because no targets existed. No frontend or backend could start. No OpenAI, Meko or Postgres variables were set. No MCP SDK was installed.
- Meko public reference was accessible. Hosted tools/list returned HTTP 401 without authentication. Authenticated tool inventory, permission checks, actual success payloads, indexing, promotion and model access require external configuration. No cloud resources provisioned.

## 2 · Environment

Node/TypeScript dependencies and lockfile, configuration template, secret exclusions, Make targets and role-configured OpenAI structured output adapter added. make setup and adapter import/configuration check passed. SDK reports MCP 1.32.2. Model probes and token reporting against a live account await model names and key.

## 3 · Meko adapter

Read official MCP, REST, AMP, upload and promotion documentation and inspected upstream Go wire types at yugabyte/meko 2e1416b. Added runtime discovery and schema validation, explicit datapack routing, MCP envelope/search adapters and authenticated REST describe. Three adapter/parser tests passed. Safe hosted HTTP 401 and public REST health fixtures are captured. Successful authenticated MCP payloads, permission checks and cloud smoke remain gated.

## 4 · Database

Transactional versioned migrations, six merchant datasets, scoped parameterized SQL tools, existing AMP DSN support and a native local Postgres fallback added. Ran make seed twice on the same cluster, both returned six customers. SQL guard tests passed. No AMP connection was configured.

## 5 · Knowledge ingestion

Added five runbooks and the documented presigned upload and indexing protocol. Klarna starts without a runbook. Corpus, file transport and indexing unit tests passed. Uploading and indexing in a real datapack require configuration and a human-triggered ingestion command.

## 6 · Ticket workflow

Added traced triage, search, policy thresholds, model-based applicability with current SQL corroboration, diagnosis, escalation, artifact hashing, explicit memory creation, conversation trace capture and token metering. Seven tests passed, including a complete SOLVE path with real isolated Postgres and test-only service doubles. Hosted end-to-end attribution and retrieval remain unverified.

## 7 · Human review and collective learning

Approve, correct and reject act on the original writer's memory; exact-content promotion checks the reviewed remote text, confirmation digest and returned IDs. Human verification influences retrieval within a confidence band. Eight tests passed, including stale previews, absent confirmation, approval, correction, rejection and a second ticket's attributed reuse. Service doubles cover permission-dependent writes; hosted promotion still requires owner/maintainer access.

## 8 · Knowledge gaps

Added curator inspection of native shortfalls, trace-based fallback, evidence-backed drafting, digest-bound human approval, index status and same-query retrieval replay. Nine tests passed, including the fallback through measured closure. Native self-learning fields and actual hosted retrieval improvement await an authorized live run.

## 9 · Frontend and API

Implemented responsive light/dark inbox, simulation library, custom ticket form, SSE detail view, review/sharing and gap interfaces with a loopback JSON API. Ten tests, TypeScript and Vite production build passed. make dev served the dashboard and proxied health against real local Postgres. Initial proof view reads recorded resolutions; evaluation comparisons follow in phases 10–11. Hosted UI actions await credentials.

## 10 · Evaluation harness

Implemented all 28 cases across three arms, equivalent specialist model and evidence, rubric and blinded model grading, execution ledgers, per-case exports, summaries, isolated namespace and explicit scoped cleanup. make eval-plan printed maximum usage. Twelve tests and production compilation passed. The full run is gated by an isolated existing datapack, remaining budget, configured models and interactive confirmation. No evaluation result has been claimed.

## 11 · Proof dashboard

Added live operational and agent metrics, app-observed quota estimates, completed-evaluation-only paired savings, false reuse, first/repeat costs and Recharts views. Thirteen tests, typecheck and production build passed. No live ticket or evaluation measurements exist yet; denominator-free metrics display an em dash.

## 12 · Submission and verification

Added the requested setup, architecture/API, capability, evaluation, demo and submission documents. Implemented the credential-aware smoke check, SDK discovery transport test, Cloud JSON-string response parsing, direct-source recovery, specialist retrieval and exact prior-fix reuse. The planner includes worst-case recovery searches. make smoke verified PostgreSQL and explicitly skipped hosted Meko and all OpenAI probes. Fourteen tests and the production build passed. The full hosted demo, actual savings, AMP and authenticated response fixtures remain pending.

### Final acceptance audit

- **Verified locally** — a clean clone installed from the lockfile, applied the seed twice with six merchants, passed local smoke, typecheck, production build and tests, and served both processes with make dev. Two independent ticket submissions produced durable blocked traces via the Vite proxy and SSE. The proof API reported zero resolved tickets and an unavailable evaluation.
- **Additional checks** — exercised the frontend HTTP client against Express and real PostgreSQL, isolated advisory locks from worker queries, handled database disconnects without logging a driver object, and tested recovery after an interrupted worker. Human review shows stored memory text; SQL trace events render rows. Indexing is polled after approval. Documented REST fallback routes and sanitized canary response-shape capture are implemented.
- **Implemented, awaiting live verification** — hosted MCP discovery and writes, existing AMP connectivity, configured OpenAI models, native self-learning, exact promotion and cross-specialist shared KB retrieval. No cloud key, datapack or model ID was supplied.
- **Unmeasured** — comparative evaluation, hosted indexing improvement and two full hosted demo rehearsals. make eval-plan is safe without credentials. No cloud resource was provisioned and no full evaluation ran.
- **Specification boundary** — the separate original specification and any stricter event-specific Free budget were absent. The provided continuation requirements and official Meko Free allowances guided implementation.


## Gemini provider change

The LLM requirement now uses the Gemini Developer API. The role-specific environment settings, workflow, curator, evaluation and smoke command use Google's SDK and structured JSON schemas. The usage ledger records Gemini's reported input, candidate output and total token counts. Total can include thinking tokens. OpenAI configuration and the OpenAI SDK have been removed. Live Gemini access and free-tier availability remain unverified until a key and account-accessible model IDs are configured.

## Gemini 503 follow-up

The configured Gemini 3.8 Flash produced a live 504 deadline error. A minimal structured-output call to Gemini 3.5 Flash-Lite succeeded and returned usage metadata. Updated the local role settings to Gemini 3.5 Flash-Lite. Retried two synthetic tickets through the full Meko workflow; Gemini calls and Meko searches completed, and the payment evidence reached specialist diagnosis. The models escalated both tickets based on their interpretation of the recorded evidence. Added retryable states for upstream 408/429/5xx errors and safe pre-learning retries. The full suite now has 17 passing tests and the production build passes. Live results are recorded in the local ticket ledger only.

## Human response flow and autonomous demo resolution

Added persistent internal notes and customer replies to ticket details, with an explicit “Send reply & resolve ticket” action for escalations. Human replies and resolutions are recorded in the decision trace. Human Review clearly links escalated tickets to the response composer, while its approval/correction/rejection actions remain for stored learnings. Fixed the ticket-list query that prevented the updated app from compiling. Tightened the Gemini specialist prompt to return customer-ready answers when evidence is sufficient and cite one exact scalar value from SQL; the server verifies that citation, including numeric values, before resolving. Added a guarded “Ask the model to try again” action for escalated tickets that have not begun durable learning. Fixed the retry route's stale-status check and verified a retry request reaches the worker. Expanded the five-minute demo pipeline with exact ticket wording, preparation steps and honest contingencies. Migration 002 applied through `make seed`; the local app previously reported no missing configuration. `make test` passed with 18 tests and a TypeScript/Vite build after the retry fix. The new Gemini prompt has not been exercised against a live ticket in this turn because live ticket processing writes to the configured Meko datapack.

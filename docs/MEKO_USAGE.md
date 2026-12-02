# Meko usage

The backend connects directly with the official TypeScript MCP SDK, currently pinned by the lockfile to 1.32.2. It uses Bearer authentication and a descriptive User-Agent. Each connection initializes the protocol and pages through tools/list. Each call validates its input against the discovered schema and explicitly sends the configured datapack ID. Ordinary development setup creates only a local PostgreSQL cluster. Cloud provisioning and IDE capture hooks are outside the application.

## Capability map

| Meko capability | Implementation | Where to demonstrate it |
| --- | --- | --- |
| Tool discovery and REST datapack description | server/meko.ts, server/app.ts | Proof dashboard → Inspect connection |
| Triage conversation, session and saved exchange | conversation_create and conversation_add_message in server/workflow.ts | Ticket details → assigned, memory_added, resolved |
| Private durable memory and original writer | memory_add in server/workflow.ts | Ticket resolution and pending human review |
| Context search across private memory, KB and conversation | context_search, parseSearch and rankHits | Ticket details → search, including source status and provenance |
| Recheck an unavailable source | memory_search or knowledgebase_search in server/workflow.ts | Source status in the search trace |
| Specialist retrieval and applicability | context_search and the evidence check in server/workflow.ts | Ticket details → specialist_retrieval and applicability |
| Read and update an existing memory | memory_get_by_id and memory_update in server/review.ts | Human review → Approve or Correct |
| Delete a rejected learning | memory_delete_by_id in server/review.ts | Human review → Reject, then inspect the rejection trace |
| Private-to-collective promotion | memory_promote and returned ID validation in server/review.ts | Preview promotion → Confirm one-way promotion → shared status |
| Markdown resolution artifact | artifact_put and hash comparison in server/workflow.ts | Ticket details → artifact; the memory references its SHA-256 |
| Decision trace and token usage | conversation turn metadata, track_token_usage, server/store.ts | Ticket timeline, token usage and Proof dashboard |
| Runbook lookup and ingestion | knowledgebase_search in server/workflow.ts; presigned upload and document status in server/knowledge.ts | make ingest for the initial corpus; Knowledge gaps for approved new documents |
| Self-learning status, shortfalls and replay | selflearning_status, selflearning_shortfalls and selflearning_verify in server/gaps.ts | Knowledge gaps → Inspect Meko self-learning → verify retrieval |
| AMP PostgreSQL writer | AMP_DATABASE_URL in server/db.ts | Database mode in the sidebar and GET /api/health |

All desk agents use the same application datapack. Triage owns the conversation, the specialist owns its explicitly added memory, and the curator owns its learning actions where the advertised schema accepts agent attribution. Meko personal search may span the caller's agent namespaces before promotion. A matching private search alone therefore does not demonstrate collective sharing. The promotion result and subsequent shared KB hit are the stronger demonstration.

## Permissions, fallbacks and accounting

- Promotion moves the selected memory out of private storage into team-visible shared knowledge. The one-way action requires a datapack owner or maintainer. The backend re-reads the exact reviewed text before acting.
- If native self-learning is unavailable or permission is denied, the curator uses the application's recorded weak KB searches and a Meko KB replay. The UI reports the source. A missing Meko connection blocks remote actions.
- If MCP discovery omits artifact storage, promotion, document upload authorization or indexing status, the adapter uses the documented equivalent Meko REST route. Writes that return an error are never replayed through a second transport. Promotion and artifact traces identify the transport.
- A deployment lacking memory deletion retains the remote memory and records local exclusion. Missing token tracking retains measured counts in the PostgreSQL ledger. A missing mandatory writing capability or an unexpected response surfaces as a failed or blocked operation.
- The Free limits in the planner are lifetime account allowances. Deleting data does not restore them. The dashboard counts locally observed calls. Other clients and account activity may consume the same budget.
- Cloud AMP requires an existing reachable writer DSN. With no AMP DSN the sidebar identifies development PostgreSQL. Setup never provisions a cloud database, datapack or network endpoint.
- Live smoke requests one canary add and up to five context searches, plus an update, readback and deletion check. It also probes each distinct configured OpenAI model once. Use the portal for actual account-wide usage.

## Evidence collected without credentials

The hosted REST health response and the hosted MCP 401 response are in tests/fixtures/. Success-envelope handling was checked against the official upstream wire implementation at commit 2e1416b and exercised with an in-memory MCP SDK transport. Authenticated hosted tool inventory and successful response fixtures are still pending. After successful canary cleanup the smoke command saves discovered tool names and allowlisted response shapes. Shape fixtures omit literal values and user-specific keys.

[Official MCP catalog and quotas](https://docs.mekodata.ai/reference/mcp-server/) · [REST API and upload protocol](https://docs.mekodata.ai/reference/datapack-api/) · [Self-learning](https://docs.mekodata.ai/concepts/how-meko-learns/self-learning/) · [AMP connection](https://docs.mekodata.ai/use-meko/amp/) · [Upstream implementation](https://github.com/yugabyte/meko/tree/2e1416b/src/meko/internal)

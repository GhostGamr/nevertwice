# Five-minute demonstration

Before presenting, configure and smoke-test the providers, verify owner/maintainer access, seed the database and ingest the five initial runbooks. Use an existing demo datapack without a Klarna runbook for the cold-start segment. Have a previously completed, authorized evaluation available if showing comparative metrics. Indexing and model latency are external; prepare a previously measured example for timed presentations and identify it as an earlier run.

| Time | Operator action | Evidence to show |
| --- | --- | --- |
| 0:00–0:50 | Open Support inbox → Simulate ticket → Fjord Market. Let the agents finish, then open its trace. | The model diagnoses from SQL and returns a customer-ready response on its own when the evidence supports it. The trace shows search, evidence and diagnosis. |
| 0:50–1:25 | Read the agent's resolution, then open Human review and approve the learning. | Human approval verifies the stored learning; it is not required for the model to answer the ticket. The proposed fix, supporting evidence, original writer, artifact hash and verification are inspectable. |
| 1:25–1:55 | Preview promotion, read the exact text and one-way visibility notice, then explicitly confirm. | The review entry shows shared after Meko acknowledges the memory ID. |
| 1:55–2:55 | Submit a new Fjord Market ticket about the platform API. Use “Payment-method discovery API omits Klarna for SE” and describe the same country-specific symptom. | Inspect actual routing. The triage agent and assigned specialist can retrieve the payments learning. On a high applicable match the specialist records retrieval, SQL corroboration, accepted reuse and the previous writer. Show the actual policy if the match is weaker. |
| 2:55–4:10 | Open Knowledge gaps. Inspect self-learning, open the original Klarna shortfall, draft a runbook, review its text and approve ingestion. Check indexing and verify retrieval. | Show the native or fallback label, real index state and actual before/after scores. If indexing is pending, return to a completed earlier example. |
| 4:10–4:55 | Open Proof dashboard and the repeat ticket trace. | Show measured desk resolutions, repeat issues, verification and agent activity. Show paired evaluation charts only if a full approved run exists. |

Repeat the demonstration using new ticket IDs. A learned datapack should retrieve the previous solution on subsequent runs. To repeat an identical cold-start demonstration, use a separate already-authorized clean datapack and isolated local database. Do not delete shared memory to stage a cold start. The hosted demo has not been rehearsed twice in this credential-free environment.

The specialist prompt asks for a scalar value copied from current SQL evidence so the server can verify the response before marking the ticket resolved. If evidence is incomplete or conflicting, the model still escalates for human review; do not present an escalation as an autonomous resolution.

For an older demo ticket that was escalated before this prompt update, open its details and select “Ask the model to try again.” This starts a fresh diagnosis only if the ticket has not started durable learning. The retry uses Gemini and the connected Meko datapack.

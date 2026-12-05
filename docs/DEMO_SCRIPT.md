# NeverTwice demo pipeline (five minutes)

## Prepare before presenting

1. From the project root, run `make seed`, `make smoke`, and `make dev`. Open `http://127.0.0.1:5173`. Confirm the API health panel has no missing settings. `make smoke` uses a small number of Gemini and Meko calls, including a temporary Meko memory.
2. Use the existing application datapack and ingest the five supplied runbooks with `make ingest` if they are not indexed yet. Leave Klarna without a runbook. Meko uploads and ticket processing consume the datapack's limited usage.
3. Confirm the Meko account can promote memories and upload documents. Keep one earlier, clearly labeled successful ticket and one measured knowledge gap available in case live indexing or model responses take longer than the presentation slot.
4. Run `make eval-plan` to see the evaluation cost. Show comparative evaluation charts only if a full run was previously approved and completed. The proof screen still shows live desk counts without evaluation results.

## Show the Meko handoff

1. From **Support inbox**, open the **Meko context** strip. Pick a saved resolution. Show the writer, memory ID, exact saved text and artifact hash.
2. Select **Review this memory** to approve or correct the specialist’s fix. Preview the reviewed text, then confirm promotion if you intend to share it with the datapack. Return to **Meko context** and show **Shared with team**.
3. Open the shared memory and choose **Create a related ticket**. Describe the repeat symptom and submit. The specialist searches Meko and checks the new merchant evidence. The form seeds the original issue text and merchant. It does not seed a retrieval result.
4. Open the repeat ticket’s **Meko context** tab. Compare the search results with the sources cited by its diagnosis. A confirmed shared KB citation identifies the source ticket and reader. If a fix fails the applicability check, show the reason. **Used on another ticket** lists confirmed citations to desk memories, including those from other source types.

Moving a board card records an operator decision in History. Only specialist processing performs the Meko save. In progress can represent an operator working manually or a running specialist. Active specialist runs and tickets awaiting Meko reconciliation are protected from manual moves.

## Live sequence

| Time | Screen and action | Point to show and say |
| --- | --- | --- |
| 0:00–0:30 | **Support inbox → Simulate ticket → Fjord Market → Submit simulation.** | “Klarna vanished for Swedish shoppers. The agent searches Meko before it diagnoses the issue.” |
| 0:30–1:05 | Select the new card on the board, open **History**, and expand **Search**, **SQL read**, **Diagnosis**, and **Resolution** in the trace. | Show the `SE` configuration override, the missing Klarna runbook, and the model's own customer response. The server marks the ticket resolved only when a quoted SQL value supports it. |
| 1:05–1:40 | **Human review → Resolved learnings → Approve.** Open the ticket’s **History** tab to show its stored memory and artifact hash. | “The model answered this ticket. A human now verifies what future agents may learn from it.” Add a short internal note in **Details → Conversation and notes** if you want to show operator comments. |
| 1:40–2:05 | Select **Preview promotion**, read the exact memory and one-way notice, then **Confirm one-way promotion**. | Show the resulting shared status. The promotion is an intentional human action. |
| 2:05–3:05 | **Support inbox → New ticket.** Select Fjord Market. Title: `Payment-method discovery API omits Klarna for SE`. Description: `Our Swedish checkout API lists cards but no Klarna, while Norway still shows Klarna. What should we tell shoppers?` Submit and open **History** for the trace. | Point to the new agent assignment, previous agent attribution, retrieval, applicability check, current SQL evidence, and policy decision. If the match is below the high threshold, describe the actual **AUGMENT** or **SOLVE** decision shown; do not claim **REUSE**. |
| 3:05–4:15 | **Knowledge gaps → Fjord Market.** Inspect learning status, draft the missing runbook, review its text, approve ingestion, then check indexing and retrieval. | Show the recorded before score, the draft approval, the index state, and the measured after score when available. Identify the native Meko source or labeled fallback shown in the UI. |
| 4:15–5:00 | **Proof dashboard**, then briefly return to the repeat ticket's decision trace. | Show actual ticket counts, verified memories, agent activity and usage. Explain token or call savings only when a completed evaluation supplies those measurements. End on the trace showing whether the second agent reused the first agent's fix. |

## If the live run behaves differently

- If Gemini escalates the first ticket, open **Human review → Needs attention → Reply, comment, or resolve**. The operator can add an internal note, send a customer reply, or send a reply and resolve the ticket. For an older ticket that predates the updated prompt, **Ask the model to try again** starts a fresh diagnosis. A human resolution does not create an AI memory for approval or promotion.
- If Meko has not indexed a promoted memory or uploaded runbook yet, show the actual pending status and open a previously completed, clearly labeled example. Do not claim retrieval or improvement until the trace or measurements show it.
- If the model routes both Fjord tickets to the same specialist, the trace still proves search and learning. To demonstrate different specialist IDs, use the platform API wording above and show the actual `nt-platform` assignment before claiming cross-agent retrieval.

Each run creates new ticket IDs. A datapack that already contains the solution may make the first ticket a reuse case. For a true cold start, use a separate, already authorized clean datapack and local database; do not delete shared memories to stage the demo. The full hosted five-minute sequence has not been rehearsed end to end.

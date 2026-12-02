# Evaluation methodology and measured findings

<!-- measured:start -->
**Live evaluation status** — no approved full evaluation has been run. Token savings, accuracy, latency and false-reuse measurements remain unavailable. Unit-test token counts are test inputs and are excluded from every demo dashboard.

<!-- measured:end -->

## Protocol

The version-controlled dataset has six root causes with four paraphrases each, followed by four unseen issues requiring escalation because the scoped merchant evidence does not explain them. The order interleaves clusters across four rounds. All three arms receive identical tickets, account evidence, initial conditions and configured specialist model. The evaluator keeps reference answers outside the solver prompt.

| Arm | Context available |
| --- | --- |
| A · Stateless | Ticket and scoped database reads |
| B · Context stuffing | Same evidence, all five initial runbooks and this arm's earlier resolved answers |
| C · Meko | Production triage, ranked retrieval, applicability, scoped evidence and durable learning in an isolated datapack |

The harness uses separate nt-eval agent IDs, verifies initial datapack emptiness and indexes the five original runbooks before the timed cases. It does not automatically promote any learning. For each completed case it records measured input/output/total usage, solver call count, SQL evidence calls and wall-clock solver time. Judge calls have separate ledger entries and are excluded from solver cost. An absent provider count is null. Gemini reports candidate output tokens separately from thinking tokens, so its total can exceed the sum of the displayed input and output counts. Incorrect or ungrounded reuse can increase cost or reduce correctness.

Correctness requires both a deterministic cluster rubric and the independent structured judge to pass. The judge evaluates the cause and proposed fix against the hidden reference, or the need to escalate for a novel issue. The judge shares the provider and may make correlated errors. This small deterministic synthetic evidence corpus is a demonstration benchmark. Remote indexing, model aliases, network latency, caching and model variability can affect repeatability.

## Definitions

- Reuse percentage is accepted reuse divided by all cases for evaluation, or by resolved tickets for desk operations. The attempted route and final policy are recorded separately.
- False-reuse rate is incorrect accepted reuse divided by accepted reuse. A zero denominator is unavailable.
- First and repeat costs are average measured total tokens per known-cluster first and subsequent occurrence. Novel cases are summarized separately.
- Paired savings are A totals minus C totals for all 28 matched tickets. Negative values are valid. The dashboard only compares complete runs.
- Operational repeat detection counts resolved tickets that cite a prior ticket-bearing retrieved item. Resolution time measures the interval from triage to terminal resolution. Human verification counts approved or corrected tickets. A closed gap requires an observed score increase after indexing.
- KB replay measures the best returned KB score for the same query. Other writes or indexing changes may also influence the replay. A measured increase alone cannot establish causation.

## Plan and run

```sh
make eval-plan
# Only after reviewing project budget and remaining account allowances
npm run eval -- run
```

One full run executes 84 cases and 84 judge calls. Conservative maximums are 56 context searches, 28 dedicated memory searches, 56 dedicated KB searches, 28 explicit memory additions, 28 conversation turns, 28 artifacts, five uploaded documents and 196 solver model calls. Most maxima cannot occur simultaneously. Index status polls and discovery are additional operations. The planner prints the documented lifetime limits. The operator must verify remaining Meko and Gemini quota across all account activity. The Gemini free tier has model- and project-specific rate limits. No separate original hackathon budget was present in this checkout; apply any lower event budget before confirming.

Use an existing empty evaluation datapack distinct from the demo datapack. The CLI requires an interactive terminal and the exact confirmation RUN 84. A completed run writes eval/results/RUN_ID.json and SQL rows. An interrupted run preserves finished case rows and a partial checkpoint. It is excluded from proof charts. Results include labels, judgments and measured usage. Review them before publishing.

For a chosen run and explicit writer, the cleanup command previews the exact durable memories and asks for a second confirmation. It leaves conversations, artifacts, uploaded documents and other agents' data alone.

```sh
npx tsx eval/cleanup.ts RUN_UUID nt-eval-payments
npx tsx eval/cleanup.ts RUN_UUID nt-eval-platform
```

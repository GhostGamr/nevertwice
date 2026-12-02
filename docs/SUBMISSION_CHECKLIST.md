# Submission checklist

## Verified locally

- [x] Source, dependency lockfile, environment template, migrations and deterministic seed are tracked.
- [x] Local PostgreSQL starts and repeated seeding preserves the six merchant datasets.
- [x] Production frontend builds and TypeScript checks pass.
- [x] Inbox, API, state machine, policy thresholds, review, promotion, ingestion, fallback and evaluation calculations have automated coverage.
- [x] Missing integrations produce visible blocked or unavailable states.
- [x] No fabricated demo resolutions, evaluation outputs or default Gemini model IDs.
- [x] Full evaluation is interactive and gated. Cloud datapack, AMP and endpoint provisioning are absent.

## Requires operator access or confirmation

- [ ] Run hosted Meko smoke against the intended datapack and confirm cleanup. Record discovered capabilities and sanitized response fixtures.
- [ ] Probe the configured Gemini models and confirm real usage entries.
- [ ] Verify the existing AMP DSN if presenting AMP.
- [ ] Confirm cloud owner/maintainer permissions, exact memory promotion and cross-agent shared KB retrieval.
- [ ] Approve a curator draft and verify the indexed document and actual replay measurements.
- [ ] Confirm remaining quota and project budget before the full evaluation. Review actual results and publish findings in METRICS.md.
- [ ] Execute and time the five-minute hosted demo twice.

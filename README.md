<img src="assets/icon.svg" width="64" height="64" alt="">

# NeverTwice

Created in [T3 Code](https://t3.codes).

NeverTwice is a multi-agent support desk for Acme Pay. It searches Meko before diagnosing a ticket, checks candidate fixes against the merchant's current PostgreSQL evidence, and records the resolution for the next agent. A human can approve, correct, reject or share what the specialist learned.

## Run locally

Use Node.js 22.12 or newer, npm and Make. Run these commands from the repository root as a regular OS user. The default database uses a native PostgreSQL binary installed by npm, so dependency install scripts must be enabled.

```sh
make setup
cp .env.example .env
make seed
make smoke
make test
make dev
```

Open **http://127.0.0.1:5173**. Vite proxies requests to the API on port 4310. Stop both processes with Ctrl+C. For the built interface, run `make build` then `npm run api` and open http://127.0.0.1:4310. The web interface, inbox, simulation library, evidence database and tests run without external credentials. Submitting a ticket stores it and records a blocked trace when an integration is missing. Restart the API after configuring the environment, then choose **Retry processing** on the ticket.

## Configuration

| Variable | Use |
| --- | --- |
| GEMINI_API_KEY | Google AI Studio Gemini API key |
| GEMINI_SPECIALIST_MODEL | Account-accessible structured-output model for triage, specialists and all evaluation solvers |
| GEMINI_CURATOR_MODEL | Model for evidence-based runbook drafts |
| GEMINI_EVAL_MODEL | Model for evaluation judging |
| MEKO_API_KEY | Meko portal key from Settings → API Keys |
| MEKO_DATAPACK_ID | Existing application datapack accessible to the key |
| MEKO_EVAL_DATAPACK_ID | Separate empty existing datapack for an approved evaluation |
| AMP_DATABASE_URL | PostgreSQL DSN for an existing reachable AMP writer, including TLS settings |
| DATABASE_URL | Optional dedicated development PostgreSQL database |
| PORT | Local backend port, default 4310 |

Create a Gemini API key in Google AI Studio and choose model IDs available to your project that support structured output. Check each selected model’s free-tier availability and your project’s billing status and rate limits. One key can serve all three roles, and the same model can be configured for each role. The smoke command sends one minimal structured response request per distinct configured model and records reported usage. [Get an API key](https://ai.google.dev/gemini-api/docs/api-key) · [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) · [Structured outputs](https://ai.google.dev/gemini-api/docs/structured-output)

For Meko, use an existing datapack and a key belonging to a member with write access. Promotion, KB uploads and native self-learning require the owner or a maintainer. With credentials configured, `make smoke` adds one unique canary, searches for it up to five times, updates it, reads it back, deletes it and checks that the ID is gone. Deletion does not refund lifetime Free usage. Review the five Markdown files under `knowledge/` and run `make ingest` to upload and index them when ready. Klarna starts without a runbook. [Meko setup and usage](docs/MEKO_USAGE.md)

## Database and architecture

An AMP DSN takes precedence. Otherwise the app uses DATABASE_URL, or starts and persists a local PostgreSQL cluster under the ignored `.local/` directory. Local PostgreSQL listens on loopback port 55439. Use a dedicated database writable by the app role. `make seed` applies numbered migrations and inserts deterministic evidence in one transaction. Repeating it preserves ticket history.

React, Vite, Tailwind and Recharts provide the interface. The TypeScript API owns credentials, the ticket state machine, guarded SQL reads and Meko calls. PostgreSQL stores operational evidence, decisions and measurements. Meko supplies retrieval, durable private and shared memory, conversations and artifacts. The HTTP API is intended for a trusted, loopback operator. [Architecture and API](docs/ARCHITECTURE.md)

## Tests and evaluation

`make test` runs the Node tests, TypeScript checking and Vite production build. Integration tests start a temporary native PostgreSQL cluster. Provider doubles run exclusively in tests. `make smoke` prints PASS or SKIP for each available service.

`make eval-plan` prints the projected usage for 28 tickets across three approaches. An approved operator can run `npm run eval -- run` after checking remaining quota. The command requires interactive confirmation before the first case or document upload. Completed measurements are stored in `eval/results/` and power the proof dashboard. [Methodology and limits](docs/METRICS.md)

[Progress and verification](PROGRESS.md) · [Five-minute demo](docs/DEMO_SCRIPT.md) · [Submission checklist](docs/SUBMISSION_CHECKLIST.md)

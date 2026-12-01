.PHONY: setup seed smoke test dev build ingest eval-plan
setup:
	npm ci
seed:
	npm run seed
smoke:
	npm run smoke
test:
	npm test
	npm run build
dev:
	npx concurrently -k "npm run api" "npm run web"
build:
	npm run build
ingest:
	npx tsx scripts/ingest.ts
eval-plan:
	npm run eval -- plan

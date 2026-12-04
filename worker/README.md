# NUBARA payments Worker (Phase 3)

Stripe Payment Link -> signed webhook -> this Worker -> order ledger (Cloudflare D1) -> HubSpot deal,
confirmation email (HubSpot form follow-up) and team alerts (Cloudflare Email Routing).

- `src/bizdays.js` business hours, company holidays (observed rules), Eastern Time with DST
- `src/index.js` webhook, session check, intake, hourly job (retries, reconciliation, reminders)
- `schema.sql` ledger tables (events, orders, outbox, intake, meta, ratelimit)
- `test/` run `node test/bizdays.test.mjs` and `node --no-warnings test/flow.test.mjs`

Test mode only until the CEO approves live switch-on. Secrets are set with `wrangler secret put`, never committed.

Deployed by Cloudflare Workers Builds from branch phase3-payments (root /worker).

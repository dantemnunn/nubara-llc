# Visibara Score + Website – Launch Checklist

Nothing below goes live without Dante's written approval. Systems: HubSpot (CRM), Stripe (payments), clients@nubaragroup.com (customer email), Cloudflare (website + payments Worker). No new software.

## A. Verification (before approval)

| # | Item | Who | Status |
|---|---|---|---|
| A1 | Phase 3 automated tests (duplicates, refunds, disputes, HubSpot failures, commissions, holidays, policy v2) | Claude | ✅ Passed |
| A2 | Phase 3 sandbox order: payment, deadlines, HubSpot contact + deal, team alert | Claude | ✅ Passed Dec 4 |
| A3 | Customer confirmation email arrives in the inbox with the delivery date | Claude / Dante | ⏳ Check after 8 AM retry |
| A4 | New policy on the test system: new sandbox order shows a 3-business-day promise | Dante pays, Claude checks | ⏳ |
| A5 | Phase 2 form tests on the preview: Free Visibility Check, Visibara Quiz request, Sales inquiry, Partner application. Each one: HubSpot test record created (`internal_test_record = Yes`) and the backup email arrives | Dante submits, Claude checks HubSpot | ⏳ |
| A6 | Live Stripe checked for unprocessed purchases | Claude | ✅ None as of Dec 4, 7:40 AM ET |
| A7 | Dante reviews the website preview (policy box, Stripe line, sample report, FAQ, partner page) | Dante | ⏳ |

## B. Small fixes before launch (need approval)

| # | Item | Who |
|---|---|---|
| B1 | TECH-004 report template + delivery email: change contact from info@ to **clients@nubaragroup.com**, sender = Ruth | Amadi (his Drive folder) |
| B2 | Live Stripe Visibara payment link: after payment, send customers to the website thank-you page (shows delivery date + intake form) instead of Stripe's generic message, which promises "within 1 business day" and lists info@ | Claude, with approval |
| B3 | Live Google Listing Fix payment link: confirmation message lists info@. Update to clients@ | Claude, with approval |
| B4 | Delete the HubSpot test contact and deal ("Dante Test") | Dante |

## C. Payment activation (on approval)

| # | Item | Who |
|---|---|---|
| C1 | Create live order database + live payments Worker (`MODE = live`, live payment link, `POLICY_V2_FROM` = launch time) | Claude |
| C2 | Create live Stripe webhook (same 7 events) pointing at the live Worker | Claude or Dante |
| C3 | Add live secrets in Cloudflare: `STRIPE_KEY` (live restricted key), `STRIPE_WEBHOOK_SECRET` (live webhook), `HUBSPOT_TOKEN` | Dante (~10 min) |
| C4 | Point the thank-you page at the live Worker; merge the review branch to main (publishes the website) | Claude |
| C5 | Watch the first real order end to end: confirmation email, HubSpot deal, team alert | Claude + Ruth |

## D. Operations from day one
- Ruth works from `docs/visibara-customer-service.md` and the TECH-004 folder.
- Dante: refunds, commission approvals, sales, payments.
- Follow-up emails: Ruth sends by hand from clients@ (`docs/visibara-followup-emails.md`) once the wording is approved.

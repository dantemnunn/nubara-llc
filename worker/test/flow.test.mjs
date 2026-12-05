// End-to-end flow test with an in-memory D1 (node:sqlite), fake Stripe and fake HubSpot.
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import crypto from "node:crypto";

// ---- D1 shim ----
function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  return { prepare: (sql) => stmt(sql), raw: db };
}

// ---- fakes ----
const sentMail = [], hsForms = [], deals = {}, contacts = {};
let hsDown = false, nextId = 100;
const sessions = {};
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  const body = init.body ? JSON.parse(init.body) : null;
  const ok = (j) => new Response(JSON.stringify(j), { status: 200 });
  if (url.startsWith("https://api.stripe.com/v1/checkout/sessions/")) return ok(sessions[decodeURIComponent(url.split("/").pop().split("?")[0])]);
  if (url.startsWith("https://api.stripe.com/v1/checkout/sessions?")) {
    const q = new URL(url).searchParams;
    if (q.get("payment_intent")) return ok({ data: Object.values(sessions).filter((s) => s.payment_intent === q.get("payment_intent")) });
    return ok({ data: Object.values(sessions), has_more: false });
  }
  if (url.startsWith("https://api.stripe.com/v1/refunds") || url.startsWith("https://api.stripe.com/v1/disputes")) return ok({ data: [], has_more: false });
  if (url.includes("hubapi.com") || url.includes("hsforms.com")) {
    if (hsDown) return new Response(JSON.stringify({ message: "HubSpot unavailable" }), { status: 503 });
    if (url.includes("/submissions/")) { hsForms.push({ form: url.split("/").pop(), fields: Object.fromEntries(body.fields.map((f) => [f.name, f.value])) }); return ok({}); }
    if (url.endsWith("/contacts/search")) { const e = body.filterGroups[0].filters[0].value; return ok({ results: contacts[e] ? [contacts[e]] : [] }); }
    if (url.endsWith("/objects/contacts")) { const c = { id: String(nextId++), properties: body.properties }; contacts[body.properties.email] = c; return ok(c); }
    if (url.endsWith("/deals/search")) {
      const f = body.filterGroups[0].filters;
      if (f[0].propertyName === "stripe_checkout_session_id") return ok({ results: Object.values(deals).filter((d) => d.properties.stripe_checkout_session_id === f[0].value) });
      return ok({ results: Object.values(deals).filter((d) => d.properties.fulfillment_status) });
    }
    if (url.endsWith("/objects/deals")) { const d = { id: String(nextId++), properties: body.properties, assoc: body.associations }; deals[d.id] = d; return ok(d); }
    const m = url.match(/deals\/(\d+)/);
    if (m && init.method === "PATCH") { Object.assign(deals[m[1]].properties, body.properties); return ok(deals[m[1]]); }
    if (m) return ok(deals[m[1]]);
  }
  throw new Error("unexpected fetch " + url);
};
// cloudflare:email is imported dynamically; give the worker a fake via ALERT_MODE=hubspot-like stub
const env = {
  DB: d1(), MODE: "test", SITE_URL: "https://nubara-llc.pages.dev", ALLOWED_ORIGINS: "https://nubara-llc.pages.dev",
  VISIBARA_PAYMENT_LINK: "plink_test_vis", APPROVED_PARTNER_CODES: "TEST-REF-01",
  ALERT_MODE: "hubspot", HS_ALERT_FORM_ID: "alertform", ALERT_CONTACT_EMAIL: "alerts@nubaragroup.com",
  ALERT_TO: "team", ALERT_TO_CEO: "ceo",
  HS_CONFIRM_FORM_ID: "confirmform", HS_INTAKE_FORM_ID: "intakeform",
  STRIPE_KEY: "rk_test", STRIPE_WEBHOOK_SECRET: "whsec_test", HUBSPOT_TOKEN: "pat", RECON_START: "2026-12-01",
};
const { default: worker } = await import("../src/index.js");
const pending = [];
const ctx = { waitUntil: (p) => pending.push(p) };
const settle = async () => { while (pending.length) await pending.shift(); };

function signed(evt) {
  const raw = JSON.stringify(evt), t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", env.STRIPE_WEBHOOK_SECRET).update(`${t}.${raw}`).digest("hex");
  return new Request("https://w/stripe/webhook", { method: "POST", body: raw, headers: { "Stripe-Signature": `t=${t},v1=${sig}` } });
}
const send = async (evt) => { const r = await worker.fetch(signed(evt), env, ctx); await settle(); return r; };
const order = (id) => env.DB.raw.prepare("SELECT * FROM orders WHERE id = ?").get(id);
const alerts = () => hsForms.filter((f) => f.form === "alertform").map((f) => f.fields.message.split("\n")[0]);
let evn = 0;
const ev = (type, object) => ({ id: "evt_" + (++evn), type, livemode: false, created: Math.floor(Date.UTC(2026, 11, 9, 15, 0) / 1000), data: { object } });

// 1. bad signature rejected
const bad = await worker.fetch(new Request("https://w/stripe/webhook", { method: "POST", body: "{}", headers: { "Stripe-Signature": "t=1,v1=00" } }), env, ctx);
assert.equal(bad.status, 400); console.log("ok bad signature rejected");

// 2. paid order with approved code (Wed Dec 9 2026 10:00 ET = 15:00 UTC)
sessions.cs_test_aaaaaaaaaaaa = { id: "cs_test_aaaaaaaaaaaa", livemode: false, payment_link: "plink_test_vis", payment_status: "paid", status: "complete",
  payment_intent: "pi_1", amount_total: 14900, currency: "usd", client_reference_id: "test-ref-01",
  customer_details: { email: "Buyer@Example.com", name: "Pat Buyer" }, created: Math.floor(Date.UTC(2026, 11, 9, 15, 0) / 1000) };
const e1 = ev("checkout.session.completed", sessions.cs_test_aaaaaaaaaaaa);
{ const r = await send(e1); if (r.status !== 200) { console.log(env.DB.raw.prepare("SELECT * FROM events").all()); } assert.equal(r.status, 200); }
let o = order("cs_test_aaaaaaaaaaaa");
assert.equal(o.payment_status, "paid"); assert.equal(o.commission_cents, 2980); assert.equal(o.commission_status, "pending_review");
assert.equal(o.sync_status, "synced");
const deal = deals[o.hs_deal_id];
assert.equal(deal.properties.hubspot_owner_id, "98710663"); assert.equal(deal.properties.dealstage, "4559061722");
assert.equal(deal.properties.internal_test_record, "Yes");
const conf = hsForms.find((f) => f.form === "confirmform");
assert.equal(conf.fields.latest_order_delivery_due, "Thursday, December 10 by 4:00 PM ET");
console.log("ok paid order -> ledger, contact, CEO-owned Closed Won deal, $29.80 pending, confirmation:", conf.fields.latest_order_delivery_due);
assert.ok(!("hubspot_owner_id" in contacts["buyer@example.com"].properties)); console.log("ok contact created without owner");

// 3. duplicate webhook: same event and a re-sent different event for same session
const nDeals = Object.keys(deals).length, nForms = hsForms.length;
await send(e1); await send(ev("checkout.session.completed", sessions.cs_test_aaaaaaaaaaaa));
assert.equal(Object.keys(deals).length, nDeals); assert.equal(hsForms.length, nForms);
console.log("ok duplicates: no second deal, no second confirmation or alert");

// 4. HubSpot down: order kept, retried hourly
hsDown = true;
sessions.cs_test_bbbbbbbbbbbb = { ...sessions.cs_test_aaaaaaaaaaaa, id: "cs_test_bbbbbbbbbbbb", payment_intent: "pi_2", client_reference_id: "NOPE", customer_details: { email: "two@example.com", name: "Two Buyer" } };
await send(ev("checkout.session.completed", sessions.cs_test_bbbbbbbbbbbb));
o = order("cs_test_bbbbbbbbbbbb");
assert.equal(o.sync_status, "pending"); assert.equal(o.partner_code_status, "unrecognized"); assert.equal(o.commission_cents, 0);
console.log("ok HubSpot down: order saved as pending, unrecognized code gets no commission");
hsDown = false;
await worker.scheduled({}, env, ctx); await settle();
o = order("cs_test_bbbbbbbbbbbb"); assert.equal(o.sync_status, "synced");
assert.ok(hsForms.some((f) => f.form === "confirmform" && f.fields.email === "two@example.com"));
console.log("ok hourly retry synced it and sent its confirmation");

// 5. returning customer keeps owner, gets second deal
contacts["buyer@example.com"].properties.hubspot_owner_id = "172359855";
sessions.cs_test_cccccccccccc = { ...sessions.cs_test_aaaaaaaaaaaa, id: "cs_test_cccccccccccc", payment_intent: "pi_3", client_reference_id: null };
await send(ev("checkout.session.completed", sessions.cs_test_cccccccccccc));
const o3 = order("cs_test_cccccccccccc");
assert.equal(o3.hs_contact_id, o.hs_contact_id === o3.hs_contact_id ? o3.hs_contact_id : contacts["buyer@example.com"].id);
assert.notEqual(o3.hs_deal_id, order("cs_test_aaaaaaaaaaaa").hs_deal_id);
assert.equal(contacts["buyer@example.com"].properties.hubspot_owner_id, "172359855");
console.log("ok returning customer: second deal, contact owner unchanged");

// 6. partial refund then full refund on order A
await send(ev("charge.refunded", { id: "ch_1", payment_intent: "pi_1", amount_refunded: 4900 }));
o = order("cs_test_aaaaaaaaaaaa");
assert.equal(o.payment_status, "partially_refunded"); assert.equal(o.commission_cents, 2000);
console.log("ok partial refund: commission on net retained $100 -> $20.00");
// CEO approves the commission in HubSpot, then a full refund arrives
deals[o.hs_deal_id].properties.commission_status = "approved";
await send(ev("charge.refunded", { id: "ch_1", payment_intent: "pi_1", amount_refunded: 14900 }));
o = order("cs_test_aaaaaaaaaaaa");
assert.equal(deals[o.hs_deal_id].properties.commission_status, "approved");
assert.ok(alerts().some((a) => a.includes("CEO review")));
assert.equal(o.payment_status, "refunded");
console.log("ok full refund after CEO approval: status kept 'approved', CEO review alert sent");

// 7. dispute on order C: deadlines unchanged, alerts once
const before = order("cs_test_cccccccccccc").delivery_due;
await send(ev("charge.dispute.created", { id: "dp_1", payment_intent: "pi_3", status: "needs_response", amount: 14900 }));
await send(ev("charge.dispute.updated", { id: "dp_1", payment_intent: "pi_3", status: "needs_response", amount: 14900 }));
assert.equal(order("cs_test_cccccccccccc").delivery_due, before);
assert.equal(alerts().filter((a) => a.includes("dispute opened")).length, 1); // HubSpot fallback mode sends one team notice
const ob = env.DB.raw.prepare("SELECT kind, channel, sent_at FROM outbox WHERE kind LIKE 'alert_dispute:needs_response%'").all();
assert.equal(ob.length, 2); assert.ok(ob.every((r) => r.sent_at)); // team row + CEO row, each sent once
await send(ev("charge.dispute.closed", { id: "dp_1", payment_intent: "pi_3", status: "lost", amount: 14900 }));
assert.equal(order("cs_test_cccccccccccc").payment_status, "dispute_lost");
console.log("ok dispute: deadline unchanged, one team + one CEO alert, lost recorded");

// 8. async payment: pending then succeeded
sessions.cs_test_dddddddddddd = { ...sessions.cs_test_aaaaaaaaaaaa, id: "cs_test_dddddddddddd", payment_intent: "pi_4", payment_status: "unpaid", client_reference_id: null, customer_details: { email: "ach@example.com", name: "Ach Buyer" } };
await send(ev("checkout.session.completed", sessions.cs_test_dddddddddddd));
assert.equal(order("cs_test_dddddddddddd").payment_status, "payment_pending");
assert.ok(!hsForms.some((f) => f.form === "confirmform" && f.fields.email === "ach@example.com"));
sessions.cs_test_dddddddddddd.payment_status = "paid";
await send(ev("checkout.session.async_payment_succeeded", sessions.cs_test_dddddddddddd));
assert.equal(order("cs_test_dddddddddddd").payment_status, "paid");
assert.ok(hsForms.some((f) => f.form === "confirmform" && f.fields.email === "ach@example.com"));
console.log("ok delayed payment: no confirmation while pending, confirmation after success");

// 9. session status endpoint: no customer data
const st = await (await worker.fetch(new Request("https://w/api/session-status?session_id=cs_test_bbbbbbbbbbbb", { headers: { Origin: "https://nubara-llc.pages.dev" } }), env, ctx)).json();
assert.deepEqual(Object.keys(st).sort(), ["delivery_due", "intake_received", "status"]);
const fake = await (await worker.fetch(new Request("https://w/api/session-status?session_id=hello"), env, ctx)).json();
assert.equal(fake.status, "not_confirmed");
console.log("ok session check returns only", JSON.stringify(st), "; fake id ->", fake.status);

// 10. intake once only
const post = () => worker.fetch(new Request("https://w/api/intake", { method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ session_id: "cs_test_bbbbbbbbbbbb", business_name: "Two's Shop", website: "two.com", city_state: "Macon, GA", best_contact: "Email" }) }), env, ctx);
assert.equal((await (await post()).json()).ok, true); await settle();
assert.equal((await (await post()).json()).duplicate, true); await settle();
assert.equal(hsForms.filter((f) => f.form === "intakeform").length, 1);
console.log("ok intake accepted once, sent to the HubSpot intake form once");

// 11. reconciliation recovers a session the webhook never delivered
sessions.cs_test_eeeeeeeeeeee = { ...sessions.cs_test_aaaaaaaaaaaa, id: "cs_test_eeeeeeeeeeee", payment_intent: "pi_5", client_reference_id: null, customer_details: { email: "missed@example.com", name: "Missed Buyer" } };
await worker.scheduled({}, env, ctx); await settle();
await worker.scheduled({}, env, ctx); await settle();
assert.ok(order("cs_test_eeeeeeeeeeee")); assert.equal(order("cs_test_eeeeeeeeeeee").sync_status, "synced");
console.log("ok reconciliation recovered a missed order and synced it");

// 12. HubSpot keeps failing: after 3 tries the order is marked failed, one alert is queued, and it still syncs once HubSpot is back
hsDown = true;
sessions.cs_test_ffffffffffff = { ...sessions.cs_test_aaaaaaaaaaaa, id: "cs_test_ffffffffffff", payment_intent: "pi_6", client_reference_id: null, customer_details: { email: "down@example.com", name: "Down Buyer" } };
await send(ev("checkout.session.completed", sessions.cs_test_ffffffffffff));
await worker.scheduled({}, env, ctx); await settle();
await worker.scheduled({}, env, ctx); await settle();
o = order("cs_test_ffffffffffff");
assert.equal(o.sync_status, "failed"); assert.ok(o.sync_attempts >= 3);
const syncAlerts = env.DB.raw.prepare("SELECT * FROM outbox WHERE order_id = ? AND kind LIKE 'alert_sync_failed%'").all(o.id);
assert.equal(syncAlerts.filter((r) => r.kind === "alert_sync_failed").length, 1);
assert.equal(syncAlerts.filter((r) => r.kind === "alert_sync_failed:ceo").length, 1);
hsDown = false;
await env.DB.prepare("UPDATE orders SET dirty = 1 WHERE id = ?").bind(o.id).run();
await worker.scheduled({}, env, ctx); await settle();
assert.equal(order("cs_test_ffffffffffff").sync_status, "synced");
console.log("ok HubSpot failing 3x: marked failed, one team + one CEO alert, synced after recovery");

// 13. HubSpot free plan: deals only use the 10 approved custom fields (+ standard fields)
const allowed = new Set(["order_source","stripe_checkout_session_id","payment_status","purchased_at","delivery_due","refund_deadline",
  "fulfillment_status","partner_code","commission_status","internal_test_record",
  "amount","closedate","description","dealname","pipeline","dealstage","hubspot_owner_id"]);
for (const d of Object.values(deals)) for (const k of Object.keys(d.properties)) assert.ok(allowed.has(k), "unexpected deal field " + k);
assert.match(deals[order("cs_test_aaaaaaaaaaaa").hs_deal_id].properties.description, /Commission: \$/);
console.log("ok deals use only the 10 approved custom fields; details in description");

// 14. Delivery policy v2 for new purchases; earlier purchases keep the original terms
env.POLICY_V2_FROM = "2026-12-09T15:30:00Z";
sessions.cs_test_gggggggggggg = { ...sessions.cs_test_aaaaaaaaaaaa, id: "cs_test_gggggggggggg", payment_intent: "pi_7", client_reference_id: null,
  customer_details: { email: "newpolicy@example.com", name: "New Policy" }, created: Math.floor(Date.UTC(2026, 11, 9, 16, 0) / 1000) };
const e7 = { ...ev("checkout.session.completed", sessions.cs_test_gggggggggggg), created: sessions.cs_test_gggggggggggg.created };
await send(e7);
const g = order("cs_test_gggggggggggg");
const { formatET: fET } = await import("../src/bizdays.js");
assert.equal(fET(g.delivery_due), "Monday, December 14 by 4:00 PM ET");
assert.equal(fET(g.refund_deadline), "Wednesday, December 16 by 4:00 PM ET");
assert.equal(hsForms.filter((f) => f.form === "confirmform" && f.fields.email === "newpolicy@example.com")[0].fields.latest_order_delivery_due, "Monday, December 14 by 4:00 PM ET");
assert.equal(fET(order("cs_test_aaaaaaaaaaaa").delivery_due), "Thursday, December 10 by 4:00 PM ET");
assert.match(deals[g.hs_deal_id].properties.description, /Internal target: Thursday, December 10 by 4:00 PM ET/);
console.log("ok v2: promise Mon Dec 14, refund Wed Dec 16, internal target Thu Dec 10; earlier order keeps original terms");
const realNow = Date.now;
const at = (iso) => { Date.now = () => Date.parse(iso); };
const kinds = () => env.DB.raw.prepare("SELECT kind FROM outbox WHERE order_id = ?").all(g.id).map((r) => r.kind);
at("2026-12-11T15:00:00Z"); await worker.scheduled({}, env, ctx); await settle();          // Fri 10 AM: past internal target
assert.ok(kinds().includes("behind_target")); assert.ok(!kinds().includes("overdue")); assert.ok(!kinds().includes("behind_target:ceo"));
at("2026-12-15T15:00:00Z"); await worker.scheduled({}, env, ctx); await settle();          // Tue: past customer promise
assert.ok(kinds().includes("overdue")); assert.ok(kinds().includes("overdue:ceo")); assert.ok(!kinds().includes("refund_owed"));
at("2026-12-17T15:00:00Z"); await worker.scheduled({}, env, ctx); await settle();          // Thu: past refund deadline
assert.ok(kinds().includes("refund_owed")); assert.equal(order(g.id).fulfillment_status, "refund_owed");
Date.now = realNow;
console.log("ok v2 reminders: behind target -> team only; promise missed -> team + CEO; refund owed after 5 business days");

// ---- live mode: CEO verification purchase is an internal test with no commission; a real order is not ----
{
  const { handleEvent, syncOrder } = await import("../src/index.js");
  const live = { ...env, MODE: "live", VISIBARA_PAYMENT_LINK: "plink_live_vis", APPROVED_PARTNER_CODES: "",
                 INTERNAL_TEST_EMAILS: "ceo-verify@example.com" };
  const mk = (id, email, ref) => ({ ...sessions.cs_test_aaaaaaaaaaaa, id, livemode: true, payment_link: "plink_live_vis",
    payment_intent: "pi_" + id, client_reference_id: ref, customer_details: { email, name: "Live Buyer" } });
  sessions.cs_live_vvvvvvvvvvvv = mk("cs_live_vvvvvvvvvvvv", "CEO-Verify@example.com", "TEST-REF-01");
  sessions.cs_live_rrrrrrrrrrrr = mk("cs_live_rrrrrrrrrrrr", "real@example.com", "TEST-REF-01");
  const sx = { session: async (id) => sessions[id], sessionByPI: async () => null, charge: async () => ({}), list: async () => ({ data: [] }) };
  for (const id of ["cs_live_vvvvvvvvvvvv", "cs_live_rrrrrrrrrrrr"]) {
    await handleEvent(live, live.DB, sx, { type: "checkout.session.completed", created: Math.floor(Date.UTC(2026, 11, 10, 15) / 1000), data: { object: sessions[id] } });
  }
  const { hubspot, Budget } = await import("../src/services.js");
  const v = order("cs_live_vvvvvvvvvvvv"), r = order("cs_live_rrrrrrrrrrrr");
  await syncOrder(live, live.DB, hubspot(live, new Budget(20)), v);
  await syncOrder(live, live.DB, hubspot(live, new Budget(20)), r);
  const dv = deals[order(v.id).hs_deal_id].properties, dr = deals[order(r.id).hs_deal_id].properties;
  assert.equal(dv.internal_test_record, "Yes"); assert.equal(order(v.id).commission_cents, 0); assert.equal(order(v.id).partner_code_status, "internal_test");
  assert.equal(dr.internal_test_record, ""); assert.equal(order(r.id).partner_code_status, "unrecognized"); assert.equal(order(r.id).commission_cents, 0);
  const subj = live.DB.raw.prepare("SELECT subject FROM outbox WHERE order_id = ? AND kind = 'alert_new'").get(v.id).subject;
  assert.match(subj, /^\[INTERNAL TEST - do not fulfill\]/);
  assert.equal(order(v.id).fulfillment_status, "closed"); assert.equal(dv.fulfillment_status, "closed");
  assert.equal(order(r.id).fulfillment_status, "not_started");
  { const { default: w } = await import("../src/index.js"); const realNow2 = Date.now;
    Date.now = () => Date.parse("2026-12-21T15:00:00Z");   // well past every deadline of both orders
    await w.scheduled({}, live, ctx); await settle(); Date.now = realNow2;
    const k = (id) => live.DB.raw.prepare("SELECT kind FROM outbox WHERE order_id = ?").all(id).map((x) => x.kind);
    assert.ok(!k(v.id).some((x) => /reminder|at_risk|behind|overdue|refund_owed/.test(x)), "verification order must not get reminders");
    assert.ok(k(r.id).includes("overdue")); }
  console.log("ok live: CEO verification order flagged internal test, no commission; real order not flagged; empty code list earns nothing");
}
console.log("\nALL FLOW TESTS PASSED");

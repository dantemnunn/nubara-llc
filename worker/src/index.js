// NUBARA payments Worker: Stripe -> order ledger (D1) -> HubSpot, alerts and confirmations.
// Order of operations for every payment: verify -> save event + order in the ledger ->
// answer Stripe -> sync HubSpot / send messages (retried hourly until done).
import { deadlines, formatET, businessMsBetween, isBusinessMoment, etDateKey, etHour } from "./bizdays.js";
import { Budget, BudgetError, verifyStripeSignature, stripe, hubspot } from "./services.js";
import { sendAlert } from "./notify.js";
import { HS, PIPELINE, STAGE_CLOSED_WON, CEO_OWNER_ID, DEAL_TO_CONTACT, PRODUCT, PAY, COMM, FUL, CEO_SET } from "./config.js";

const now = () => Date.now();
// Which delivery policy applies: purchases before POLICY_V2_FROM keep the original terms.
const policyFor = (env, purchasedMs) => (env.POLICY_V2_FROM && purchasedMs >= Date.parse(env.POLICY_V2_FROM)) ? "v2" : "v1";
const internalDue = (env, o) => deadlines(o.purchased_at, policyFor(env, o.purchased_at)).internalDue;
const DAY = 864e5;
const money = (c) => `$${(c / 100).toFixed(2)}`;
const SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

// ======================= ledger helpers =======================
const getOrder = (db, id) => db.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
const getOrderByPI = (db, pi) => db.prepare("SELECT * FROM orders WHERE payment_intent = ?").bind(pi).first();

async function saveOrder(db, o) {
  o.updated_at = now();
  const cols = Object.keys(o);
  await db.prepare(
    `INSERT INTO orders (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})
     ON CONFLICT(id) DO UPDATE SET ${cols.filter((c) => c !== "id" && c !== "created_at").map((c) => `${c}=excluded.${c}`).join(",")}`
  ).bind(...cols.map((c) => o[c] ?? null)).run();
  return o;
}

// Queue a message once per (order, kind). Duplicates are ignored by the primary key.
const URGENT = /^(overdue|refund_owed|alert_dispute|alert_ceo_review|alert_sync_failed)/;
async function enqueue(db, orderId, kind, channel, subject, body) {
  const ins = db.prepare("INSERT OR IGNORE INTO outbox (order_id, kind, channel, subject, body, created) VALUES (?,?,?,?,?,?)");
  await ins.bind(orderId, kind, channel, subject, body, now()).run();
  // Urgent alerts get a separate CEO copy, tracked on its own so neither is ever sent twice.
  if (channel === "email" && URGENT.test(kind)) await ins.bind(orderId, `${kind}:ceo`, "email_ceo", subject, body, now()).run();
}

// ======================= commission =======================
function approvedCodes(env) {
  return new Set(String(env.APPROVED_PARTNER_CODES || "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean));
}
function commissionFor(o) {
  if (o.partner_code_status !== "approved") return 0;
  const net = Math.max(0, o.amount_paid - o.amount_refunded); // eligible net revenue retained
  return Math.round(net * PRODUCT.commissionRate);
}

// Apply a commission change without ever overwriting a CEO-set status.
async function setCommission(db, o, wanted, reason) {
  if (o.partner_code_status !== "approved") { o.commission_status = null; o.commission_cents = 0; return; }
  if (CEO_SET.has(o.commission_status)) {
    if (wanted !== o.commission_status) {
      await enqueue(db, o.id, `alert_ceo_review:${reason}`, "email",
        `CEO review: commission on ${o.email} (${o.commission_status})`,
        `${reason}. The commission is already ${o.commission_status}, so it was not changed.\nPartner code: ${o.partner_code}\nOrder: ${o.id}\nAmount paid ${money(o.amount_paid)}, refunded ${money(o.amount_refunded)}.\nPlease review in HubSpot.`);
    }
    return;
  }
  o.commission_status = wanted;
  o.commission_cents = wanted === COMM.void ? 0 : commissionFor(o);
}

// Internal test orders: every sandbox order, plus live orders paid with an address on
// INTERNAL_TEST_EMAILS (e.g. the CEO's $149 verification purchase). They are flagged as
// internal tests in HubSpot (excluded from revenue/marketing reports) and never earn commission.
function isInternalTest(env, o) {
  if (!o.livemode) return true;
  const list = String(env.INTERNAL_TEST_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  return Boolean(o.email) && list.includes(String(o.email).toLowerCase());
}

// A live order made by an internal test address (the CEO's verification purchase). It never enters
// the customer fulfillment queue: no reminders, not in the daily due list, fulfillment status "closed".
const isLiveInternalTest = (env, o) => Boolean(o.livemode) && isInternalTest(env, o);

// ======================= order creation from a session =======================
async function upsertFromSession(env, db, session, eventMs) {
  if (session.payment_link !== env.VISIBARA_PAYMENT_LINK) return null; // not our product
  const existing = await getOrder(db, session.id);
  const t = now();
  const o = existing || {
    id: session.id, livemode: session.livemode ? 1 : 0, product: PRODUCT.key,
    payment_status: PAY.pending, created_at: t, dirty: 1, sync_status: "pending",
    amount_paid: 0, amount_refunded: 0, commission_cents: 0, sync_attempts: 0, currency: "usd",
  };
  o.payment_intent = session.payment_intent || o.payment_intent;
  const cd = session.customer_details || {};
  o.email = (cd.email || o.email || "").toLowerCase() || null;
  const parts = String(cd.name || "").trim().split(/\s+/);
  o.first_name = o.first_name || parts[0] || null;
  o.last_name = o.last_name || parts.slice(1).join(" ") || null;
  o.currency = session.currency || "usd";
  if (!existing) {
    const code = String(session.client_reference_id || "").trim().toUpperCase();
    o.partner_code = code || null;
    o.partner_code_status = !code ? "none" : approvedCodes(env).has(code) ? "approved" : "unrecognized";
    if (o.livemode && isInternalTest(env, o) && code) o.partner_code_status = "internal_test"; // no commission on internal tests
  }
  if (session.payment_status === "paid" && !o.purchased_at) markPaid(env, o, session.amount_total, eventMs);
  o.dirty = 1;
  return saveOrder(db, o);
}

function markPaid(env, o, amountTotal, paidMs) {
  o.amount_paid = amountTotal || 0;
  if (o.payment_status === PAY.pending || o.payment_status === PAY.failed) o.payment_status = PAY.paid;
  o.purchased_at = paidMs;
  const d = deadlines(paidMs, policyFor(env, paidMs));
  o.processing_start = d.processingStart;
  o.delivery_due = d.deliveryDue;
  o.refund_deadline = d.refundDeadline;
  o.fulfillment_status = o.fulfillment_status || (isLiveInternalTest(env, o) ? FUL.closed : FUL.notStarted);
  if (o.partner_code_status === "approved") {
    o.commission_status = o.commission_status || COMM.pending;
    o.commission_cents = commissionFor(o);
    o.commission_eligible_on = paidMs + 30 * DAY;
  }
}

async function queueNewOrderMessages(env, db, o) {
  if (!o.purchased_at) return;
  await enqueue(db, o.id, "confirmation", "hubspot_confirm", null, null);
  await enqueue(db, o.id, "alert_new", "email",
    `${o.livemode && isInternalTest(env, o) ? "[INTERNAL TEST - do not fulfill] " : ""}New Visibara Score order: ${o.first_name || ""} ${o.last_name || ""} (${o.email})`.replace(/\s+/g, " "),
    [
      `Customer: ${o.first_name || ""} ${o.last_name || ""} <${o.email}>`,
      `Amount: ${money(o.amount_paid)}`,
      `Partner code: ${o.partner_code || "none"}${o.partner_code_status === "unrecognized" ? " (NOT on the approved list - no commission)" : ""}`,
      `Processing starts: ${formatET(o.processing_start)}`,
      `Internal target (deliver by): ${formatET(internalDue(env, o))}`,
      `Customer was promised: ${formatET(o.delivery_due)}`,
      `Refund deadline: ${formatET(o.refund_deadline)}`,
      `Order: ${o.id}`,
    ].join("\n"));
}

// ======================= Stripe event handling =======================
async function findOrCreateByPI(env, db, sx, pi, eventMs) {
  let o = await getOrderByPI(db, pi);
  if (o) return o;
  const s = await sx.sessionByPI(pi);
  if (!s) return null;
  return upsertFromSession(env, db, s, s.created * 1000);
}

export async function handleEvent(env, db, sx, evt) {
  const obj = evt.data.object;
  const evMs = evt.created * 1000;
  switch (evt.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const fresh = obj.payment_status === "paid" ? obj : await sx.session(obj.id);
      const o = await upsertFromSession(env, db, fresh, evMs);
      if (o) await queueNewOrderMessages(env, db, o);
      return o?.id;
    }
    case "checkout.session.async_payment_failed": {
      const o = await upsertFromSession(env, db, obj, evMs);
      if (!o) return null;
      o.payment_status = PAY.failed; o.dirty = 1; await saveOrder(db, o);
      await enqueue(db, o.id, "alert_failed", "email", `Payment failed: ${o.email}`,
        `A delayed Visibara Score payment failed. No service is owed. Ruth: please follow up with the customer.\nOrder: ${o.id}`);
      return o.id;
    }
    case "charge.refunded": {
      const o = await findOrCreateByPI(env, db, sx, obj.payment_intent, evMs);
      if (!o) return null;
      return applyRefund(db, o, obj.amount_refunded);
    }
    case "charge.dispute.created":
    case "charge.dispute.updated":
    case "charge.dispute.closed": {
      const o = await findOrCreateByPI(env, db, sx, obj.payment_intent, evMs);
      if (!o) return null;
      return applyDispute(db, o, obj);
    }
    default:
      return null;
  }
}

async function applyRefund(db, o, totalRefunded) {
  if (totalRefunded <= o.amount_refunded) return o.id; // already recorded
  o.amount_refunded = totalRefunded;
  const full = o.amount_refunded >= o.amount_paid;
  if (![PAY.disputed, PAY.lost].includes(o.payment_status)) o.payment_status = full ? PAY.refunded : PAY.partial;
  await setCommission(db, o, full ? COMM.void : (o.commission_status === COMM.hold ? COMM.hold : COMM.pending),
    full ? "Full refund issued" : `Partial refund, ${money(o.amount_refunded)} refunded`);
  if (full) o.fulfillment_status = FUL.closed;
  o.dirty = 1; await saveOrder(db, o);
  await enqueue(db, o.id, `alert_refund:${totalRefunded}`, "email",
    `${full ? "Full" : "Partial"} refund recorded: ${o.email}`,
    `Refunded so far: ${money(o.amount_refunded)} of ${money(o.amount_paid)}.\nCommission: ${o.commission_status || "none"} (${money(o.commission_cents)}).\nOrder: ${o.id}`);
  return o.id;
}

async function applyDispute(db, o, d) {
  const closed = d.status === "won" || d.status === "lost";
  const state = d.status === "won" ? PAY.won : d.status === "lost" ? PAY.lost : PAY.disputed;
  if (o.dispute_status === d.status) return o.id;
  o.dispute_status = d.status;
  o.payment_status = state;
  // Delivery and refund deadlines are never paused or extended by a dispute.
  if (state === PAY.disputed) await setCommission(db, o, COMM.hold, "Dispute opened");
  if (state === PAY.lost) await setCommission(db, o, COMM.void, "Dispute lost");
  // Dispute won: commission stays on hold until the CEO releases it.
  o.dirty = 1; await saveOrder(db, o);
  await enqueue(db, o.id, `alert_dispute:${d.status}`, "email",
    `${closed ? "Dispute closed (" + d.status + ")" : "URGENT: dispute opened"}: ${o.email}`,
    `Stripe dispute ${d.id}, status ${d.status}, amount ${money(d.amount)}.\nDelivery deadline is unchanged: ${o.delivery_due ? formatET(o.delivery_due) : "n/a"}.\nCommission: ${o.commission_status || "none"}.\nOrder: ${o.id}\nDante: respond in the Stripe dashboard.`);
  return o.id;
}

// ======================= HubSpot sync (resumable, safe to repeat) =======================
function dealProps(o, env) {
  const money2 = (c) => ((c || 0) / 100).toFixed(2);
  const details = [
    `Product: ${PRODUCT.name}`,
    `Paid: $${money2(o.amount_paid)}`,
    `Refunded: $${money2(o.amount_refunded)}`,
    `Partner code: ${o.partner_code ? o.partner_code + (o.partner_code_status === "unrecognized" ? " (not approved - no commission)" : "") : "none"}`,
    `Commission: $${money2(o.commission_cents)}${o.commission_status ? " (" + o.commission_status + ")" : ""}`,
    o.commission_eligible_on ? `Commission eligible on: ${etDateKey(o.commission_eligible_on)}` : null,
    o.processing_start ? `Processing starts: ${formatET(o.processing_start)}` : null,
    o.purchased_at ? `Internal target: ${formatET(internalDue(env, o))}` : null,
    o.delivery_due ? `Customer promise: ${formatET(o.delivery_due)}` : null,
    o.refund_deadline ? `Refund deadline: ${formatET(o.refund_deadline)}` : null,
  ].filter(Boolean).join("\n");
  const p = {
    [HS.orderSource]: "website_checkout",
    [HS.sessionId]: o.id,
    amount: money2(o.amount_paid),
    [HS.paymentStatus]: o.payment_status,
    [HS.partnerCode]: o.partner_code ? `${o.partner_code}${o.partner_code_status === "unrecognized" ? " (unrecognized)" : ""}` : "",
    [HS.testRecord]: isInternalTest(env, o) ? "Yes" : "",
    [HS.details]: details,
  };
  if (o.purchased_at) Object.assign(p, {
    [HS.purchasedAt]: String(o.purchased_at),
    closedate: String(o.purchased_at),
    [HS.deliveryDue]: String(o.delivery_due),
    [HS.refundDeadline]: String(o.refund_deadline),
  });
  if (o.commission_status) p[HS.commissionStatus] = o.commission_status;
  return p;
}

export async function syncOrder(env, db, hs, o) {
  try {
    if (!o.email) throw new Error("order has no email yet");
    // 1. Contact: find by email, create only if missing. Never writes owner, lifecycle or history.
    if (!o.hs_contact_id) {
      const c = await hs.findContact(o.email);
      o.hs_contact_id = c ? c.id : (await hs.createContact({
        email: o.email, firstname: o.first_name || "", lastname: o.last_name || "",
        ...(isInternalTest(env, o) ? { [HS.testRecord]: "Yes" } : {}),
      })).id;
      await saveOrder(db, o);
    }
    // 2. Deal: one per checkout session; reuse if it already exists in HubSpot.
    if (!o.hs_deal_id) {
      const found = await hs.findDeal(HS.sessionId, o.id);
      if (found) o.hs_deal_id = found.id;
      else {
        const props = dealProps(o, env);
        const d = await hs.createDeal({
          properties: {
            ...props,
            dealname: `Visibara Score – ${[o.first_name, o.last_name].filter(Boolean).join(" ") || o.email}`,
            pipeline: PIPELINE, dealstage: STAGE_CLOSED_WON, hubspot_owner_id: CEO_OWNER_ID,
            [HS.fulfillment]: isLiveInternalTest(env, o) ? FUL.closed : FUL.notStarted,
          },
          associations: [{ to: { id: o.hs_contact_id }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: DEAL_TO_CONTACT }] }],
        });
        o.hs_deal_id = d.id; o.dirty = 0;
      }
      await saveOrder(db, o);
    }
    // 3. Update the deal, keeping CEO-set commission statuses and Ruth's fulfillment status.
    if (o.dirty) {
      const cur = await hs.getDeal(o.hs_deal_id, [HS.commissionStatus, HS.fulfillment]);
      const curComm = cur.properties?.[HS.commissionStatus];
      const curFul = cur.properties?.[HS.fulfillment];
      if (CEO_SET.has(curComm) && curComm !== o.commission_status) {
        // The CEO changed it in HubSpot: adopt it, and route any automated change to review.
        const wanted = o.commission_status; o.commission_status = curComm;
        if (wanted === COMM.void) await setCommission(db, o, COMM.void, "Refund or lost dispute after approval");
      }
      const props = dealProps(o, env);
      if (CEO_SET.has(curComm)) props[HS.commissionStatus] = curComm;
      if (o.fulfillment_status === FUL.closed && curFul !== FUL.delivered) props[HS.fulfillment] = FUL.closed;
      if (o.fulfillment_status === FUL.refundOwed && ![FUL.delivered, FUL.closed].includes(curFul)) props[HS.fulfillment] = FUL.refundOwed;
      await hs.updateDeal(o.hs_deal_id, props);
      o.dirty = 0;
    }
    o.sync_status = "synced"; o.last_error = null;
    await saveOrder(db, o);
    return true;
  } catch (e) {
    if (e instanceof BudgetError) return false;
    o.sync_attempts = (o.sync_attempts || 0) + 1;
    o.sync_status = o.sync_attempts >= 3 ? "failed" : "pending";
    o.last_error = String(e.message || e).slice(0, 500);
    await saveOrder(db, o);
    if (o.sync_attempts === 3) await enqueue(db, o.id, "alert_sync_failed", "email",
      `HubSpot sync failing for order ${o.email}`,
      `The order is safe in the ledger and will keep retrying hourly.\nLast error: ${o.last_error}\nOrder: ${o.id}`);
    return false;
  }
}

// ======================= outbox delivery =======================
async function deliver(env, db, hs, row) {
  try {
    if (row.channel === "hubspot_confirm") {
      const o = await getOrder(db, row.order_id);
      if (!o || !o.email || !o.delivery_due) throw new Error("order not ready");
      // The form's follow-up email reads these contact fields, written by this same submission.
      await hs.submitForm(env.HS_CONFIRM_FORM_ID, {
        email: o.email, firstname: o.first_name,
        [HS.latestDue]: formatET(o.delivery_due), [HS.latestOrderId]: o.id.slice(-10),
        ...(isInternalTest(env, o) ? { [HS.testRecord]: "Yes" } : {}),
      }, `${env.SITE_URL}/thank-you/`);
    } else if (row.channel === "hubspot_intake") {
      const o = await getOrder(db, row.order_id);
      const i = await db.prepare("SELECT * FROM intake WHERE order_id = ?").bind(row.order_id).first();
      if (!o || !i) throw new Error("intake not found");
      await hs.submitForm(env.HS_INTAKE_FORM_ID, {
        email: o.email, company: i.business_name, website: i.website, city_and_state: i.city_state,
        message: [i.best_contact && `Best contact: ${i.best_contact}`, i.notes].filter(Boolean).join("\n"),
        ...(isInternalTest(env, o) ? { [HS.testRecord]: "Yes" } : {}),
      }, `${env.SITE_URL}/thank-you/`);
    } else if (row.channel === "email_ceo") {
      if (env.ALERT_TO_CEO) await sendAlert(env, hs, { subject: row.subject, body: row.body, to: env.ALERT_TO_CEO });
    } else {
      await sendAlert(env, hs, { subject: row.subject, body: row.body, to: env.ALERT_TO });
    }
    await db.prepare("UPDATE outbox SET sent_at = ?, attempts = attempts + 1, last_error = NULL WHERE order_id = ? AND kind = ?")
      .bind(now(), row.order_id, row.kind).run();
  } catch (e) {
    if (e instanceof BudgetError) throw e;
    await db.prepare("UPDATE outbox SET attempts = attempts + 1, last_error = ? WHERE order_id = ? AND kind = ?")
      .bind(String(e.message || e).slice(0, 300), row.order_id, row.kind).run();
  }
}
async function flushOutbox(env, db, hs, orderId) {
  const q = orderId
    ? db.prepare("SELECT * FROM outbox WHERE sent_at IS NULL AND order_id = ? ORDER BY created").bind(orderId)
    : db.prepare("SELECT * FROM outbox WHERE sent_at IS NULL AND attempts < 50 ORDER BY created LIMIT 15");
  for (const row of (await q.all()).results) await deliver(env, db, hs, row);
}

// ======================= scheduled work =======================
async function reconcile(env, db, sx, budget) {
  // Watermark only moves forward after a full successful pass, so outages of any length are covered.
  const wmRow = await db.prepare("SELECT v FROM meta WHERE k = 'recon_from'").first();
  const from = Number(wmRow?.v || Math.floor(Date.parse(env.RECON_START || "2026-12-01") / 1000));
  const started = Math.floor(now() / 1000);
  const page = async (what, params, fn) => {
    let after;
    for (;;) {
      const r = await sx.list(what, { ...params, limit: "100", ...(after ? { starting_after: after } : {}) });
      for (const it of r.data) await fn(it);
      if (!r.has_more) break;
      after = r.data.at(-1).id;
    }
  };
  await page("checkout/sessions", { payment_link: env.VISIBARA_PAYMENT_LINK, "created[gte]": String(from - 3600) }, async (s) => {
    if (s.status !== "complete") return;
    const o = await getOrder(db, s.id);
    if (!o || (s.payment_status === "paid" && !o.purchased_at)) {
      const n = await upsertFromSession(env, db, s, s.created * 1000);
      if (n) { await queueNewOrderMessages(env, db, n); await enqueue(db, "digest", `recon:${s.id}`, "email", "Reconciliation recovered an order", `Order ${s.id} (${n.email}) was missing from the ledger and has been recovered.`); }
    }
  });
  await page("refunds", { "created[gte]": String(from - 3600) }, async (rf) => {
    const o = rf.payment_intent && await getOrderByPI(db, rf.payment_intent);
    if (!o) return;
    const ch = await sx.charge(rf.charge);
    if (ch.amount_refunded > o.amount_refunded) await applyRefund(db, o, ch.amount_refunded);
  });
  await page("disputes", { "created[gte]": String(from - 3600) }, async (d) => {
    const o = d.payment_intent && await getOrderByPI(db, d.payment_intent);
    if (o && o.dispute_status !== d.status) await applyDispute(db, o, d);
  });
  await db.prepare("INSERT INTO meta (k, v) VALUES ('recon_from', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(String(started)).run();
}

async function refreshFulfillment(env, db, hs) {
  // Ruth sets Fulfillment status in HubSpot; read it back so reminders stop once she marks
  // an order Delivered or Closed. Only explicit statuses are copied (never inferred from absence).
  const r = await hs.searchDeals([{ propertyName: HS.orderSource, operator: "EQ", value: "website_checkout" },
    { propertyName: HS.fulfillment, operator: "HAS_PROPERTY" }], [HS.sessionId, HS.fulfillment]);
  for (const d of r.results || []) {
    const id = d.properties[HS.sessionId], f = d.properties[HS.fulfillment];
    if (id && f) await db.prepare("UPDATE orders SET fulfillment_status = ? WHERE id = ? AND COALESCE(fulfillment_status,'') <> ?").bind(f, id, f).run();
  }
}

async function reminders(env, db) {
  const t = now();
  const open = (await db.prepare(
    `SELECT * FROM orders WHERE purchased_at IS NOT NULL AND payment_status IN ('paid','partially_refunded','disputed','dispute_won')
     AND COALESCE(fulfillment_status,'not_started') NOT IN ('delivered','closed')`).all()).results;
  for (const o of open) {
    if (isLiveInternalTest(env, o)) continue;   // verification purchase: not a customer commitment
    const who = `${o.first_name || ""} ${o.last_name || ""} <${o.email}>`.trim();
    const target = internalDue(env, o);     // team goal (1 business day)
    const promise = o.delivery_due;          // what the customer was promised
    if (!o.intake_received_at && businessMsBetween(o.purchased_at, t) >= 3600e3)
      await enqueue(db, o.id, "reminder_intake", "email", `Follow up: no intake yet from ${o.email}`,
        `Ruth: the customer paid but hasn't sent the intake form. Please contact them. Deadlines are NOT extended. Internal target: ${formatET(target)}. Customer promise: ${formatET(promise)}.\n${who}\nOrder: ${o.id}`);
    const left = businessMsBetween(t, target);
    if (t < target && left <= 2 * 3600e3)
      await enqueue(db, o.id, "at_risk", "email", `At risk: ${o.email} internal target ${formatET(target)}`,
        `Not marked Delivered, with ${Math.round(left / 6e4)} business minutes left before our internal target.\nCustomer promise: ${formatET(promise)}.\n${who}\nOrder: ${o.id}`);
    if (t >= target && target < promise && t < promise)
      await enqueue(db, o.id, "behind_target", "email", `Behind internal target: ${o.email}`,
        `Ruth: the internal 1-business-day target passed. The customer promise is still ${formatET(promise)}. Please deliver today.\n${who}\nOrder: ${o.id}`);
    if (t >= promise)
      await enqueue(db, o.id, "overdue", "email", `OVERDUE: ${o.email} customer promise was ${formatET(promise)}`,
        `Copy to Dante. The customer promise has passed. Refund deadline: ${formatET(o.refund_deadline)}.\n${who}\nOrder: ${o.id}`);
    if (t >= o.refund_deadline && o.fulfillment_status !== FUL.refundOwed) {
      o.fulfillment_status = FUL.refundOwed; o.dirty = 1; await saveOrder(db, o);
      await enqueue(db, o.id, "refund_owed", "email", `REFUND OWED (policy): ${o.email}`,
        `Dante: the Visibara Score was not delivered by ${formatET(o.refund_deadline)}. Under the published policy a full refund of ${money(o.amount_paid - o.amount_refunded)} is now owed. Please issue it in Stripe.\n${who}\nOrder: ${o.id}`);
    }
  }
  // Daily "due today" list at 8 AM ET on business days (by internal target).
  if (etHour(t) === 8 && isBusinessMoment(t)) {
    const today = etDateKey(t);
    const due = open.filter((o) => !isLiveInternalTest(env, o) && etDateKey(internalDue(env, o)) === today);
    if (due.length) await enqueue(db, "digest", `due_today:${today}`, "email", `Due today: ${due.length} Visibara Score order(s)`,
      due.map((o) => `- ${o.first_name || ""} ${o.last_name || ""} <${o.email}>, internal target ${formatET(internalDue(env, o))} (customer promise ${formatET(o.delivery_due)})`).join("\n"));
  }
}

async function scheduled(env) {
  const db = env.DB, budget = new Budget(45);
  const sx = stripe(env, budget), hs = hubspot(env, budget);
  const step = async (name, fn) => { try { await fn(); } catch (e) { if (!(e instanceof BudgetError)) console.log(name, e.message); } };
  await step("reconcile", () => reconcile(env, db, sx, budget));
  await step("fulfillment", () => refreshFulfillment(env, db, hs));
  await step("reminders", () => reminders(env, db));
  await step("sync", async () => {
    const rows = (await db.prepare("SELECT * FROM orders WHERE dirty = 1 OR hs_deal_id IS NULL ORDER BY updated_at LIMIT 10").all()).results;
    for (const o of rows) await syncOrder(env, db, hs, o);
  });
  await step("outbox", () => flushOutbox(env, db, hs));
  await step("cleanup", () => db.prepare("DELETE FROM ratelimit WHERE expires < ?").bind(now()).run());
}

// ======================= HTTP =======================
function cors(env, req) {
  const origin = req.headers.get("Origin") || "";
  const ok = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).includes(origin);
  return ok ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" } : {};
}
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

async function rateLimited(db, req, limit = 20) {
  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  const hour = Math.floor(now() / 3600e3);
  const bucket = `${ip}:${hour}`;
  const row = await db.prepare("INSERT INTO ratelimit (bucket, n, expires) VALUES (?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET n = n + 1 RETURNING n")
    .bind(bucket, (hour + 2) * 3600e3).first();
  return row.n > limit;
}

async function webhook(env, ctx, req) {
  const raw = await req.text();
  if (!(await verifyStripeSignature(raw, req.headers.get("Stripe-Signature"), env.STRIPE_WEBHOOK_SECRET))) return new Response("bad signature", { status: 400 });
  const evt = JSON.parse(raw);
  if (Boolean(evt.livemode) !== (env.MODE === "live")) return new Response("wrong mode", { status: 400 });
  const db = env.DB;
  const ins = await db.prepare("INSERT OR IGNORE INTO events (id, type, livemode, created, received_at, status) VALUES (?,?,?,?,?, 'received')")
    .bind(evt.id, evt.type, evt.livemode ? 1 : 0, evt.created, now()).run();
  const prior = ins.meta.changes === 0 ? await db.prepare("SELECT status FROM events WHERE id = ?").bind(evt.id).first() : null;
  if (prior && prior.status !== "error" && prior.status !== "received") return json({ duplicate: true });
  const budget = new Budget(40);
  let orderId;
  try {
    orderId = await handleEvent(env, db, stripe(env, budget), evt);
    await db.prepare("UPDATE events SET status = ?, order_id = ?, error = NULL WHERE id = ?").bind(orderId ? "done" : "ignored", orderId || null, evt.id).run();
  } catch (e) {
    // Not saved to the ledger: return an error so Stripe retries the event.
    await db.prepare("UPDATE events SET status = 'error', error = ? WHERE id = ?").bind(String(e.message || e).slice(0, 300), evt.id).run();
    return new Response("retry", { status: 500 });
  }
  // The order is safe in the ledger. HubSpot sync and messages run after the reply; the hourly job retries anything unfinished.
  if (orderId) ctx.waitUntil((async () => {
    const hs = hubspot(env, budget);
    const o = await getOrder(db, orderId);
    if (o) await syncOrder(env, db, hs, o);
    await flushOutbox(env, db, hs, orderId).catch(() => {});
  })());
  return json({ received: true });
}

async function sessionStatus(env, req) {
  const db = env.DB;
  if (await rateLimited(db, req)) return json({ status: "not_confirmed" }, 429, cors(env, req));
  const id = new URL(req.url).searchParams.get("session_id") || "";
  const neutral = json({ status: "not_confirmed" }, 200, cors(env, req));
  if (!SESSION_RE.test(id) || id.startsWith("cs_live_") !== (env.MODE === "live")) return neutral;
  let o = await getOrder(db, id);
  if (!o) {
    try {
      const s = await stripe(env, new Budget(2)).session(id);
      if (s.payment_link !== env.VISIBARA_PAYMENT_LINK) return neutral;
      if (s.payment_status !== "paid") return json({ status: s.status === "complete" ? "pending" : "not_confirmed" }, 200, cors(env, req));
      o = await upsertFromSession(env, db, s, s.created * 1000);
      if (o) await queueNewOrderMessages(env, db, o);
    } catch { return neutral; }
  }
  if (!o || !o.purchased_at) return json({ status: o && o.payment_status === PAY.pending ? "pending" : "not_confirmed" }, 200, cors(env, req));
  // Only status, due time and whether intake was received. No name, email or amount.
  return json({ status: "paid", delivery_due: formatET(o.delivery_due), intake_received: Boolean(o.intake_received_at) }, 200, cors(env, req));
}

async function intakeSubmit(env, ctx, req) {
  const db = env.DB;
  if (await rateLimited(db, req, 10)) return json({ ok: false }, 429, cors(env, req));
  let b; try { b = await req.json(); } catch { return json({ ok: false }, 400, cors(env, req)); }
  const clip = (v, n = 300) => String(v || "").trim().slice(0, n);
  if (!SESSION_RE.test(b.session_id || "")) return json({ ok: false }, 400, cors(env, req));
  const o = await getOrder(db, b.session_id);
  if (!o || !o.purchased_at) return json({ ok: false, reason: "not_confirmed" }, 400, cors(env, req));
  const ins = await db.prepare("INSERT OR IGNORE INTO intake (order_id, business_name, website, city_state, best_contact, notes, received_at) VALUES (?,?,?,?,?,?,?)")
    .bind(o.id, clip(b.business_name, 150), clip(b.website, 300), clip(b.city_state, 100), clip(b.best_contact, 20), clip(b.notes, 2000), now()).run();
  if (ins.meta.changes === 0) return json({ ok: true, duplicate: true }, 200, cors(env, req));
  o.intake_received_at = now(); await saveOrder(db, o);
  await enqueue(db, o.id, "alert_intake", "email", `Intake received: ${clip(b.business_name, 150)} (${o.email})`,
    [`Business: ${clip(b.business_name, 150)}`, `Website or listing: ${clip(b.website, 300)}`, `City and state: ${clip(b.city_state, 100)}`,
     `Best contact: ${clip(b.best_contact, 20)}`, `Notes: ${clip(b.notes, 2000)}`, `Internal target: ${formatET(internalDue(env, o))}`, `Customer promise: ${formatET(o.delivery_due)}`, `Order: ${o.id}`].join("\n"));
  if (env.HS_INTAKE_FORM_ID) await enqueue(db, o.id, "intake_form", "hubspot_intake", null, null);
  ctx.waitUntil(flushOutbox(env, db, hubspot(env, new Budget(10)), o.id).catch(() => {}));
  return json({ ok: true }, 200, cors(env, req));
}

async function adminBackfill(env, req) {
  if (!env.ADMIN_TOKEN || req.headers.get("Authorization") !== `Bearer ${env.ADMIN_TOKEN}`) return new Response("no", { status: 403 });
  const from = new URL(req.url).searchParams.get("from");
  const s = Math.floor(Date.parse(from) / 1000);
  if (!s) return new Response("from=YYYY-MM-DD required", { status: 400 });
  await env.DB.prepare("INSERT INTO meta (k, v) VALUES ('recon_from', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(String(s)).run();
  return json({ ok: true, reconcile_from: from, note: "The next hourly run (or the next few, for large ranges) pulls everything since this date." });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: cors(env, req) });
    if (req.method === "POST" && url.pathname === "/stripe/webhook") return webhook(env, ctx, req);
    if (req.method === "GET" && url.pathname === "/api/session-status") return sessionStatus(env, req);
    if (req.method === "POST" && url.pathname === "/api/intake") return intakeSubmit(env, ctx, req);
    if (req.method === "POST" && url.pathname === "/admin/backfill") return adminBackfill(env, req);
    return new Response("Not found", { status: 404 });
  },
  async scheduled(_evt, env, ctx) { ctx.waitUntil(scheduled(env)); },
};

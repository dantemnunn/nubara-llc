// Thin clients for Stripe and HubSpot. Each counts outgoing calls against a per-run budget
// (Workers Free allows 50 outgoing calls per invocation).
import { PORTAL } from "./config.js";

export class Budget {
  constructor(max = 45) { this.left = max; }
  take(n = 1) { if (this.left < n) throw new BudgetError(); this.left -= n; }
}
export class BudgetError extends Error { constructor() { super("call budget used up for this run"); } }

// ---------- Stripe ----------
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
// Verify the Stripe-Signature header (HMAC-SHA256 of "<t>.<raw body>"), 5-minute tolerance.
export async function verifyStripeSignature(rawBody, header, secret, nowMs = Date.now()) {
  if (!header || !secret) return false;
  let t = null; const v1 = [];
  for (const kv of header.split(",")) {
    const [k, v] = kv.split("=");
    if (k === "t") t = v; else if (k === "v1") v1.push(v);
  }
  if (!t || !v1.length || Math.abs(nowMs / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${rawBody}`)));
  return v1.some((s) => safeEqual(s, sig));
}

export function stripe(env, budget) {
  const get = async (path, params = {}) => {
    budget.take();
    const q = new URLSearchParams(params).toString();
    const r = await fetch(`https://api.stripe.com/v1/${path}${q ? "?" + q : ""}`, {
      headers: { Authorization: `Bearer ${env.STRIPE_KEY}`, "Stripe-Version": "2024-06-20" },
    });
    const j = await r.json();
    if (!r.ok) throw new Error(`Stripe ${path}: ${r.status} ${j?.error?.message || ""}`);
    return j;
  };
  return {
    session: (id) => get(`checkout/sessions/${encodeURIComponent(id)}`),
    sessionByPI: async (pi) => (await get("checkout/sessions", { payment_intent: pi, limit: "1" })).data[0] || null,
    charge: (id) => get(`charges/${encodeURIComponent(id)}`),
    list: (what, params) => get(what, params),
  };
}

// ---------- HubSpot ----------
export function hubspot(env, budget) {
  const call = async (method, path, body, host = "https://api.hubapi.com") => {
    budget.take();
    const r = await fetch(`${host}${path}`, {
      method,
      headers: { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    const j = text ? JSON.parse(text) : {};
    if (!r.ok) throw new Error(`HubSpot ${method} ${path}: ${r.status} ${j.message || text.slice(0, 200)}`);
    return j;
  };
  const searchOne = async (obj, prop, value, properties = []) => {
    const j = await call("POST", `/crm/v3/objects/${obj}/search`, {
      filterGroups: [{ filters: [{ propertyName: prop, operator: "EQ", value }] }], properties, limit: 1,
    });
    return j.results?.[0] || null;
  };
  return {
    findContact: (email) => searchOne("contacts", "email", email),
    createContact: (properties) => call("POST", "/crm/v3/objects/contacts", { properties }),
    findDeal: (prop, value, properties) => searchOne("deals", prop, value, properties),
    getDeal: (id, properties) => call("GET", `/crm/v3/objects/deals/${id}?properties=${properties.join(",")}`),
    createDeal: (body) => call("POST", "/crm/v3/objects/deals", body),
    updateDeal: (id, properties) => call("PATCH", `/crm/v3/objects/deals/${id}`, { properties }),
    searchDeals: (filters, properties, after) => call("POST", "/crm/v3/objects/deals/search", {
      filterGroups: [{ filters }], properties, limit: 100, ...(after ? { after } : {}),
    }),
    // Authenticated form submission (the private-app token; no page-domain spam check).
    submitForm: (formId, fields, pageUri) => call("POST",
      `/submissions/v3/integration/secure/submit/${PORTAL}/${formId}`,
      { fields: Object.entries(fields).filter(([, v]) => v != null && v !== "").map(([name, value]) => ({ objectTypeId: "0-1", name, value: String(value) })),
        context: { pageUri, pageName: "NUBARA checkout" } }, "https://api.hsforms.com"),
  };
}

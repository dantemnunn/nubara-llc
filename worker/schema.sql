-- NUBARA order ledger (Cloudflare D1). Source of truth for payments; HubSpot is synced from it.

-- Every Stripe event received. Primary key blocks duplicate processing.
CREATE TABLE IF NOT EXISTS events (
  id           TEXT PRIMARY KEY,          -- Stripe event id (evt_...)
  type         TEXT NOT NULL,
  livemode     INTEGER NOT NULL,
  created      INTEGER NOT NULL,          -- Stripe timestamp (s)
  received_at  INTEGER NOT NULL,          -- ms
  status       TEXT NOT NULL,             -- received | done | ignored | error
  order_id     TEXT,
  error        TEXT
);

-- One row per Stripe checkout session = one order.
CREATE TABLE IF NOT EXISTS orders (
  id                    TEXT PRIMARY KEY,   -- checkout session id (cs_...)
  livemode              INTEGER NOT NULL,
  payment_intent        TEXT,
  email                 TEXT,
  first_name            TEXT,
  last_name             TEXT,
  product               TEXT NOT NULL,
  amount_paid           INTEGER NOT NULL DEFAULT 0,   -- cents
  amount_refunded       INTEGER NOT NULL DEFAULT 0,   -- cents
  currency              TEXT NOT NULL DEFAULT 'usd',
  payment_status        TEXT NOT NULL,      -- payment_pending | paid | failed | partially_refunded | refunded | disputed | dispute_won | dispute_lost
  dispute_status        TEXT,
  purchased_at          INTEGER,            -- ms, when funds succeeded
  processing_start      INTEGER,
  delivery_due          INTEGER,
  refund_deadline       INTEGER,
  partner_code          TEXT,
  partner_code_status   TEXT,               -- approved | unrecognized | none
  commission_cents      INTEGER NOT NULL DEFAULT 0,
  commission_status     TEXT,               -- pending_review | on_hold | approved | paid | void | ceo_review
  commission_eligible_on INTEGER,
  hs_contact_id         TEXT,
  hs_deal_id            TEXT,
  sync_status           TEXT NOT NULL DEFAULT 'pending',   -- pending | synced | failed
  sync_attempts         INTEGER NOT NULL DEFAULT 0,
  last_error            TEXT,
  dirty                 INTEGER NOT NULL DEFAULT 1,        -- 1 = HubSpot deal needs update
  fulfillment_status    TEXT,               -- last value read from HubSpot (Ruth sets it there)
  intake_received_at    INTEGER,
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_pi ON orders(payment_intent);
CREATE INDEX IF NOT EXISTS orders_sync ON orders(dirty);
CREATE INDEX IF NOT EXISTS orders_due ON orders(delivery_due);

-- Outbox: every email, alert and HubSpot confirmation trigger, at most once per order + kind.
-- Inserted before sending (duplicates blocked by the key); sent_at set only after success,
-- so an interrupted send is retried by the hourly job instead of lost or repeated.
CREATE TABLE IF NOT EXISTS outbox (
  order_id  TEXT NOT NULL,                -- order id, or 'digest' for daily lists
  kind      TEXT NOT NULL,                -- confirmation | alert_new | alert_refund:<cents> | due_today:<date> ...
  channel   TEXT NOT NULL,                -- email | hubspot_confirm
  subject   TEXT,
  body      TEXT,
  created   INTEGER NOT NULL,
  attempts  INTEGER NOT NULL DEFAULT 0,
  sent_at   INTEGER,
  last_error TEXT,
  PRIMARY KEY (order_id, kind)
);
CREATE INDEX IF NOT EXISTS outbox_unsent ON outbox(sent_at);

-- Intake form answers, one per paid order.
CREATE TABLE IF NOT EXISTS intake (
  order_id       TEXT PRIMARY KEY,
  business_name  TEXT,
  website        TEXT,
  city_state     TEXT,
  best_contact   TEXT,
  notes          TEXT,
  received_at    INTEGER NOT NULL
);

-- Small key/value store: reconciliation watermark, etc.
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);

-- Rate limiting for the public session-check endpoint.
CREATE TABLE IF NOT EXISTS ratelimit (bucket TEXT PRIMARY KEY, n INTEGER NOT NULL, expires INTEGER NOT NULL);

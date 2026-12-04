// HubSpot internal names. Confirm against the portal after the fields are created
// (HubSpot builds internal names from labels) and adjust here if any differ.
// Free HubSpot plan: 10 custom deal properties max. Only these 10 are custom; the
// rest of the order (product, partner code, commission, refunds, processing start,
// commission eligibility) goes into the standard deal "description" field as text.
export const HS = {
  // Deal fields (custom, 10)
  orderSource: "order_source",
  sessionId: "stripe_checkout_session_id",
  paymentStatus: "payment_status",
  purchasedAt: "purchased_at",
  deliveryDue: "delivery_due",
  refundDeadline: "refund_deadline",
  fulfillment: "fulfillment_status",
  partnerCode: "partner_code",
  commissionStatus: "commission_status",
  testRecord: "internal_test_record",
  // Deal field (standard)
  details: "description",
  // Contact fields used by the confirmation email
  latestDue: "latest_order_delivery_due",
  latestOrderId: "latest_order_id",
};

// Existing HubSpot portal facts (read through the connector, Dec 3, 2026).
export const PORTAL = "247321961";
export const PIPELINE = "default";            // "Nubara Clients" (free plan: 1 pipeline)
export const STAGE_CLOSED_WON = "4559061722";
export const CEO_OWNER_ID = "98710663";        // Dante Nunnally
export const DEAL_TO_CONTACT = 3;             // HubSpot-defined association type

export const PRODUCT = { key: "visibara_score", name: "Visibara Score", commissionRate: 0.2 };

// Dropdown values (internal names) used on both the ledger and HubSpot.
export const PAY = {
  pending: "payment_pending", paid: "paid", failed: "failed", partial: "partially_refunded",
  refunded: "refunded", disputed: "disputed", won: "dispute_won", lost: "dispute_lost",
};
export const COMM = {
  pending: "pending_review", hold: "on_hold", approved: "approved", paid: "paid",
  void: "void", review: "ceo_review",
};
export const FUL = {
  notStarted: "not_started", inProgress: "in_progress", delivered: "delivered",
  refundOwed: "refund_owed", closed: "closed",
};
// Commission statuses only the CEO sets; automation never overwrites them.
export const CEO_SET = new Set([COMM.approved, COMM.paid]);

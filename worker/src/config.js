// HubSpot internal names. Confirm against the portal after the fields are created
// (HubSpot builds internal names from labels) and adjust here if any differ.
export const HS = {
  // Deal fields
  orderSource: "order_source",
  sessionId: "stripe_checkout_session_id",
  product: "product_purchased",
  amountPaid: "amount_paid",
  amountRefunded: "amount_refunded",
  paymentStatus: "payment_status",
  purchasedAt: "purchased_at",
  processingStarts: "processing_starts",
  deliveryDue: "delivery_due",
  refundDeadline: "refund_deadline",
  fulfillment: "fulfillment_status",
  partnerCode: "partner_code",
  commissionAmount: "commission_amount",
  commissionStatus: "commission_status",
  commissionEligible: "commission_eligible_on",
  testRecord: "internal_test_record",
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

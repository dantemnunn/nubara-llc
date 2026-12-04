# Visibara Score – Customer Service & Fulfillment Guide

For: Ruth (customer communication, follow-ups, fulfillment coordination)
Oversight: Dante (sales, payments, refunds, commission approvals)
Tools: HubSpot (CRM), Stripe (payments), clients@nubaragroup.com (all customer email)

---

## 1. The policy (approved Dec 4, 2026)

| | |
|---|---|
| Price | $149, one time |
| Our internal target | Deliver within **1 business day** of processing beginning |
| What the customer is promised | Delivered within **2–3 business days** of purchase |
| Refund guarantee | Full refund if not delivered within **5 business days of processing beginning** |
| Business days | Monday–Friday, excluding company holidays. Hours: 8 AM–4 PM ET Mon–Thu, 8 AM–12 PM ET Fri |
| Processing begins | At purchase, if during business hours; otherwise 8 AM ET the next business day |
| Credit | The $149 counts toward the setup fee of any plan bought within 14 days, once per client |

**Purchases made before the policy change keep their original terms** (delivery within 1 business day, refund after 2). The system handles this automatically. Always go by the dates shown on the order, not the website.

Company holidays: New Year's Day, Memorial Day, Juneteenth, Independence Day, Labor Day, Thanksgiving Day, the day after Thanksgiving, Christmas Day (observed on the nearest weekday when they fall on a weekend).

---

## 2. What happens automatically when someone buys

1. **Customer pays** through Stripe.
2. **Thank-you page** shows their delivery date and asks for their business name, website and city (intake).
3. **Customer gets a confirmation email** from clients@ with their delivery date.
4. **Team gets a "New Visibara Score order" email** showing:
   - Internal target (when we aim to deliver)
   - Customer promise (the date they were told)
   - Refund deadline
5. **HubSpot gets a deal** ("Visibara Score – [name]"), owned by Dante, with:
   - `delivery_due` = the customer promise date
   - `refund_deadline`
   - `fulfillment_status` = not_started
   - Description box: internal target, processing start, partner code, commission

## 3. Reminder emails you may get

| Email | When | What to do |
|---|---|---|
| Follow up: no intake yet | 1 business hour after purchase with no intake | Contact the customer for business name, website, city. Deadlines do **not** pause. |
| Due today | 8 AM on business days | List of orders with today's internal target |
| At risk | 2 business hours before the internal target | Finish and deliver today |
| Behind internal target | Internal target passed, customer promise not yet | Deliver as soon as possible. The customer is still within their promise. |
| OVERDUE (copied to Dante) | Customer promise passed | Deliver immediately and email the customer an update |
| REFUND OWED (copied to Dante) | 5 business days passed without delivery | Dante issues the full refund in Stripe |

## 4. Producing and delivering the report (TECH-004)

1. Run the checks using the **Scoring Guide** (Drive: *Amadi work → TECH-004 Visibara Score → TECH-004_Scoring-Guide_FINAL_Visibara.md*).
2. Fill in the **report template** (*TECH-004_Visibara-Score-Template_FINAL (Visibara text).html*): business name, location, date, points and findings for each item. The template adds up the score and picks the top 3 fixes. Fix #3 is always the matching NUBARA offer ($199 Google Listing Fix or $399 One-Page Website).
3. Render it to a PDF (2–3 pages). Check for no red "REPORT DATA ERROR" banner and no PLACEHOLDER text.
4. Email the PDF to the customer from **clients@nubaragroup.com** using the **Report Delivery Email** template in the same folder.
5. In HubSpot, set the deal's **fulfillment_status = delivered**. That stops all reminders.

## 5. Common replies

**"When will I get my report?"**
> Hi [name], thanks for your order. Your Visibara Score will be delivered by [customer promise date from HubSpot]. We'll email it to you as a PDF. If you haven't sent us your business details yet, just reply with your business name, website (or Google listing) and city.

**"It's late."**
> Forward to Dante if the customer promise has passed. If it's within the promise window, confirm the date and that we're on it.

**"I want a refund."**
> Don't promise anything. Forward to Dante. He handles all refunds in Stripe. If the 5-business-day deadline passed without delivery, a full refund is owed under our policy.

**"Can you fix these things for me?"**
> Thank them, and share the matching service (Google Listing Fix $199, One-Page Website $399, or a monthly plan). Remind them their $149 counts toward the setup fee of any plan bought within 14 days, once per client.

## 6. Partner codes & commissions
- Customers enter a partner code at checkout. It shows on the deal (`partner_code`).
- Commission: 20%, paid once per new client. It becomes eligible 30 days after the client's payment and is paid monthly after Dante approves it (`commission_status`).
- Only Dante changes `commission_status` to approved or paid. Refunds don't earn a commission.

## 7. Rules
- Never promise rankings, calls or results.
- Never share one customer's report or details with another.
- All customer email goes through clients@nubaragroup.com.

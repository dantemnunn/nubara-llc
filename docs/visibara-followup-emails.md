# Visibara Score – Post-Delivery Follow-Up Emails (DRAFT for review)

Status: draft for CEO review. Not connected to anything yet. Nothing is sent until approved.
Sender: Ruth, from clients@nubaragroup.com. Uses the same 4 report sections as TECH-004 (Google Business Profile 30, Website 25, Social pages 15, AI search answers 30).

## How it works

After a Visibara Score is marked **Delivered** in HubSpot (`fulfillment_status = delivered`), the customer gets 3 short emails. Each one recommends the service that matches the **lowest-scoring area** in their own report. No email promises results, and none quotes other customers.

The anchor offer comes from the existing website terms:
**"The $149 Visibara Score counts toward the setup fee of any plan bought within 14 days, once per client."**
That's why the sequence ends before day 14.

### Which service to recommend

| Lowest area in their report | Recommend | Price (from website) |
|---|---|---|
| Google Business Profile & reviews | Google Listing Fix | $199 one-time |
| Website | One-Page Website | $399 one-time |
| Social pages | Social Media Content | $397/mo |
| AI search answers (includes directory listings) | Starter monthly plan (Google profile, local SEO, steady posting) | From $597/mo + $199 setup |
| Two or more areas under 50% | Starter monthly plan | From $597/mo + $199 setup |
| Most areas low and they want it all handled | Growth monthly plan | From $797/mo + $499 setup |

Merge fields used: `{first name}`, `{business name}`, `{score}`, `{lowest area}`, `{top fix}`, `{recommended service}`, `{credit deadline}` (delivery date + 14 days).

---

## Email 1 · Day 1 after delivery · "Your top fix, made simple"

**Subject:** Your #1 fix for {business name}

Hi {first name},

Thanks again for getting your Visibara Score. Your overall score was **{score}/100**, and your biggest opportunity is **{lowest area}**.

The first fix on your list was:
**{top fix}**

You can absolutely do this yourself. Your report explains how. If you'd rather we handle it, our **{recommended service}** covers exactly this.

Questions about your report? Just reply to this email.

— The NUBARA team
clients@nubaragroup.com · 470-798-0045

---

## Email 2 · Day 5 after delivery · "What the rest of your report means"

**Subject:** {business name}: the next 3 fixes

Hi {first name},

Most businesses start with the first fix and stop there. Here are the next ones from your report, in order:

1. {fix 2}
2. {fix 3}
3. {fix 4}

If more than one area needs work, our monthly plans keep everything updated for you: your Google profile, local SEO, and regular posts. Plans start at $597/month.

Reminder: your $149 Visibara Score counts toward the setup fee of any plan bought by **{credit deadline}** (once per client).

Want to talk it through? Reply and we'll set up a quick call.

— The NUBARA team

---

## Email 3 · Day 11 after delivery · "Your $149 credit ends soon"

**Subject:** Your $149 credit ends {credit deadline}

Hi {first name},

Quick reminder: the $149 you paid for your Visibara Score counts toward the setup fee of any NUBARA plan you buy by **{credit deadline}**. After that date, the credit no longer applies.

Based on your report, we'd suggest starting with **{recommended service}**.

[See plans and pricing](https://www.nubaragroup.com/#packages) · or reply to this email with any questions.

No pressure either way. Your report is yours to keep and use.

— The NUBARA team

---

## Rules for this sequence
- No testimonials, reviews, customer results or before-and-after claims.
- No "guaranteed rankings" or similar promises.
- Every email includes the unsubscribe link (HubSpot adds it automatically).
- Stop the sequence if the customer buys a plan, replies, or has an open refund or dispute.

## Open items before turning it on
1. Approve the wording above.
2. Ruth copies `{score}`, `{lowest area}` and the fixes from the finished TECH-004 report. They're already listed in the report delivery email.
3. Keep it simple: Ruth sends these by hand from clients@ on day 1, 5 and 11 after delivery, using these as copy-paste templates. No new software. Automation can come later if volume requires it.

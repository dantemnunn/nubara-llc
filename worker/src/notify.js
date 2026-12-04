// Internal alerts to the team inbox. Primary: Cloudflare Email Routing "send_email" binding
// to a verified destination address (free). Fallback (no DNS change needed): a HubSpot
// internal-alert form whose submission notifies Ruth.

function mime({ from, to, subject, text }) {
  const enc = (s) => `=?UTF-8?B?${btoa(unescape(encodeURIComponent(s)))}?=`;
  return [
    `From: NUBARA Orders <${from}>`,
    `To: ${to}`,
    `Subject: ${enc(subject)}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split("@")[1]}>`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    text,
  ].join("\r\n");
}

export async function sendAlert(env, hs, { subject, body, to }) {
  const prefix = env.MODE === "live" ? "" : "[TEST MODE] ";
  if (env.ALERT_MODE === "hubspot") {
    if (to !== env.ALERT_TO) return; // HubSpot fallback notifies the team once (Ruth + CEO via form notifications)
    return hs.submitForm(env.HS_ALERT_FORM_ID, {
      email: env.ALERT_CONTACT_EMAIL, message: `${prefix}${subject}\n\n${body}`,
    }, "https://www.nubaragroup.com/thank-you/");
  }
  const { EmailMessage } = await import("cloudflare:email");
  const msg = new EmailMessage(env.ALERT_FROM, to,
    mime({ from: env.ALERT_FROM, to, subject: prefix + subject, text: body }));
  await env.ALERTS.send(msg);
}

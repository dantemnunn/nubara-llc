/* NUBARA Group shared form handler (Phase 1 + Phase 2).
   Inline validation, email typo hints, double-submit protection,
   service-specific email subjects and a branded confirmation card.
   Phase 2: each request goes to HubSpot (the CRM) first, then to Web3Forms
   as a backup email that says whether HubSpot received it.
   Usage: NubaraForm(formElement, {service, subject(data), success(data),
                     hubspot: {formId, testFormId, fields(data)}}) */
(function () {
  "use strict";
  var NAVY = "#1B2A4A", GOLD = "#C9A227";
  var css =
    "form[hidden]{display:none!important}" +
    ".nf-err{display:block;margin-top:6px;font-size:13.5px;font-weight:600;color:#B3261E;line-height:1.35}" +
    ".nf-hint{display:block;margin-top:6px;font-size:13.5px;color:#5A6275}" +
    ".nf-hint button{background:none;border:0;padding:0;font:inherit;font-weight:700;color:" + NAVY + ";text-decoration:underline;cursor:pointer}" +
    "[aria-invalid=true]{border-color:#B3261E!important;box-shadow:0 0 0 3px rgba(179,38,30,.12)!important}" +
    ".nf-success{background:" + NAVY + ";color:#FFF8E7;border:2px solid " + GOLD + ";border-radius:18px;padding:28px 24px;text-align:center;outline:none}" +
    ".nf-success .nf-mark{width:56px;height:56px;margin:0 auto 14px;border-radius:50%;background:" + GOLD + ";color:" + NAVY + ";display:grid;place-items:center;font-size:30px;font-weight:800}" +
    ".nf-success h3{margin:0 0 8px;font-family:Montserrat,sans-serif;font-size:22px;color:#fff}" +
    ".nf-success p{margin:0 0 10px;font-size:15.5px;line-height:1.55;color:rgba(255,248,231,.88)}" +
    ".nf-success .nf-from{font-size:14px;color:#E3C766}" +
    ".nf-success .nf-next{display:inline-block;margin-top:8px;background:" + GOLD + ";color:" + NAVY + ";font-weight:700;padding:12px 20px;border-radius:999px;text-decoration:none}" +
    ".nf-success .nf-again{display:block;margin:14px auto 0;background:none;border:0;color:rgba(255,248,231,.7);font:inherit;font-size:14px;text-decoration:underline;cursor:pointer}" +
    ".nf-success .nf-tag{margin-top:14px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:" + GOLD + "}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  var TYPOS = { "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gmail.co": "gmail.com", "gnail.com": "gmail.com", "gmail.con": "gmail.com",
    "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yahoo.co": "yahoo.com", "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com",
    "outlok.com": "outlook.com", "outlook.co": "outlook.com", "iclod.com": "icloud.com", "icloud.co": "icloud.com", "aol.co": "aol.com" };

  function box(input) { return input.closest("label") || input.parentNode; }
  function setMsg(input, cls, html) {
    var b = box(input), old = b.querySelector("." + cls);
    if (!html) { if (old) old.remove(); if (cls === "nf-err") input.removeAttribute("aria-invalid"); return; }
    if (!old) { old = document.createElement("span"); old.className = cls; if (cls === "nf-err") old.setAttribute("role", "alert"); b.appendChild(old); }
    old.innerHTML = html;
    if (cls === "nf-err") input.setAttribute("aria-invalid", "true");
  }
  function problem(input) {
    var v = (input.value || "").trim();
    if (input.type === "checkbox") return input.required && !input.checked ? "Please check this box to continue." : "";
    if (input.required && !v) return input.tagName === "SELECT" ? "Please choose an option." : "Please fill in this field.";
    if (!v) return "";
    if (input.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return "Please enter a valid email, like name@business.com.";
    if (input.type === "tel") { var d = v.replace(/\D/g, ""); if (d.length < 10 || d.length > 15) return "Please enter a phone number with area code."; }
    return "";
  }
  function typo(input) {
    if (input.type !== "email") return;
    var v = (input.value || "").trim(), at = v.lastIndexOf("@");
    var fix = at > 0 && TYPOS[v.slice(at + 1).toLowerCase()];
    if (!fix) { setMsg(input, "nf-hint", ""); return; }
    var sug = v.slice(0, at + 1) + fix;
    setMsg(input, "nf-hint", "Did you mean <button type=\"button\">" + sug.replace(/</g, "&lt;") + "</button>?");
    box(input).querySelector(".nf-hint button").onclick = function () { input.value = sug; setMsg(input, "nf-hint", ""); setMsg(input, "nf-err", ""); };
  }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ---- Phase 2: HubSpot + attribution ----
  var HS_PORTAL = "247321961";
  var HS_HOSTS = ["https://api-na2.hsforms.com", "https://api.hsforms.com"];
  // Live only on the real domain. Preview copies never write to the live HubSpot forms.
  var LIVE = /(^|\.)nubaragroup\.com$/i.test(location.hostname);
  var ATTR_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref"];

  function attribution() { return (window.NubaraConsent && NubaraConsent.attribution()) || {}; }
  function cookie(n) { var m = document.cookie.match(new RegExp("(?:^|; )" + n + "=([^;]*)")); return m ? decodeURIComponent(m[1]) : ""; }

  function sendHubSpot(hs, raw) {
    var formId = LIVE ? hs.formId : hs.testFormId;
    if (!formId) return Promise.resolve("skipped (preview copy)");
    var map = hs.fields(raw), list = [], a = attribution();
    // Visit source and test flag go to HubSpot too (hidden fields on every form).
    map.campaign_source = a.utm_source; map.campaign_medium = a.utm_medium; map.campaign_name = a.utm_campaign;
    map.partner_referral_code = a.ref;
    if (!LIVE) map.internal_test_record = "true";
    Object.keys(map).forEach(function (k) { var v = map[k]; if (v !== undefined && v !== null && String(v).trim() !== "") list.push({ objectTypeId: "0-1", name: k, value: String(v).trim() }); });
    var ctx = { pageUri: location.href.split("#")[0], pageName: document.title };
    var hutk = cookie("hubspotutk"); if (hutk) ctx.hutk = hutk;   // only exists after cookie consent
    var body = JSON.stringify({ fields: list, context: ctx });
    function tryHost(i) {
      return fetch(HS_HOSTS[i] + "/submissions/v3/integration/submit/" + HS_PORTAL + "/" + formId, { method: "POST", headers: { "Content-Type": "application/json" }, body: body })
        .then(function (r) { if (r.ok) return "saved"; return r.text().then(function (t) { throw new Error("HTTP " + r.status + " " + t.slice(0, 160)); }); },
              function (err) { if (i + 1 < HS_HOSTS.length) return tryHost(i + 1); throw err; });
    }
    return tryHost(0);
  }

  window.NubaraForm = function (f, o) {
    if (!f) return;
    var btn = f.querySelector("button[type=submit]"), label = btn.textContent, sending = false;
    var status = f.querySelector(".form-status");
    var fields = [].slice.call(f.querySelectorAll("input,select,textarea")).filter(function (i) { return i.type !== "hidden" && !i.classList.contains("hp"); });
    fields.forEach(function (i) {
      i.addEventListener("blur", function () { if (i.value) { setMsg(i, "nf-err", problem(i)); typo(i); } });
      i.addEventListener("input", function () { if (i.getAttribute("aria-invalid")) setMsg(i, "nf-err", problem(i)); });
      i.addEventListener("change", function () { if (i.getAttribute("aria-invalid")) setMsg(i, "nf-err", problem(i)); });
    });

    function showSuccess(data) {
      var s = o.success(data), card = document.createElement("div");
      card.className = "nf-success"; card.tabIndex = -1; card.setAttribute("role", "status");
      card.innerHTML = '<div class="nf-mark" aria-hidden="true">&#10003;</div><h3>' + esc(s.title) + "</h3><p>" + esc(s.body) + "</p>" +
        '<p class="nf-from">Our reply will come from clients@nubaragroup.com. Please check your spam folder just in case.</p>' +
        (s.nextHref ? '<a class="nf-next" href="' + s.nextHref + '">' + esc(s.nextText) + "</a>" : "") +
        '<button type="button" class="nf-again">Send another request</button><div class="nf-tag">NUBARA Group &middot; Brand Today. Grow Tomorrow.</div>';
      f.hidden = true; f.parentNode.insertBefore(card, f.nextSibling);
      card.querySelector(".nf-again").onclick = function () { card.remove(); f.reset(); f.hidden = false; if (status) { status.textContent = ""; status.className = "form-status"; } };
      card.scrollIntoView({ behavior: "smooth", block: "center" }); card.focus({ preventScroll: true });
    }

    f.addEventListener("submit", function (e) {
      e.preventDefault();
      if (sending) return;
      var first = null;
      fields.forEach(function (i) { var m = problem(i); setMsg(i, "nf-err", m); if (m && !first) first = i; });
      if (first) {
        if (status) { status.textContent = "Please fix the highlighted fields."; status.className = "form-status err"; }
        first.scrollIntoView({ behavior: "smooth", block: "center" }); first.focus({ preventScroll: true });
        return;
      }
      var raw = Object.fromEntries(new FormData(f));
      // Same request sent from this browser in the last 10 minutes: don't send it twice.
      var key = "nf_" + (f.id || "form") + "_" + String(raw.email || "").toLowerCase() + "_" + String(raw.package || raw.business_name || raw.name || "");
      try { var prev = +sessionStorage.getItem(key); if (prev && Date.now() - prev < 600000) { showSuccess(raw); return; } } catch (x) {}
      var data = { service: o.service };
      Object.keys(raw).forEach(function (k) { data[k] = raw[k]; });
      data.subject = o.subject(raw);
      sending = true; btn.disabled = true; btn.textContent = "Sending...";
      if (status) { status.textContent = ""; status.className = "form-status"; }
      if (!LIVE) data.subject = "[INTERNAL TEST] " + data.subject;
      var attr = attribution();
      ATTR_KEYS.forEach(function (k) { if (attr[k]) data[k] = attr[k]; });
      if (attr.landing_page) data.landing_page = attr.landing_page;
      var hs = o.hubspot ? sendHubSpot(o.hubspot, raw).then(function (st) { return { ok: st === "saved", note: st }; }, function (err) { return { ok: false, note: "FAILED: " + err.message }; })
                         : Promise.resolve({ ok: false, note: "not connected" });
      hs.then(function (h) {
        data.hubspot_status = h.ok ? "Saved to HubSpot" : "NOT saved to HubSpot (" + h.note + "). Please add this lead to HubSpot by hand.";
        return fetch(f.action, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(data) })
          .then(function (r) { return r.json().then(function (j) { return r.ok && j.success !== false; }); }, function () { return false; })
          .then(function (mailed) { return h.ok || mailed; });
      })
        .then(function (ok) {
          if (!ok) throw new Error("not sent");
          try { sessionStorage.setItem(key, String(Date.now())); } catch (x) {}
          showSuccess(raw);
        })
        .catch(function () {
          if (status) { status.innerHTML = 'Something went wrong and your request was not sent. Please try again, call or text <a href="tel:+14707980045">470-798-0045</a>, or email <a href="mailto:clients@nubaragroup.com">clients@nubaragroup.com</a>.'; status.className = "form-status err"; }
        })
        .finally(function () { sending = false; btn.disabled = false; btn.textContent = label; });
    });
  };
  // Small helpers the pages use to build HubSpot field values.
  NubaraForm.first = function (n) { return String(n || "").trim().split(/\s+/)[0] || ""; };
  NubaraForm.last = function (n) { return String(n || "").trim().split(/\s+/).slice(1).join(" "); };
  NubaraForm.pick = function (map, v) { v = String(v || ""); for (var k in map) { if (v.indexOf(k) === 0) return map[k]; } return ""; };
})();

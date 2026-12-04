/* NUBARA Group shared form handler (Phase 1).
   Inline validation, email typo hints, double-submit protection,
   service-specific email subjects and a branded confirmation card.
   Usage: NubaraForm(formElement, {service, subject(data), success(data)}) */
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
      fetch(f.action, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().then(function (j) { return r.ok && j.success !== false; }); })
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
})();

/* NUBARA Group cookie choice + visit source (Phase 2).
   - Remembers where a visitor came from (utm_* tags and ?ref= partner links)
     for this browser session only, so a form request can say how they found us.
   - Shows a small cookie choice bar. Only if the visitor clicks Accept do we
     load HubSpot's tracking code and keep the visit source for up to 90 days.
   - Decline (or no choice yet) = no HubSpot tracking, nothing kept past the session. */
(function () {
  "use strict";
  var CHOICE = "nubara_cookie_choice", ATTR = "nubara_visit_source", DAYS = 90;
  var HS_SCRIPT = "https://js-na2.hs-scripts.com/247321961.js";
  var LIVE = /(^|\.)nubaragroup\.com$/i.test(location.hostname);
  var KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref"];

  function get(store, k) { try { return window[store].getItem(k); } catch (e) { return null; } }
  function set(store, k, v) { try { window[store].setItem(k, v); } catch (e) {} }
  function del(store, k) { try { window[store].removeItem(k); } catch (e) {} }
  function choice() { var c = get("localStorage", CHOICE); return c ? c.split("|")[0] : ""; }

  // 1. Capture the visit source from the URL (first source in the session wins).
  (function () {
    var q = new URLSearchParams(location.search), found = {}, any = false;
    KEYS.forEach(function (k) { var v = (q.get(k) || "").trim().slice(0, 100); if (v) { found[k] = v; any = true; } });
    if (!any || get("sessionStorage", ATTR)) return;
    found.landing_page = location.pathname;
    found.ts = Date.now();
    set("sessionStorage", ATTR, JSON.stringify(found));
    if (choice() === "accepted") set("localStorage", ATTR, JSON.stringify(found));
  })();

  function attribution() {
    var s = get("sessionStorage", ATTR);
    if (s) { try { return JSON.parse(s); } catch (e) {} }
    if (choice() !== "accepted") return {};
    var l = get("localStorage", ATTR);
    if (!l) return {};
    try { var o = JSON.parse(l); if (Date.now() - (o.ts || 0) < DAYS * 864e5) return o; } catch (e) {}
    del("localStorage", ATTR); return {};
  }

  function loadTracking() {
    if (!LIVE || document.getElementById("hs-script-loader")) return;
    var s = document.createElement("script");
    s.id = "hs-script-loader"; s.async = true; s.defer = true; s.src = HS_SCRIPT;
    document.body.appendChild(s);
  }

  // Remove HubSpot's tracking cookies if they were set earlier.
  function clearTrackingCookies() {
    var names = ["hubspotutk", "__hstc", "__hssc", "__hssrc", "messagesUtk"];
    var host = location.hostname, doms = ["", host, "." + host, "." + host.replace(/^www\./, "")];
    names.forEach(function (n) { doms.forEach(function (d) {
      document.cookie = n + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/" + (d ? "; domain=" + d : "");
    }); });
  }

  // 2. The cookie choice bar.
  var css =
    ".nc-bar{position:fixed;left:16px;right:16px;bottom:16px;z-index:9999;max-width:720px;margin:0 auto;background:#1B2A4A;color:#FFF8E7;border:2px solid #C9A227;border-radius:16px;padding:16px 18px;box-shadow:0 10px 30px rgba(0,0,0,.25);font-family:Inter,system-ui,sans-serif;font-size:14.5px;line-height:1.5;display:flex;gap:14px;align-items:center;flex-wrap:wrap}" +
    ".nc-bar p{margin:0;flex:1 1 320px}.nc-bar a{color:#E3C766}" +
    ".nc-btns{display:flex;gap:10px;flex-wrap:wrap}" +
    ".nc-bar button{font:inherit;font-weight:700;border-radius:999px;padding:10px 18px;cursor:pointer}" +
    ".nc-ok{background:#C9A227;color:#1B2A4A;border:0}.nc-no{background:transparent;color:#FFF8E7;border:1.5px solid rgba(255,248,231,.6)}";

  function showBar() {
    if (document.querySelector(".nc-bar")) return;
    if (!document.getElementById("nc-css")) { var st = document.createElement("style"); st.id = "nc-css"; st.textContent = css; document.head.appendChild(st); }
    var bar = document.createElement("div");
    bar.className = "nc-bar"; bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "Cookie choice");
    bar.innerHTML = '<p>We use cookies to understand how visitors find us and to follow up on requests you send. ' +
      'You can say no and the site still works. <a href="/privacy-policy.html#cookies">Learn more</a></p>' +
      '<div class="nc-btns"><button type="button" class="nc-no">No thanks</button><button type="button" class="nc-ok">Accept</button></div>';
    document.body.appendChild(bar);
    bar.querySelector(".nc-ok").onclick = function () {
      set("localStorage", CHOICE, "accepted|" + new Date().toISOString());
      var s = get("sessionStorage", ATTR); if (s) set("localStorage", ATTR, s);
      bar.remove(); loadTracking();
    };
    bar.querySelector(".nc-no").onclick = function () {
      var had = choice() === "accepted";
      set("localStorage", CHOICE, "declined|" + new Date().toISOString());
      del("localStorage", ATTR); bar.remove();
      clearTrackingCookies();
      if (had) { var _hsp = window._hsp = window._hsp || []; _hsp.push(["revokeCookieConsent"]); setTimeout(function () { location.reload(); }, 300); }
    };
  }

  window.NubaraConsent = {
    attribution: attribution,
    choice: choice,
    open: showBar   // used by "Cookie settings" on the Privacy Policy page
  };

  function start() {
    if (choice() === "accepted") loadTracking();
    else { clearTrackingCookies(); if (!choice()) showBar(); }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();

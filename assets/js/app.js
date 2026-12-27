/* =============================================================================
   ASSET PORTAL — APP LOGIC
   Reads from window.PORTAL_* (see assets/data/assets.js). No build step.
   ========================================================================== */
(function () {
  "use strict";

  var CFG = window.PORTAL_CONFIG;
  var BRANDS = window.PORTAL_BRANDS;
  var PRODUCTS = window.PORTAL_PRODUCTS;

  /* ---- i18n: portal-wide language selector ----------------------------------
     English is the source and needs no pack. Every other language lives in its
     own file (assets/data/i18n/<code>.js) that is LAZY-LOADED the first time the
     language is selected — so English visitors download zero translation bytes,
     and adding a language never slows the default experience.

     A pack is { ui, products }:
       ui        keyed by the ENGLISH source string; a missing key falls back to
                 English rather than showing a raw key.
       products  description / highlights / warranty / fullDescription.
     (Training moved to G Pen Training, training.gpen.com, which carries its own
     translations — the packs no longer hold course or quiz text.)
     Product names, brand names, filenames, SKUs, units and prices are never
     translated. To revise a language, edit only its pack — no code change. */
  var LANGS = { en: "English", es: "Español", de: "Deutsch", it: "Italiano", fr: "Français", pt: "Português (Brasil)",
                sv: "Svenska", pl: "Polski", da: "Dansk" };
  function isLang(l) { return Object.prototype.hasOwnProperty.call(LANGS, l); }
  var LANG_VER = "20261227a";   // bump with the other asset tokens
  // Load a language pack once. English is a no-op (it IS the source).
  var _langLoading = {};
  function loadLangPack(l, cb) {
    if (l === "en" || (window.PORTAL_I18N && window.PORTAL_I18N[l])) return cb(true);
    if (_langLoading[l]) { _langLoading[l].push(cb); return; }
    _langLoading[l] = [cb];
    var s = document.createElement("script");
    s.src = "assets/data/i18n/" + l + ".js?v=" + LANG_VER;
    function done(ok) {
      var q = _langLoading[l] || []; _langLoading[l] = null;
      q.forEach(function (f) { f(ok); });
    }
    s.onload = function () { done(!!(window.PORTAL_I18N && window.PORTAL_I18N[l])); };
    // If a pack fails to load we stay in English rather than render half-broken.
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }
  function pack() { return (window.PORTAL_I18N && window.PORTAL_I18N[state.lang]) || null; }
  function readLang() {
    try {
      // A ?lang= link wins, and it STICKS: persist it, otherwise a recipient of a
      // translated link drops back to English the moment they refresh or navigate.
      var q = ((location.search.match(/[?&]lang=([a-z]{2})\b/i) || [])[1] || "").toLowerCase();
      if (q && isLang(q)) { try { localStorage.setItem("portal_lang", q); } catch (e2) {} return q; }
      var s = localStorage.getItem("portal_lang");
      // hasOwnProperty, not LANGS[s] — a stored "constructor"/"toString" is truthy
      // against Object.prototype and would boot into a broken language.
      if (isLang(s)) return s;
    } catch (e) {}
    return "en";
  }
  // Has the visitor made an explicit choice (picked a language, followed a
  // ?lang= link, or dismissed the offer)? If not, we may offer once.
  function hasLangPreference() {
    try {
      return isLang(localStorage.getItem("portal_lang")) || localStorage.getItem("portal_lang_asked") === "1";
    } catch (e) { return false; }
  }
  // Which supported language does this browser prefer, if any? Returns "" when
  // English (or nothing we support) is ranked highest — we only offer to people
  // who'd actually want it.
  function browserLang() {
    var list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""]);
    for (var i = 0; i < list.length; i++) {
      var l = String(list[i] || "").toLowerCase().slice(0, 2);
      if (l === "en") return "";              // an English preference ranked higher wins
      if (l !== "en" && isLang(l)) return l;  // es / de / it / fr / pt / sv / pl / da
    }
    return "";
  }
  function dismissLangBar() {
    var bar = $("#lang-bar"); if (!bar) return;
    try { localStorage.setItem("portal_lang_asked", "1"); } catch (e) {}
    bar.classList.remove("show"); bar.hidden = true;
  }
  // The language the offer bar is proposing (set when we decide to show it).
  var _offerLang = "";
  // Wiring is bound once at init, independent of whether the bar is shown, so the
  // buttons behave the same however the bar came to be visible.
  function bindLangBar() {
    var yes = $("#lang-bar-yes"), no = $("#lang-bar-no");
    if (yes) yes.addEventListener("click", function () { dismissLangBar(); setLang(_offerLang || "es"); });
    if (no) no.addEventListener("click", dismissLangBar);
  }
  // Offer the visitor's own language once, and only to browsers that actually
  // prefer one we support. Deliberately does NOT auto-switch: flipping a
  // retailer's portal under them is worse than asking.
  var OFFER_COPY = {
    es: { q: "¿Prefiere ver este portal en español?", yes: "Ver en español", no: "No, gracias" },
    de: { q: "Möchten Sie dieses Portal auf Deutsch ansehen?", yes: "Auf Deutsch ansehen", no: "Nein, danke" },
    it: { q: "Preferisce visualizzare questo portale in italiano?", yes: "Visualizza in italiano", no: "No, grazie" },
    fr: { q: "Préférez-vous consulter ce portail en français ?", yes: "Voir en français", no: "Non, merci" },
    pt: { q: "Prefere ver este portal em português?", yes: "Ver em português", no: "Não, obrigado" },
    sv: { q: "Vill du se den här portalen på svenska?", yes: "Visa på svenska", no: "Nej tack" },
    pl: { q: "Czy wolisz przeglądać ten portal po polsku?", yes: "Pokaż po polsku", no: "Nie, dziękuję" },
    da: { q: "Vil du se denne portal på dansk?", yes: "Vis på dansk", no: "Nej tak" },
    // pt-BR/pt-PT both slice to "pt" in browserLang(); the pack is Brazilian.
  };
  function maybeOfferLang() {
    var bar = $("#lang-bar"); if (!bar) return;
    if (hasLangPreference() || state.lang !== "en") return;
    var l = browserLang(); if (!l || !OFFER_COPY[l]) return;
    _offerLang = l;
    var c = OFFER_COPY[l];
    $("#lang-bar-txt").textContent = c.q;
    $("#lang-bar-yes").textContent = c.yes;
    $("#lang-bar-no").textContent = c.no;
    bar.setAttribute("lang", l);   // screen readers pronounce the offer in its own language
    bar.hidden = false;
    bar.classList.add("show");
    // Asked once: mark it the moment we SHOW the bar, so ignoring it (navigating
    // away without clicking) doesn't re-nag on the next visit.
    try { localStorage.setItem("portal_lang_asked", "1"); } catch (e) {}
  }
  // tr(): translate a UI string. Falls back to the English source text.
  function tr(s) {
    if (state.lang === "en") return s;
    var p = pack();
    return (p && p.ui && p.ui[s]) || s;
  }
  // Counted nouns. English and most packs have two forms, but Polish has a third
  // for 2–4, 22–24…: "2 pliki" but "5 plików". A pack supplies it as
  // "<key>|few"; Intl.PluralRules decides which form a count takes.
  function trn(s, n) {
    if (state.lang === "en") return s;
    var p = pack(), cat = "";
    try { cat = new Intl.PluralRules(locale()).select(n); } catch (e) {}
    return (cat && p && p.ui && p.ui[s + "|" + cat]) || tr(s);
  }
  function plural(n, one, many) { return n === 1 ? tr(one) : trn(many, n); }
  // ---- pricing region (MSRP shown in US $, CA $ or EU €) --------------------
  // Nobody should have to pick: the region comes from the computer's own time
  // zone (America/Toronto → Canada, any Europe/* zone → Europe, else US), with
  // the browser's language region (en-CA, fr-CA, de-AT…) as a tie-breaker when
  // the zone says nothing. It all runs in the browser — no location prompt, no
  // IP-lookup service, and a VPN or office network routed abroad doesn't fool
  // it. The small US · CA · EU switch is only for the odd case (a US rep quoting
  // a Canadian store); a manual pick is remembered and beats detection.
  var REGIONS = {
    US: { cur: "USD", sym: "$", name: "United States" },
    CA: { cur: "CAD", sym: "$", name: "Canada" },
    EU: { cur: "EUR", sym: "€", name: "Europe" },
  };
  var REGION_ORDER = ["US", "CA", "EU"];
  var CA_TZ = /^(Canada\/|America\/(Toronto|Montreal|Vancouver|Edmonton|Winnipeg|Regina|Swift_Current|Halifax|Glace_Bay|Moncton|Goose_Bay|St_Johns|Whitehorse|Dawson|Dawson_Creek|Fort_Nelson|Creston|Yellowknife|Inuvik|Iqaluit|Pangnirtung|Rankin_Inlet|Resolute|Cambridge_Bay|Atikokan|Coral_Harbour|Rainy_River|Thunder_Bay|Nipigon|Blanc-Sablon)$)/;
  var EU_TZ = /^(Europe\/|Atlantic\/(Canary|Madeira|Azores|Faroe|Faeroe|Reykjavik)$|Arctic\/Longyearbyen$|Asia\/(Nicosia|Famagusta)$)/;
  var EU_LANG = /-(AT|BE|BG|CH|CY|CZ|DE|DK|EE|ES|FI|FR|GB|GR|HR|HU|IE|IS|IT|LI|LT|LU|LV|MT|NL|NO|PL|PT|RO|SE|SI|SK)$/i;
  function isRegion(r) { return own(REGIONS, r); }
  function detectRegion() {
    var tz = "";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
    if (CA_TZ.test(tz)) return "CA";
    if (EU_TZ.test(tz)) return "EU";
    // An American zone outside Canada is decisive (US). Otherwise (UTC, Asia,
    // unknown) let the browser's language region speak.
    if (!/^America\//.test(tz)) {
      var langs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ""];
      for (var i = 0; i < langs.length; i++) {
        if (/-CA$/i.test(langs[i])) return "CA";
        if (EU_LANG.test(langs[i])) return "EU";
      }
    }
    return "US";
  }
  // → { region, auto }. A ?region= link (us|ca|eu) wins and sticks, like ?lang=.
  function readRegion() {
    try {
      var q = ((location.search.match(/[?&]region=([a-z]{2})\b/i) || [])[1] || "").toUpperCase();
      if (isRegion(q)) { try { localStorage.setItem("portal_region", q); } catch (e2) {} return { region: q, auto: false }; }
      var s = localStorage.getItem("portal_region");
      if (isRegion(s)) return { region: s, auto: false };
    } catch (e) {}
    return { region: detectRegion(), auto: true };
  }
  function fmtMoney(n, r) {
    var R = REGIONS[r];
    // Formatted for the portal's language: $49.95 / 49,95 € / 69,95 $. The
    // currency is already named in the label (MSRP (CAD)), so the narrow "$".
    try {
      return new Intl.NumberFormat(locale(), { style: "currency", currency: R.cur, currencyDisplay: "narrowSymbol" }).format(n);
    } catch (e) { return R.sym + Number(n).toFixed(2); }
  }
  // The product's MSRP in the current region, or null when that region's price
  // list doesn't carry it. Products with no regional table fall back to the
  // hand-entered USD figure — in the US only.
  function msrpFor(info, r) {
    r = r || state.region;
    if (info.msrpRegion) return info.msrpRegion[r] != null ? fmtMoney(info.msrpRegion[r], r) : null;
    return r === "US" ? (info.msrp || null) : null;
  }
  function regionSwitchHTML() {
    return '<div class="regionseg" role="group" aria-label="' + escapeHTML(tr("Pricing region")) + '">' +
      REGION_ORDER.map(function (r) {
        var on = r === state.region;
        return '<button type="button" class="regionseg-b' + (on ? " on" : "") + '" data-region="' + r +
          '" aria-pressed="' + on + '" title="' + escapeHTML(tr(REGIONS[r].name)) + '">' + r + "</button>";
      }).join("") +
    "</div>";
  }
  function setRegion(r) {
    if (!isRegion(r)) return;
    try { localStorage.setItem("portal_region", r); } catch (e) {}
    state.region = r; state.regionAuto = false;
    var dv = $("#detail"), y = window.pageYOffset;
    keepDetail = (detailState && dv && dv.style.display !== "none") ? detailState() : null;
    route();
    syncURL();   // drops a ?region= from the link, or a reload would undo this choice
    if (y) window.scrollTo(0, y);
    var b = $('.regionseg-b[data-region="' + r + '"]'); if (b) b.focus({ preventScroll: true });
  }

  // The approved product copy quotes the US MSRP ("now just $49.95"), in every
  // language pack. Show that figure in the visitor's pricing region, like the
  // MSRP above it. Left alone when the region's price list has no price.
  function proseFor(info) {
    var us = info.msrpRegion && info.msrpRegion.US, now = us != null && msrpFor(info);
    return (info.fullDescription || []).map(function (t) {
      return now ? t.split("$" + Number(us).toFixed(2)).join(now) : t;
    });
  }

  // Localized product prose (description / highlights / warranty).
  function infoOf(p) {
    var en = p.info || {};
    if (state.lang === "en") return en;
    var pk = pack();
    var loc = pk && pk.products && pk.products[p.name];
    if (!loc) return en;
    var out = {}; for (var k in en) out[k] = en[k];
    if (loc.description) out.description = loc.description;
    if (loc.highlights && loc.highlights.length) out.highlights = loc.highlights;
    if (loc.warranty) out.warranty = loc.warranty;
    // Long-form "Official Product Description" — the copy stores paste into their
    // own menus. Only swap when the paragraph count matches, so a partial
    // translation can never drop or duplicate a paragraph.
    if (loc.fullDescription && en.fullDescription && loc.fullDescription.length === en.fullDescription.length) {
      out.fullDescription = loc.fullDescription;
    }
    // Technical specifications — [label, value] pairs. Same length guard as the
    // other arrays, plus a shape check: a malformed row would otherwise render
    // "undefined" in a spec table that stores read as authoritative.
    if (loc.specs && en.specs && loc.specs.length === en.specs.length &&
        loc.specs.every(function (r) { return r && r.length === 2; })) {
      out.specs = loc.specs;
    }
    // "What's In the Box" contents — same length guard; the image stays as-is.
    if (loc.box && loc.box.contents && en.box && en.box.contents &&
        loc.box.contents.length === en.box.contents.length) {
      out.box = { contents: loc.box.contents, image: en.box.image };
    }
    return out;
  }
  var langSeq = 0;
  function setLang(l) {
    if (!isLang(l)) return;
    // Fetch the pack BEFORE switching, so we never render a half-translated page.
    // If it fails to load we stay put rather than degrade.
    // The generation counter makes the LAST CLICK win: on a rapid double switch
    // the packs can resolve out of order, and without this the slower one lands
    // (and gets persisted), leaving the user in a language they didn't pick.
    // Picking the current language again also counts: it cancels a pending switch.
    var my = ++langSeq;
    if (l === state.lang) return;
    loadLangPack(l, function (ok) {
      if (my !== langSeq) return;   // superseded by a later click
      if (!ok && l !== "en") { toast(tr("Couldn’t load that language — staying in {lang}").replace("{lang}", LANGS[state.lang])); return; }
      applyLang(l);
      var lb = $("#lang-btn"); if (lb) lb.focus({ preventScroll: true });   // the re-render dropped focus to <body>
    });
  }
  function applyLang(l) {
    // Re-rendering the page throws away transient DOM state, so carry the things a
    // user would be upset to lose across a language switch: half-typed request
    // forms, and how far down the page they were.
    var forms = captureFormState();
    var y = window.pageYOffset;
    state.lang = l;
    try { localStorage.setItem("portal_lang", l); } catch (e) {}
    dismissLangBar();   // they have chosen; don't keep offering
    document.documentElement.lang = l;
    syncLangToggle();
    applyStaticI18n();
    labelLightbox();
    _fileIndex = null; pluralCache = {};   // its haystacks embed translated text — rebuild in the new language
    var dv = $("#detail");
    keepDetail = (detailState && dv && dv.style.display !== "none") ? detailState() : null;
    route();   // re-render whatever view is open, in the new language
    syncURL();  // route() only rewrites the URL on the home view — without this a stale
                // ?lang= survives on product/order pages and wins on the next load
    restoreFormState(forms);
    if (y) window.scrollTo(0, y);
  }
  // Same for the two request forms (Order Marketing Materials, Store Locator):
  // a retailer halfway through typing their address shouldn't lose it by
  // switching language. Fields are matched by position; extra locator stores
  // are re-added first so every typed store has somewhere to land.
  function captureFormState() {
    var pg = ["#materials-page", "#locator-page"].map(function (id) { return $(id); })
      .filter(function (el) { return el && el.style.display !== "none"; })[0];
    if (!pg) return null;
    var vals = $$("input, textarea", pg).map(function (i) { return i.value; });
    if (!vals.some(function (v) { return v && v !== "0"; })) return null;
    return { id: "#" + pg.id, vals: vals, stores: $$(".loc-store", pg).length };
  }
  function restoreFormState(s) {
    if (!s) return;
    var pg = $(s.id); if (!pg || pg.style.display === "none") return;
    var add = $("#loc-add", pg);
    for (var i = $$(".loc-store", pg).length; add && i < s.stores; i++) add.click();
    $$("input, textarea", pg).forEach(function (inp, i) {
      if (s.vals[i] == null || s.vals[i] === inp.value) return;
      inp.value = s.vals[i];
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  // ---- language selector (globe + current language + menu) -------------------
  // Languages are listed by their own endonym (Deutsch, not German) — that's what
  // a speaker scans for. English stays first as the default.
  var LANG_ORDER = ["en", "es", "de", "it", "fr", "pt", "sv", "pl", "da"];
  function renderLangMenu() {
    var menu = $("#lang-menu"); if (!menu) return;
    menu.innerHTML = LANG_ORDER.map(function (l) {
      var on = l === state.lang;
      return '<button type="button" role="menuitemradio" aria-checked="' + (on ? "true" : "false") +
        '" class="langmenu-item' + (on ? " on" : "") + '" data-lang="' + l + '">' +
        '<span class="langmenu-code">' + l.toUpperCase() + "</span>" +
        '<span class="langmenu-name">' + LANGS[l] + "</span>" +
        (on ? '<span class="langmenu-tick">' + icon("check") + "</span>" : "") +
      "</button>";
    }).join("");
    var items = $$(".langmenu-item", menu);
    items.forEach(function (b, i) {
      b.addEventListener("click", function () { closeLangMenu(); setLang(b.getAttribute("data-lang")); });
      // Arrow-key roving for the menu (role=menu) — Up/Down move, Home/End jump,
      // Escape closes back to the button.
      b.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          var d = e.key === "ArrowDown" ? 1 : -1;
          (items[(i + d + items.length) % items.length] || b).focus();
        } else if (e.key === "Home") { e.preventDefault(); items[0].focus(); }
        else if (e.key === "End") { e.preventDefault(); items[items.length - 1].focus(); }
        else if (e.key === "Escape") { closeLangMenu(); var lb = $("#lang-btn"); if (lb) lb.focus(); }
      });
    });
  }
  function openLangMenu() {
    var w = $("#lang-select"); if (!w) return;
    w.classList.add("open");
    $("#lang-btn").setAttribute("aria-expanded", "true");
    var first = $(".langmenu-item.on", w) || $(".langmenu-item", w);
    if (first) first.focus();
  }
  function closeLangMenu() {
    var w = $("#lang-select"); if (!w) return;
    w.classList.remove("open");
    var b = $("#lang-btn"); if (b) b.setAttribute("aria-expanded", "false");
  }
  function langMenuOpen() { var w = $("#lang-select"); return !!(w && w.classList.contains("open")); }
  function syncLangToggle() {
    var lbl = $("#lang-btn-code"); if (lbl) lbl.textContent = state.lang.toUpperCase();
    var b = $("#lang-btn");
    if (b) b.setAttribute("aria-label", state.lang.toUpperCase() + " — " + tr("Language") + ": " + LANGS[state.lang]);
    renderLangMenu();
  }
  // Static copy that lives in index.html (nav, hero, section headings, support
  // band, footer) isn't re-rendered by JS, so translate it in place. The original
  // English is cached on first pass and used as the lookup key both ways.
  function applyStaticI18n() {
    $$("[data-i18n]").forEach(function (el) {
      // Collapse whitespace: multi-line copy in the markup would otherwise carry
      // newlines/indentation into the lookup key and never match the catalog.
      if (el.__en === undefined) el.__en = el.textContent.replace(/\s+/g, " ").trim();
      el.textContent = tr(el.__en);
    });
    $$("[data-i18n-title]").forEach(function (el) {
      if (el.__title === undefined) el.__title = el.getAttribute("title") || "";
      el.setAttribute("title", tr(el.__title));
    });
    $$("[data-i18n-ph]").forEach(function (el) {
      if (el.__ph === undefined) el.__ph = el.getAttribute("placeholder") || "";
      el.setAttribute("placeholder", tr(el.__ph));
    });
    $$("[data-i18n-aria]").forEach(function (el) {
      if (el.__aria === undefined) el.__aria = el.getAttribute("aria-label") || "";
      el.setAttribute("aria-label", tr(el.__aria));
    });
  }

  // ---- tiny helpers --------------------------------------------------------
  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };
  // "New" badges are now fully manual — set `newBadge: true` (or a colour) on any
  // product in assets.js. (No longer auto-shown by upload date.)
  // The portal language's locale (not the browser's), so a Spanish page shows a
  // Spanish date. pt is Brazilian Portuguese.
  function locale() { return { en: "en-US", es: "es", de: "de", it: "it", fr: "fr", pt: "pt-BR", sv: "sv-SE", pl: "pl-PL", da: "da-DK" }[state.lang] || "en-US"; }
  // The lightbox's static buttons: set at init AND after every language load
  // (init runs before a lazily loaded pack arrives, so they stayed English).
  function labelLightbox() {
    var c = document.getElementById("lb-copy"), d = document.getElementById("lb-dl");
    if (c) c.innerHTML = icon("link") + " " + tr("Copy link");
    if (d) d.innerHTML = icon("download") + " " + tr("Download");
  }
  function fmtDate(iso) {
    // Parse as local midnight so an ISO date doesn't shift a day in US timezones.
    return new Date(iso + "T00:00:00").toLocaleDateString(locale(), { month: "short", day: "numeric", year: "numeric" });
  }
  function icon(name) {
    var paths = {
      search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
      download: '<path d="M12 3v12"/><path d="m7 12 5 5 5-5"/><path d="M5 21h14"/>',
      eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
      mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
      youtube: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/>',
      share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
      arrowLeft: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
      arrowUp: '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
      chevronDown: '<path d="m6 9 6 6 6-6"/>',
      arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
      file: '<path d="M14 3v5h5"/><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/>',
      photo: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
      video: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m22 8-6 4 6 4Z"/>',
      vector: '<path d="M3 5h4v4H3zM17 15h4v4h-4zM5 9v6M19 9V5h-4M7 17h6"/>',
      stack: '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
      link: '<path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 0 1 0 10h-2"/><path d="M8 12h8"/>',
      grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
      list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
      info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
      shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
      tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8Z"/><circle cx="7" cy="7" r="1.4"/>',
      copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
      play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
      x: '<path d="M18 6 6 18M6 6l12 12"/>',
      mapPin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
      check: '<path d="M20 6 9 17l-5-5"/>',
      award: '<circle cx="12" cy="8" r="6"/><path d="M8.2 13.4 7 22l5-3 5 3-1.2-8.6"/>',
      refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
      external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
      graduation: '<path d="m22 10-10-5L2 10l10 5 10-5Z"/><path d="M6 12v5c0 1 2.7 2.5 6 2.5s6-1.5 6-2.5v-5"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
      printer: '<path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || "") + "</svg>";
  }
  var typeIcon = { image: "photo", video: "video", vector: "vector", pdf: "file" };
  // Category icon for a folder tab, chosen from the folder name (handles canonical
  // names and colorway/type names like "Black / Renders").
  function folderIcon(f) {
    var s = String(f).toLowerCase();
    if (/video|reel|tv screen|user generated/.test(s)) return "video";
    if (/logo|brand/.test(s)) return "vector";
    if (/packag|carton|box/.test(s)) return "stack";
    if (/banner/.test(s)) return "photo";
    if (/lifestyle/.test(s)) return "eye";
    if (/marketing|in.?store|point of sale|\bpos\b|\bpop\b|display|retail/.test(s)) return "tag";
    if (/doc|sheet|spec|manual|misc|catalog|guide/.test(s)) return "file";
    return "photo";   // product photos / renders / e-comm / default
  }

  // Simplified brand glyphs for the social hub (filled marks).
  function socialIcon(net) {
    var paths = {
      instagram: '<rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="17.4" cy="6.6" r="1.3" fill="currentColor"/>',
      x: '<path d="M17.5 3h3l-6.6 7.6L21.8 21h-5.9l-4.1-5.4L6.9 21H3.9l7.1-8.1L2.6 3h6.1l3.6 4.9L17.5 3Zm-1 16.2h1.7L7.6 4.7H5.8l10.7 14.5Z" fill="currentColor"/>',
      facebook: '<path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.8 3.7-3.8 1.1 0 2.2.2 2.2.2v2.4h-1.2c-1.2 0-1.6.8-1.6 1.5V12h2.7l-.4 2.9h-2.3v7A10 10 0 0 0 22 12Z" fill="currentColor"/>',
      youtube: '<path d="M21.6 7.2c-.2-.9-.9-1.6-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4c-.9.2-1.6.9-1.8 1.8C2 8.8 2 12 2 12s0 3.2.4 4.8c.2.9.9 1.6 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4c.9-.2 1.6-.9 1.8-1.8.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8ZM10 15V9l5.2 3L10 15Z" fill="currentColor"/>',
    };
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (paths[net.toLowerCase()] || "") + "</svg>";
  }
  function hexToRgb(hex) {
    var m = hex.replace("#", "");
    if (m.length === 3) m = m.replace(/(.)/g, "$1$1");
    var n = parseInt(m, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // ---- derived per-product stats -------------------------------------------
  // Folder name for a product's own in-store materials (declared up here so the
  // stats pass can de-dupe it before counting — see below).
  var INSTORE_FOLDER = "In Store Marketing Materials";
  var UGC_FOLDER = "User Generated Content";
  // Curated display name + print size for each in-store material, keyed by its
  // synced filename. Declared before the stats loop because instoreOwn() (called
  // there) uses it to rescue labeled pieces from the hash-name filter.
  var INSTORE_LABELS = {
    "DashII_Postcard":                { name: "Dash II Postcard",              dim: '6" L × 4" W', sku: "GMK-002-APZZ" },
    "dash-Tent":                      { name: "G Pen Dash+ Table Tent",        dim: '6" L × 6" W', sku: "GMK-006-AMZZ" },
    "510-Tent":                       { name: "510 Original Table Tent",       dim: '6" L × 6" W', sku: "GMK-005-APZZ" },
    "GPEN-Retro-window-cling-mockup": { name: "Retro Collection Window Cling", dim: '8" L × 8" W', sku: "GMK-007-APZZ" },
    "Melt-Tent":                      { name: "G Pen Melt Table Tent",         dim: '6" L × 6" W', sku: "GMK-004-APZZ" },
    // Micro II launch set. Print dimensions are not published for these four yet,
    // so `dim` is omitted rather than guessed from the sibling pieces — the row
    // falls back to the SKU alone, and a wrong size on an order form is a
    // fulfillment problem, not a cosmetic one.
    "Micro-II-Table-Tent-Mockup":      { name: "Micro II Table Tent",           sku: "GMK-008-APZZ" },
    "Micro-II-Poster-Mockup":          { name: "Micro II Poster",               sku: "GMK-010-APZZ" },
    "Micro-II-Postcard-Mockup":        { name: "Micro II Postcard",             sku: "GMK-011-APZZ" },
    "Micro-II-Window-Cling-Mockup":    { name: "Micro II Window Cling",         sku: "GMK-012-APZZ" },
    // Grinder set: only the Table Tent has been produced. The other three mock-ups
    // sit in the synced folder but aren't printed yet, so `hidden` keeps them off
    // the page and out of the cart. Drop `hidden` and add sku/dim once they exist.
    "Grinder-Table-Tent_Mock-Up":     { name: "G Pen Grinder Table Tent",      dim: '4.25" L × 6" W', sku: "GMK-013-APZZ" },
    "Grinder-Poster_Mock-Up":         { name: "G Pen Grinder Poster",          hidden: true },
    "Grinder-Postcard_Mock-Up":       { name: "G Pen Grinder Postcard",        hidden: true },
    "Grinder-Window-Cling_Mock-Up":   { name: "G Pen Grinder Window Cling",    hidden: true },
    "hydout-Tent":                    { name: "G Pen Hydout Table Tent",       dim: '6" L × 4" W', sku: "GMK-006-APZZ" },
    // Dropbox stored this one under a bare content-hash filename; the label both
    // names it and rescues it from the hash-name filter in instoreOwn().
    "4afa24fe8551c06556ca9247a80e68dee51dbdc452bc7057ed0b7fdc49c400a9":
                                      { name: "Dash II Table Tent",            dim: '4" L × 6" W', sku: "GMK-003-APZZ" },
  };
  // Creator (UGC) videos sync in mixed with the brand's own Social Videos. They
  // get their own "User Generated Content" folder card, spelled out, in the
  // Videos group. It has no Dropbox folder of its own: Download folder pulls its
  // files one by one, and Copy folder link shares the folder they came from.
  function splitUGC(p) {
    if (!p.folders) return;
    // Dropbox's own UGC folder ("UGC Videos", "UGC"…) IS the card, Dropbox link
    // and all — spelled out as "User Generated Content".
    Object.keys(p.folders).forEach(function (f) {
      var vc = variantColor(f);
      if (vc && /^ugc\b/i.test(variantBase(f))) {
        var to = vc + " / " + UGC_FOLDER;
        p.folders[to] = (p.folders[to] || []).concat(p.folders[f]);
        if (p.folderLinks && p.folderLinks[f] && !p.folderLinks[to]) p.folderLinks[to] = p.folderLinks[f];
        delete p.folders[f]; if (p.folderLinks) delete p.folderLinks[f];
        return;
      }
      if (f === UGC_FOLDER || !/^ugc\b/i.test(f)) return;
      p.folders[UGC_FOLDER] = (p.folders[UGC_FOLDER] || []).concat(p.folders[f]);
      if (p.folderLinks && p.folderLinks[f] && !p.folderLinks[UGC_FOLDER]) p.folderLinks[UGC_FOLDER] = p.folderLinks[f];
      delete p.folders[f];
      if (p.folderLinks) delete p.folderLinks[f];
    });
    // Stray creator videos still filed elsewhere (older products keep them in
    // their video folders) move in too; one already in the UGC folder is dropped
    // from the other folder rather than shown twice.
    var have = {}, moved = [], from = {};
    (p.folders[UGC_FOLDER] || []).forEach(function (x) { have[x.name] = 1; });
    Object.keys(p.folders).forEach(function (f) {
      if (f === UGC_FOLDER || variantColor(f)) return;
      var keep = [];
      (p.folders[f] || []).forEach(function (x) {
        if (x.type === "video" && /(^|[^a-z])ugc([^a-z]|$)/i.test(x.name || "")) {
          if (!have[x.name]) { moved.push(x); have[x.name] = 1; from[f] = (from[f] || 0) + 1; }
        } else keep.push(x);
      });
      p.folders[f] = keep;
    });
    if (moved.length) p.folders[UGC_FOLDER] = (p.folders[UGC_FOLDER] || []).concat(moved);
    // No Dropbox folder of its own: Copy folder link shares where the files came from.
    if (moved.length && !(p.folderLinks && p.folderLinks[UGC_FOLDER]))
      p.ugcFrom = Object.keys(from).sort(function (a, b) { return from[b] - from[a]; })[0];
  }
  PRODUCTS.forEach(function (p) {
    // The sync canonicalizes renamed in-store folders ("POS", "In Store
    // Materials", "In-Store Marketing"…) to "In-Store Marketing". Fold that into
    // the key the app reads, or a renamed folder drops out of the order page.
    if (p.folders && p.folders["In-Store Marketing"] && !p.folders[INSTORE_FOLDER]) {
      p.folders[INSTORE_FOLDER] = p.folders["In-Store Marketing"];
      delete p.folders["In-Store Marketing"];
      if (p.folderLinks && p.folderLinks["In-Store Marketing"]) p.folderLinks[INSTORE_FOLDER] = p.folderLinks["In-Store Marketing"];
    }
    // De-dupe the in-store folder up front (drops PNG-vs-white-bg doubles and
    // hash-named files) so p.total matches the count the product page shows.
    if (p.folders && (p.folders[INSTORE_FOLDER] || []).length) p.folders[INSTORE_FOLDER] = instoreOwn(p);
    splitUGC(p);
    var total = 0, fmts = {};
    Object.keys(p.folders).forEach(function (f) {
      p.folders[f].forEach(function (file) { total++; if (file.format) fmts[file.format] = 1; });
    });
    p.total = total;
    p.formats = Object.keys(fmts);
  });

  // ---- state ---------------------------------------------------------------
  var state = {
    lang: readLang(),  // en | es — portal-wide language (localStorage + ?lang=)
    view: "gpen",      // single-brand portal (G Pen)
    type: "all",       // all | E-Comm Render Photos | Lifestyle Photos | Logos | Video | Misc
    query: "",
    fileFacet: "",     // transient: active file-results facet (Photos, Videos, …)
    sort: "featured",  // featured (curated order) | az
    layout: "grid",    // grid | list (applies to the All-products grid)
    region: "US",      // US | CA | EU — MSRP pricing region (set just below)
    regionAuto: true,  // true = detected from the computer's location, not picked
  };
  (function () { var rr = readRegion(); state.region = rr.region; state.regionAuto = rr.auto; })();

  function pid(p) { return p.brand + "::" + p.name; }
  function fileKey(folder, file) { return folder + "::" + file.name + "." + (file.format || ""); }

  // Curated display names + print dimensions for in-store marketing materials,
  // keyed by synced filename. Overrides the raw filename wherever the piece shows.
  function instoreLabel(file) { return INSTORE_LABELS[file && file.name] || null; }
  function fileLabel(file) {
    var lbl = INSTORE_LABELS[file.name];
    if (lbl) return lbl.name;   // curated in-store material name (no extension)
    var f = file.format || "";
    // Display names for files Dropbox has under a meaningless name ("image (239)").
    // Keeps the extension, so downloads still save as .png / .pdf.
    var nice = own(window.PORTAL_FILE_NAMES || {}, file.name) ? window.PORTAL_FILE_NAMES[file.name] : null;
    if (nice) return f ? nice + "." + f.toLowerCase() : nice;
    if (!f || f === "YouTube" || f === "Link") return file.name;  // links keep their title, no fake extension
    return file.name + "." + f.toLowerCase();
  }
  function isExtVideo(file) { return file.type === "video" && /youtube\.com|youtu\.be|vimeo\.com/.test(file.url || ""); }
  function escapeHTML(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  // Own-key lookup for anything a URL can name (?b=, ?t=, #style/…). A plain
  // truthy lookup lets "constructor" or "toString" through via Object.prototype
  // and renders "function Object() { [native code] }" or crashes the page.
  // Toggle buttons expose their state to screen readers, not just via class "on".
  function setPressed(b, on) { b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); }
  function own(o, k) { return !!o && k != null && Object.prototype.hasOwnProperty.call(o, k); }

  // ---- shareable deep links ------------------------------------------------
  function slugify(s) {
    return String(s).toLowerCase().replace(/ü/g, "u").replace(/\+/g, " plus ")
      .replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  }
  // "?f=<folder>" after the product slug is only written by in-page jumps to a
  // folder (search results). Loading a page ignores it: folders always open
  // collapsed, and older links that carry one still land on the product.
  function productHash(p, folder) { return "#" + p.brand + "/" + slugify(p.name) + (folder ? "?f=" + encodeURIComponent(folder) : ""); }
  // Every listed product has its own address, /gpen/<name>/, with a real page behind
  // it (scripts/build-static.mjs). The other views stay on the home page: /#materials.
  // Inside the app a view is always named by its hash form ("#gpen/dash-ii"); these
  // translate to and from what the address bar shows.
  function viewHash() {
    var m = location.pathname.match(/^\/gpen\/([^\/]+)(?:\/(?:index\.html)?)?$/i), h = location.hash;
    if (!m || (h.length > 1 && !/^#f=/.test(h))) return h;   // a "#" view named on a product page wins
    return "#gpen/" + m[1] + (h.length > 1 ? "?" + h.slice(1) : "");
  }
  function addressOf(h) {
    var p = productFromHash(h), f = p && !isUnlisted(p) && (h.match(/\?(f=[^&]*)/) || [])[1];
    if (!p || isUnlisted(p)) return "/" + location.search + (h.length > 1 ? h : "");
    return productPath(p) + location.search + (f ? "#" + f : "");
  }
  function setAddress(h, replace) {
    var a = addressOf(h);
    try { history[replace ? "replaceState" : "pushState"](replace ? history.state : null, "", a); } catch (e) { location.href = a; }
  }
  // Follow an in-page link: change the address, then let the router draw it.
  function go(h) {
    if (h.charAt(0) !== "#") h = "#" + h;
    if (viewHash() === h) return;
    setAddress(h);
    setTimeout(onAddress, 0);
  }
  function onAddress() { if (viewHash() !== routedHash) { route(true); syncURL(); } }
  function productPath(p) { return "/" + p.brand + "/" + slugify(p.name) + "/"; }
  function productHref(p) { return isUnlisted(p) ? productHash(p) : productPath(p); }
  // Renamed products: links shared under the old names still open the right page.
  var SLUG_ALIAS = {
    "510-original-retro": "510-original-retro-collection",
    "hydout-retro": "hydout-retro-collection",
    "dash-ii-retro-neon-green": "dash-ii-retro-collection",
    "dash-ii-retro-purple": "dash-ii-retro-collection",
  };
  // The hash as the router reads it. Links come back from emails and ad tools with
  // a trailing slash, capitals or "?utm_…" added, and should still open the page.
  function routeHash(h) { return (h == null ? viewHash() : h).replace(/^#/, "").replace(/\?.*$/, "").replace(/\/+$/, "").toLowerCase(); }
  function productFromHash(hash) {
    var h = routeHash(hash);
    if (!h) return null;
    var parts = h.split("/"), brand = parts[0], slug = parts.slice(1).join("/");
    if (own(SLUG_ALIAS, slug)) slug = SLUG_ALIAS[slug];
    return PRODUCTS.filter(function (p) { return p.brand === brand && slugify(p.name) === slug; })[0] || null;
  }
  // The hash of the view on screen. hashchange and popstate render only when the
  // address differs from it, so our own navigation never renders twice, and Back
  // works even when two history entries also differ by query (a search, a sort, a
  // language switch): the browser then fires popstate but no hashchange.
  var routedHash = null;
  function markRouted() { routedHash = viewHash(); }
  // Where the reader was on the home list, so Back (browser or "Back to library")
  // returns to that spot instead of the top.
  var homeScroll = null, addScroll = 0;   // addScroll: same, for the older-products list
  function rememberHome() { var h = $("#home"); if (h && h.style.display !== "none") homeScroll = window.pageYOffset; }
  function restoreHome() {
    if (homeScroll == null) return;
    var y = homeScroll;
    requestAnimationFrame(function () { window.scrollTo({ top: y, behavior: "instant" }); });
  }
  // After a view change, move focus to its heading so keyboard and screen-reader
  // users start at the new content (not on <body>). Never on first load.
  var booted = false;
  function focusView(el) {
    if (!booted || !el) return;
    var h = $("h1", el) || el;
    if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
    try { h.focus({ preventScroll: true }); } catch (e) {}
  }
  function navTo(p) {
    rememberHome();
    if ($("#additional").style.display === "block") addScroll = window.pageYOffset;
    openDetail(p);
    focusView($("#detail"));
    var h = productHash(p);
    if (viewHash() !== h) setAddress(h);
    markRouted();
  }
  // restore: true when the reader is going BACK to the list (not "start over").
  function navHome(restore) {
    renderHome();
    if (restore === true) restoreHome();
    focusHome();
    // pushState, not location.hash = "", which leaves a bare "#" in the address bar.
    if (viewHash()) setAddress("");
    markRouted();
  }
  function focusHome() { focusView($("#site-h1") && $("#site-h1").parentNode === document.body ? document.body : $("#home")); }
  // Going back to the list: show the search or filter its address names, not the
  // one last used. Sort, layout and language stay as the visitor left them.
  function filtersFromURL() {
    function param(k) {
      var m = location.search.match(new RegExp("[?&]" + k + "=([^&]*)"));
      try { return m ? decodeURIComponent(m[1]) : ""; } catch (e) { return ""; }
    }
    var t = param("t"), ff = param("ff");
    state.query = param("q");
    state.type = t && PRODUCTS.some(function (p) { return own(p.folders, t); }) ? t : "all";
    state.fileFacet = state.query && FACET_ORDER.indexOf(ff) >= 0 ? ff : "";
    syncControls();
  }
  // fromHistory: a hashchange (browser Back/Forward) — the only time the home
  // list's remembered scroll position should be put back.
  function route(fromHistory) {
    // An older "#gpen/…" link, or a renamed product: show its current address.
    var p = productFromHash();
    if (p) setAddress(productHash(p) + (viewHash().match(/\?f=[^&]*/) || [""])[0], true);
    else if (location.pathname !== "/" && viewHash().length > 1) setAddress(viewHash(), true);
    routeView(fromHistory); markRouted();
  }
  function routeView(fromHistory) {
    var parts = routeHash().split("/");
    var mp = $("#materials-page"); if (mp && parts[0] !== "materials") mp.style.display = "none";
    var lp = $("#locator-page"); if (lp && parts[0] !== "locator") lp.style.display = "none";
    if (parts[0] !== "catalog") { catPushed = false; closeCatalog(); }
    // Transient overlays are not routes, so a hash change (or browser Back) used
    // to leave a full-screen lightbox/video stranded over a different page.
    cancelDropboxPulls();
    modalPushed = false;   // the page moved on; its overlay's history entry is just a past page now
    closeVideoModal(true);
    if (lbOpen()) closeLightbox(true);
    document.body.classList.remove("has-selection");   // openDetail re-adds it if files stay ticked
    // Shared catalog deep link: render home behind it, then open the viewer.
    if (parts[0] === "catalog" && parts[1]) { renderHome(); openCatalog(parts[1]); return; }
    if (parts[0] === "style" && own(BRANDS, parts[1])) { openStyleGuide(parts[1]); return; }
    if (parts[0] === "additional" && own(BRANDS, parts[1])) {
      openAdditional(parts[1]);
      if (fromHistory === true && addScroll) window.scrollTo({ top: addScroll, behavior: "instant" });
      focusView($("#additional")); return;
    }
    if (parts[0] === "materials") {
      openMaterials();
      // Arriving from an "Order" tile already put focus on that piece's row.
      if (!$("#materials-page").contains(document.activeElement)) focusView($("#materials-page"));
      return;
    }
    if (parts[0] === "locator") { openLocator(); focusView($("#locator-page")); return; }
    // Old in-portal course links (#train/<brand>/<product>) predate G Pen Training
    // and are still out there on certificates and in emails. Forward them to that
    // product's course on the training site, or to its home if there is no match.
    if (parts[0] === "train") {
      var ts = parts.slice(2).join("/"); if (own(SLUG_ALIAS, ts)) ts = SLUG_ALIAS[ts];
      var tp = PRODUCTS.filter(function (x) { return x.brand === parts[1] && slugify(x.name) === ts; })[0];
      location.replace(trainingCourseUrl(tp) || trainingSiteUrl(""));
      return;
    }
    var p = productFromHash();
    if (p) { openDetail(p); focusView($("#detail")); return; }
    // A link to a page that doesn't exist (a renamed product, a typo) lands on the
    // product list with a word of explanation, not silently under a bogus URL.
    if (viewHash().length > 1 && parts[0] !== "") {
      setAddress("", true);
      if (booted) toast(tr("Page not found — showing all products"));
      else setTimeout(function () { toast(tr("Page not found — showing all products")); }, 400);
    }
    if (fromHistory === true) filtersFromURL();
    renderHome();
    if (fromHistory === true) {
      restoreHome();
      if (catReturn) focusCatalogCard(); else focusHome();
    }
  }

  // ---- clipboard -----------------------------------------------------------
  function copyText(text, okMsg) {
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
        // Inside an open dialog the rest of the page can't be selected.
        (openModalEl() || document.body).appendChild(ta); ta.select(); document.execCommand("copy");
        ta.remove(); toast(okMsg);
      } catch (e) { toast(tr("Copy failed")); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
    } else { fallback(); }
  }

  // ---- shareable filtered views + active filters ---------------------------
  var TYPE_LABELS = {
    "E-Comm Render Photos": "Product photos", "Lifestyle Photos": "Lifestyle Photos",
    "Logos": "Logos", "Social Videos": "Social Videos", "TV Screen Videos": "TV Screen Videos",
    "Misc": "Documents", "1-Sheet": "One Sheet",
    // The synced Dropbox folder is named without a hyphen. Mapping it onto the
    // section heading's spelling fixes the tab in English AND reuses that
    // heading's existing translations — raw, it matched no pack key and stayed
    // English in all five languages.
    "In Store Marketing Materials": "In-Store Marketing Materials",
  };
  // Colorway variants synced as "<color> / <folder>" (Hydout: "Khalifa Kush /
  // Product Photos"). PORTAL_FOLDER_VARIANTS names them per product; every
  // folder rule below reads the folder's own name with the color stripped.
  // (Function declarations, built on first use: splitUGC runs at load, above here.)
  var variantColorsCache;
  function variantColors() {
    if (variantColorsCache) return variantColorsCache;
    variantColorsCache = [];
    Object.keys(window.PORTAL_FOLDER_VARIANTS || {}).forEach(function (k) {
      (window.PORTAL_FOLDER_VARIANTS[k] || []).forEach(function (c) { if (variantColorsCache.indexOf(c) === -1) variantColorsCache.push(c); });
    });
    return variantColorsCache;
  }
  function variantColor(f) {
    var vc = variantColors(); f = String(f);
    for (var i = 0; i < vc.length; i++) if (f.indexOf(vc[i] + " / ") === 0) return vc[i];
    return null;
  }
  function variantBase(f) { var c = variantColor(f); return c ? String(f).slice(c.length + 3) : f; }
  function typeLabel1(t) { return tr(own(TYPE_LABELS, t) ? TYPE_LABELS[t] : t); }
  function typeLabel(t) {
    if (!t) return tr("Assets");
    var c = variantColor(t);
    if (c) return tr(c) + " · " + typeLabel1(variantBase(t));
    // Older products' folders ("Black / Lifestyle Photos"): translate each part.
    if (String(t).indexOf(" / ") > 0) return String(t).split(" / ").map(typeLabel1).join(" / ");
    return typeLabel1(t);
  }
  // A plain left click on a real link: handled in the page. Anything else (Cmd or
  // Ctrl click, middle click, Shift) is left to the browser: new tab, new window.
  function plainClick(e) { return !e.defaultPrevented && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey; }
  // Canonical Digital Assets tab order (matches the Dropbox-sync FOLDER_ORDER).
  var FOLDER_TAB_ORDER = ["Product Photos", "E-Comm Render Photos", "Lifestyle Photos", "Accessories", "Web Banners", "Logos", "Social Videos", "TV Screen Videos", "User Generated Content", "Packaging", "Documents", "Misc"];
  function folderRank(f) { var i = FOLDER_TAB_ORDER.indexOf(variantBase(f)); return i < 0 ? 99 : i; }
  // The Documents folder (manual + regional one-sheets) is its own "Sales assets"
  // section on the product page, not one of the photo/video folder cards.
  function isSalesFolder(f) { f = variantBase(f); return f === "Documents" || f === "Misc"; }
  // One-sheets come as one PDF per region: "… - CAD", "… - EU", "… - UK", and the
  // US edition with no suffix. Sales Assets shows them as ONE card with a region
  // picker instead of four near-identical filenames.
  var ONE_SHEET_REGIONS = ["USD", "CAD", "EU", "UK"];
  var REGION_SUFFIX = /[\s_-]+(CAD|EU|UK|USD|US)$/i;
  function oneSheetRegion(name) {
    var m = REGION_SUFFIX.exec(name || "");
    return !m ? "USD" : m[1].toUpperCase() === "US" ? "USD" : m[1].toUpperCase();
  }
  // → { files: { USD: file, CAD: file, … }, rest: [other files] }, or null.
  function groupOneSheets(files) {
    var os = (files || []).filter(function (x) { return /one.?sheet/i.test(x.name || ""); });
    if (!os.length) return null;
    // The regional files share a stem ("G Pen - One Sheet - Dash II") and the US
    // file IS that stem. A folder can hold a stray extra US sheet (Hydout Retro Collection
    // also carries the plain Hydout one): prefer the one matching the stem, and
    // leave the other as an ordinary file.
    var stems = os.filter(function (x) { return oneSheetRegion(x.name) !== "USD"; })
      .map(function (x) { return x.name.replace(REGION_SUFFIX, ""); });
    var g = {};
    os.forEach(function (x) {
      var r = oneSheetRegion(x.name);
      if (!g[r]) g[r] = x;
      else if (r === "USD" && stems.indexOf(x.name) !== -1 && stems.indexOf(g[r].name) === -1) g[r] = x;
    });
    var used = Object.keys(g).map(function (k) { return g[k]; });
    return { files: g, rest: files.filter(function (x) { return used.indexOf(x) === -1; }) };
  }
  // Photo / video folder cards are grouped Photos → Videos → Other, each group in
  // its own fixed order. Legacy products' colorway folders ("Black / Videos",
  // "Cookies / Renders"…) fall into a group by name; anything else is Other.
  var FOLDER_GROUPS = [
    { label: "Photos", order: ["Product Photos", "E-Comm Render Photos", "Lifestyle Photos", "Accessories", "Web Banners", "Packaging"] },
    { label: "Videos", order: ["Social Videos", "TV Screen Videos", UGC_FOLDER] },
    { label: "Other",  order: ["Logos", INSTORE_FOLDER] },
  ];
  function folderGroup(f) {
    f = variantBase(f);
    for (var i = 0; i < FOLDER_GROUPS.length; i++) if (FOLDER_GROUPS[i].order.indexOf(f) !== -1) return i;
    if (/video|reel|tv screen|user generated/i.test(f)) return 1;
    if (/photo|render|lifestyle|banner|packag|carton/i.test(f)) return 0;
    return 2;
  }

  function buildQuery() {
    var parts = [];
    if (state.view !== "gpen") parts.push("b=" + state.view);   // gpen is the default → keep its URL clean
    if (state.type !== "all") parts.push("t=" + encodeURIComponent(state.type));
    if (state.query) parts.push("q=" + encodeURIComponent(state.query));
    if (state.query && state.fileFacet) parts.push("ff=" + encodeURIComponent(state.fileFacet));
    if (state.sort !== "featured") parts.push("s=" + state.sort);
    if (state.layout !== "grid") parts.push("l=" + state.layout);
    // Carry the language so "Share view" / a copied URL opens in the same language
    // (and so ?lang=es isn't stripped out of the address bar on first render).
    if (state.lang !== "en") parts.push("lang=" + state.lang);
    return parts.join("&");
  }
  // Keep the address bar in sync with the current filters (home view only, so
  // a refresh or a copied URL reproduces the view). replaceState avoids extra
  // history entries and never fires hashchange.
  function syncURL() {
    var qs = buildQuery();
    // Preserve the fragment — otherwise a shared #catalog/<slug> deep link loses its
    // hash the moment renderHome() runs behind the viewer, breaking refresh/bookmark.
    try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + (location.hash || "")); } catch (e) {}
  }
  function parseURL() {
    var q = location.search.replace(/^\?/, "");
    if (!q) return;
    var params = {};
    q.split("&").forEach(function (kv) {
      var p = kv.split("=");
      // A malformed %-escape (a bare "%") throws URIError — skip the bad param
      // rather than let it abort init and leave a blank page.
      try { params[p[0]] = decodeURIComponent(p[1] || ""); } catch (e) { params[p[0]] = ""; }
    });
    if (own(BRANDS, params.b)) state.view = params.b;
    // Only a folder name some product actually has (?t=constructor rendered
    // "function Object() { [native code] }" as a filter chip).
    if (params.t && PRODUCTS.some(function (p) { return own(p.folders, params.t); })) state.type = params.t;
    if (params.q) state.query = params.q;
    if (params.q && FACET_ORDER.indexOf(params.ff) >= 0) state.fileFacet = params.ff;
    if (params.s === "az" || params.s === "featured") state.sort = params.s;
    if (params.l === "list" || params.l === "grid") state.layout = params.l;
    syncControls();
  }
  // Reflect state into the toggle / chips / sort / view / search controls.
  function syncControls() {
    $$("#sort-toggle button").forEach(function (b) { setPressed(b, b.getAttribute("data-sort") === state.sort); });
    $$("#view-mode button").forEach(function (b) { setPressed(b, b.getAttribute("data-layout") === state.layout); });
    var s = $("#search"); if (s && s.value !== state.query) s.value = state.query;
    var x = $("#search-clear"); if (x) x.classList.toggle("show", !!(s && s.value));
  }
  function shareView() {
    var qs = buildQuery();
    copyText(location.origin + "/" + (qs ? "?" + qs : ""), tr("View link copied"));
  }
  function clearFilter(k) {
    // Brand is fixed to G Pen for this portal, never a clearable
    // filter — so only type/query are reset here.
    if (k === "all") { state.type = "all"; state.query = ""; }
    else if (k === "type") state.type = "all";
    else if (k === "query") state.query = "";
    syncControls();
    navHome();
  }
  function renderActiveFilters() {
    var box = $("#active-filters"); if (!box) return;
    var chips = [];
    if (state.type !== "all") chips.push({ k: "type", label: typeLabel(state.type) });
    if (state.query) chips.push({ k: "query", label: "“" + state.query + "”" });
    // Nothing filtered → keep the top clean (the bar hides itself when empty).
    if (!chips.length) { box.innerHTML = ""; return; }
    var left = chips.map(function (c) {
      // escapeHTML: c.label can include the raw ?q= URL param — never inject it unescaped.
      return '<button class="fchip" data-clear="' + c.k + '">' + escapeHTML(c.label) + ' <span class="x">' + icon("x") + "</span></button>";
    }).join("") + '<button class="fclear" data-clear="all">' + tr("Clear all") + '</button>';
    box.innerHTML =
      '<div class="fb-left">' + left + "</div>" +
      '<div class="fb-right"><button class="btn ghost sm" id="share-view">' + icon("link") + " " + tr("Share view") + "</button></div>";
    $$("[data-clear]", box).forEach(function (b) {
      b.addEventListener("click", function () { clearFilter(b.getAttribute("data-clear")); });
    });
    $("#share-view").addEventListener("click", shareView);
  }

  // ---- filtering -----------------------------------------------------------
  function visibleProducts() {
    return PRODUCTS.filter(function (p) {
      if (isUnlisted(p)) return false;
      if (state.view !== "both" && p.brand !== state.view) return false;
      if (state.type !== "all" && !own(p.folders, state.type)) return false;
      if (state.query) {
        var q = state.query.toLowerCase();
        var hay = (p.name + " " + p.category + " " + BRANDS[p.brand].name + " " + p.formats.join(" ")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  // ---- search: every product AND every individual file in the portal --------
  // A query matches when ALL whitespace-separated terms are found (AND search),
  // so "dash lifestyle png" narrows sensibly. Each term may also match a small
  // set of synonyms (so "pics" finds photos, "vid" finds videos, etc.).
  var SEARCH_SYNONYMS = {
    pic: ["photo", "png", "jpg"], pics: ["photo", "png", "jpg"], picture: ["photo"],
    photos: ["photo"], image: ["photo", "png", "jpg"], images: ["photo"],
    vid: ["video", "mp4"], vids: ["video", "mp4"], videos: ["video"], movie: ["video", "mp4"],
    // Format aliases are "fmt:" tokens, matched only against a file's format —
    // a bare "ai" matched "det-ai-l", "Ret-ai-l" and "r-ai-nbow", so "vector" returned 700 photos.
    vector: ["fmt:svg", "fmt:ai", "fmt:eps"], vectors: ["fmt:svg", "fmt:ai", "fmt:eps"], logos: ["logo"],
    onesheet: ["one sheet"], onesheets: ["one sheet"], sellsheet: ["one sheet"], spec: ["one sheet", "spec"],
    ugc: ["user generated", "ugc"], creator: ["user generated"], creators: ["user generated"],
    doc: ["document", "pdf"], docs: ["document", "pdf"], catalogue: ["catalog"], catalogs: ["catalog"],
    packshot: ["packaging"], pack: ["packaging"], lifestyle: ["lifestyle", "hero"],
    jpeg: ["fmt:jpg"], transparent: ["fmt:png", "transparent"], gpen: ["g pen"],
    emballage: ["packaging"], emballages: ["packaging"],
    canada: ["cad"], canadian: ["cad"], pop: ["pop", "display"], knives: ["knife"],
  };
  // "grinders", "batteries": when nothing carries the plural, try the singular.
  var pluralCache = {};
  function singularOf(t) {
    if (t.length < 4 || !/[^s]s$/.test(t)) return null;
    if (!own(pluralCache, t)) {
      var one = /ies$/.test(t) ? t.slice(0, -3) + "y" : t.slice(0, -1);
      // A product's name always counts: "hydouts" is also in one photo's file name.
      var named = PRODUCTS.some(function (p) { return (" " + fold(p.name) + " ").indexOf(" " + one + " ") !== -1; });
      pluralCache[t] = !named && fileIndex().some(function (r) { return r.hay.indexOf(t) !== -1; }) ? null : one;
    }
    return pluralCache[t];
  }
  // Expand one query term into itself + any synonyms (deduped).
  function termAliases(t) {
    // Own keys only: a search for "constructor" found Object.prototype's and crashed.
    var one = own(SEARCH_SYNONYMS, t) ? null : singularOf(t);
    var syn = (own(SEARCH_SYNONYMS, t) ? SEARCH_SYNONYMS[t] : [])
      .concat(one ? [one] : [], one && own(SEARCH_SYNONYMS, one) ? SEARCH_SYNONYMS[one] : []);
    var out = [t]; syn.forEach(function (s) { if (out.indexOf(s) === -1) out.push(s); });
    return out;
  }
  // A haystack matches when EVERY term (or one of its aliases) is present.
  function matchTerms(hay, aliasGroups) {
    for (var i = 0; i < aliasGroups.length; i++) {
      var g = aliasGroups[i], hit = false;
      for (var j = 0; j < g.length; j++) { if (hay.indexOf(g[j]) !== -1) { hit = true; break; } }
      if (!hit) return false;
    }
    return true;
  }
  // Lower-case and strip accents, so "catalogo" finds "catálogo" and a
  // Portuguese keyboard's "vídeo" finds "video".
  // ł, ø, æ and ß are letters of their own, so accent stripping misses them.
  function fold(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/ł/g, "l").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ß/g, "ss");
  }
  // "Dash+" is also typed "dash plus".
  function plusName(n) { return /\+/.test(n) ? " " + n.replace(/\+/g, " plus") : ""; }
  // Hyphens and underscores split words, so "one-sheet" finds "One Sheet".
  function queryTerms(q) {
    return fold(q).replace(/[-_,"“”]+/g, " ").split(/\s+/).filter(Boolean);
  }
  // Pre-expand a query into alias groups once, for reuse across every candidate.
  function queryAliasGroups(q) {
    // Our own files say "Dash 2" and "Micro 2" for the II models. Without this the
    // "2" matched any digit, and "dash 2" + Enter opened the discontinued Dash.
    // Only a "2" that ends a word group: "Dash 2-10" is a file name.
    return queryTerms(String(q).replace(/\b(dash|micro|elite)[\s_-]*2(?=\s|$)/gi, "$1 ii")).map(termAliases);
  }

  // Coarse "kind" buckets used for the results facet bar. Derived from a file's
  // folder/type so retailers can slice results to just Photos, Videos, etc.
  function facetOf(folder, file) {
    if (file && (file.type === "video" || /video/i.test(file.format || ""))) return "Videos";
    if (file && file.kind) return file.kind; // catalogs / in-store inject their own
    var f = folder || "";
    if (/logo/i.test(f)) return "Logos";
    if (/lifestyle/i.test(f)) return "Lifestyle";
    if (/pack/i.test(f)) return "Packaging";
    if (/photo|render|e-?comm|banner/i.test(f)) return "Photos";
    if (/video/i.test(f)) return "Videos";
    if (/doc|misc/i.test(f)) return "Documents";
    return "Assets";
  }
  var FACET_ORDER = ["Photos", "Lifestyle", "Logos", "Packaging", "Videos", "Catalogs", "In-store", "Documents", "Assets"];

  // Flat, cached index of every downloadable thing in the portal: product files,
  // how-to videos, regional catalogs and brand-level in-store materials.
  var _fileIndex = null;
  function fileIndex() {
    if (_fileIndex) return _fileIndex;
    var out = [];
    PRODUCTS.forEach(function (p) {
      if (isUnlisted(p)) return;
      if (p.folders) Object.keys(p.folders).forEach(function (folder) {
        (p.folders[folder] || []).forEach(function (file) {
          out.push({
            product: p, brand: p.brand, folder: folder, file: file,
            label: fileLabel(file), kind: facetOf(folder, file),
            subFn: function () {
              var os = /one.?sheet/i.test(file.name || "");
              return p.name + " · " + (isSalesFolder(folder) ? tr("Sales Assets") : folderLabel(folder)) + (os ? " · " + oneSheetRegion(file.name) : "");
            },
            // English names AND the active language's (folder label, kind, product,
            // category), so "embalagem" or "Produktfotos" finds what "packaging" does.
            // " fmt:<format>" is what format aliases ("vector", "jpeg") match.
            hay: fold(fileLabel(file).replace(/[-_]+/g, " ") + " " + folder + " " + folderLabel(folder) + " " + tr(facetOf(folder, file)) + " " + (file.format || "") + " fmt:" + (file.format || "") + " " +
              (isSalesFolder(folder) || /one.?sheet/i.test(file.name || "") ? tr("Sales Assets") + " " + tr("One Sheet") + " one sheet sell sheet sales sheet " : "") +
              ((instoreLabel(file) || {}).sku || file.sku || "") + " " +
              p.name + plusName(p.name) + " " + tr(p.name) + " " + p.category + " " + tr(p.category || "") + " " + BRANDS[p.brand].name)
          });
        });
      });
      (p.videos || []).forEach(function (v) {
        out.push({
          product: p, brand: p.brand, folder: "How-to Videos", video: v,
          file: { name: v.title, format: (v.mp4 || v.dlFile) ? "MP4" : "Video", thumb: v.thumb, url: v.mp4 || v.dlFile || v.url, type: "video" },
          label: v.title, kind: "Videos",
          subFn: function () { return p.name + " · " + tr("How-to video"); },
          hay: fold(v.title + " " + tr(v.title) + " video how to " + tr("Videos") + " " + tr("How-to video") + " " + p.name + plusName(p.name) + " " + BRANDS[p.brand].name)
        });
      });
    });
    // Regional catalogs & brand documents (open in the in-site catalog viewer).
    (window.PORTAL_CATALOGS || []).forEach(function (c) {
      var nm = c.title + (c.region ? " (" + c.region + ")" : "");
      out.push({
        brand: "gpen", folder: c.group || "Catalogs", kind: "Catalogs",
        label: nm, subFn: function () { return tr(c.group || "Catalog") + (c.region ? " · " + c.region : ""); },
        openHash: "catalog/" + c.slug, region: c.region,
        file: { name: nm, format: "PDF", thumb: c.thumb, url: c.file || c.url, file: c.file || null, type: "pdf" },
        hay: fold(c.title + " " + (c.region || "") + " " + (c.group || "") + " " + tr(c.group || "") + " catalog document pdf g pen " + tr("Catalog") + " " + tr("Catalogs"))
      });
    });
    // Brand-level in-store marketing materials (open the order/materials page).
    (window.PORTAL_INSTORE_GENERAL || []).forEach(function (m) {
      out.push({
        brand: "gpen", folder: "In-Store Marketing", kind: "In-store",
        label: m.name, subFn: function () { return tr("In-store marketing") + (m.dim ? " · " + tr(m.dim) : ""); },
        openHash: "materials",
        file: { name: m.name, format: m.format || "", thumb: m.thumb, url: m.url, file: m.file || null, type: m.type || "image" },
        hay: fold(m.name + " in-store marketing material retail display " + tr("In-store marketing") + " " + (m.format || "") + " " + (m.sku || "") + " g pen")
      });
    });
    _fileIndex = out;
    return out;
  }

  // Relevance score for a candidate haystack/label against the query. Higher =
  // more relevant, so the best matches survive the display cap. Rewards matches
  // in the name/label over incidental matches deep in the haystack.
  function relScore(label, hay, groups, rawQ) {
    var name = fold(label), score = 0;
    if (rawQ && name === rawQ) score += 100;          // exact name
    if (rawQ && name.indexOf(rawQ) === 0) score += 40; // name starts with query
    if (rawQ && name.indexOf(rawQ) !== -1) score += 20; // full query phrase in name
    groups.forEach(function (g) {
      var inName = false, inHay = false;
      for (var j = 0; j < g.length; j++) {
        if (!inName && name.indexOf(g[j]) !== -1) inName = true;
        if (!inHay && hay.indexOf(g[j]) !== -1) inHay = true;
      }
      if (inName) score += 12;
      else if (inHay) score += 3;
    });
    return score;
  }

  // Products (incl. logos + legacy) in the active brand matching the query,
  // ranked by relevance. Format tokens are intentionally excluded — "png" is a
  // file concept, so it shouldn't pull in every product.
  // SKU/UPC codes — a buyer re-ordering pastes the code off an invoice.
  function codes(p) {
    var info = p.info || {}, out = [info.sku, info.upc, info.popSku, info.popUpc];
    (info.parts || []).forEach(function (x) { out.push(x.sku); });
    ((window.PORTAL_COLORWAYS || {})[p.name] || []).forEach(function (w) { out.push(w.sku, w.upc, w.color, tr(w.color || "")); });
    return " " + out.filter(Boolean).join(" ");
  }
  function searchProducts(q) {
    var groups = queryAliasGroups(q), bk = state.view, rawQ = fold(q).trim();
    return PRODUCTS.map(function (p) {
      if (p.brand !== bk || isUnlisted(p)) return null;
      // Always index English PLUS the active language: a translated visitor must
      // still find a product by an English term (shared ?q= links are usually
      // English), and can also search in their own. Indexing only the active
      // language made English links return 0 results once translated.
      var en = p.info || {};
      var pk = pack();
      var loc = (pk && pk.products && pk.products[p.name]) || {};
      function prose(i) {
        return (i.description || "") + " " + (i.fullName || "") + " " + ((i.highlights || []).join(" "));
      }
      var hay = fold(p.name + plusName(p.name) + " " + (p.category || "") + " " + tr(p.category || "") + " " + (p.type || "") + " " + tr(p.type || "") + " " + (p.label || "") +
        " " + BRANDS[p.brand].name + " " + prose(en) + " " + prose(loc) + codes(p) +
        (!p.isLogo && (helpPageUrl(p) || en.manual) ? " user manual guide instructions " + tr("Product Manual") : "") +
        (p.isLogo ? "" : " sku upc msrp price"));   // words the product page itself shows
      // The grinder's lab, "Orange Photonics", is not a photo.
      if (!/photonics/.test(rawQ)) hay = hay.replace(/photonics/g, " ");
      if (!matchTerms(hay, groups)) return null;
      return { p: p, score: relScore(p.name, hay, groups, rawQ) };
    }).filter(Boolean).sort(function (a, b) {
      return b.score - a.score || a.p.name.localeCompare(b.p.name);
    }).map(function (x) { return x.p; });
  }

  // Individual files/assets in the active brand matching the query, ranked by
  // relevance and grouped for the facet bar. Capped for render perf, but the cap
  // keeps the *best* matches because we sort before slicing.
  var SEARCH_FILE_CAP = 60;
  function searchFiles(q) {
    var groups = queryAliasGroups(q), bk = state.view, rawQ = fold(q).trim();
    var wantsLogo = /\blogos?\b/.test(rawQ);
    var hits = [];
    fileIndex().forEach(function (r) {
      if (r.brand !== bk) return;
      if (!matchTerms(r.hay, groups)) return;
      r._score = relScore(r.label, r.hay, groups, rawQ);
      // Editions of one catalog tie: the visitor's own region first, then US.
      if (r.region) r._score += r.region === (state.region === "CA" ? "CAD" : state.region) ? 2 : r.region === "US" ? 1 : 0;
      if (r.product && r.product.isLogo) r._score += wantsLogo ? 40 : 8;   // the master brand marks lead a logo query
      // "510 photos" means the 510, not a camera file called _ALF6510.
      var pname = r.product ? " " + fold(r.product.name) + " " : "";
      if (pname && groups.some(function (g) { return g.some(function (t) { return pname.indexOf(" " + t + " ") !== -1; }); })) r._score += 10;
      hits.push(r);
    });
    hits.sort(function (a, b) { return b._score - a._score || a.label.localeCompare(b.label); });
    // Facet counts across ALL hits (not just the visible slice).
    var counts = {};
    hits.forEach(function (r) { counts[r.kind] = (counts[r.kind] || 0) + 1; });
    var facets = FACET_ORDER.filter(function (k) { return counts[k]; })
      .map(function (k) { return { kind: k, n: counts[k] }; });
    var facet = own(counts, state.fileFacet) ? state.fileFacet : "";
    var shown = facet ? hits.filter(function (r) { return r.kind === facet; }) : hits;
    return { total: hits.length, all: hits, items: shown.slice(0, SEARCH_FILE_CAP), shownTotal: shown.length, facets: facets, facet: facet };
  }

  // ---- rendering: cover ----------------------------------------------------
  // Shopify serves covers at full resolution; ask its CDN for a card-sized copy
  // (700px covers the grid + detail hero at retina). The lightbox still opens the
  // untouched p.cover for a true full-res view.
  function coverSrc(url, w) {
    if (!url || !/cdn\.shopify\.com/.test(url)) return url;
    if (/[?&]width=/.test(url)) return url.replace(/([?&]width=)\d+/, "$1" + w);
    return url + (url.indexOf("?") === -1 ? "?" : "&") + "width=" + w;
  }
  function coverHTML(p, eager) {
    if (p.cover) {
      // `safe` lands in two different contexts: an alt="" attribute AND a
      // single-quoted JS string inside onerror="…__fallback(this,'…')". Stripping
      // only double quotes leaves an apostrophe free to terminate that JS string
      // (e.g. a product named "Grandad's Pen" would break the fallback), so
      // neutralise backslash and single quote too.
      var safe = p.name.replace(/["\\]/g, "").replace(/'/g, "\\u0027");
      // Offer several widths and let the browser pick. Shopify resizes on the fly;
      // our own covers have a 350-wide copy beside them when coverW is set. A srcset
      // image is laid out at its `sizes` value, so that value must match the frame:
      // about 113px in a phone card, up to 294px on the product page. Our own covers
      // get no srcset on the product page, where the full file is the right one.
      var sizes = '" sizes="' + (eager ? "(max-width: 740px) min(294px, calc(100vw - 98px)), 294px" : "(max-width: 640px) calc(50vw - 82px), 265px") + '"';
      var srcset = /cdn\.shopify\.com/.test(p.cover)
        ? ' srcset="' + coverSrc(p.cover, 350) + " 350w, " + coverSrc(p.cover, 700) + " 700w, " + coverSrc(p.cover, 1050) + " 1050w" + sizes
        : p.coverW && !eager
        ? ' srcset="' + p.cover.replace(".webp", "-350.webp") + " 350w, " + p.cover + " " + p.coverW + "w" + sizes
        : "";
      // The product page's hero is its largest paint: load it first, not lazily.
      var load = eager ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"';
      return '<img src="' + coverSrc(p.cover, 700) + '"' + srcset + ' alt="' + safe + '"' + load + ' decoding="async" onerror="window.__fallback(this,\'' + safe + '\')"/>';
    }
    if (p.isLogo) return '<div class="logo-tile"><span>' + BRANDS[p.brand].wordmark + "</span></div>";
    return fallbackHTML(p.name);
  }
  function fallbackHTML(name) {
    return '<div class="fallback">' + icon("photo") + "<span>" + escapeHTML(name) + "</span></div>";
  }
  window.__fallback = function (img, name) { img.parentNode.innerHTML = fallbackHTML(name); };

  // ---- shared wiring helpers (swatches / style links / socials / logos) ----
  function wireSwatches(ctx) {
    $$("[data-hex]", ctx).forEach(function (s) {
      s.addEventListener("click", function () { var h = s.getAttribute("data-hex"); copyText(h, tr("Copied") + " " + h); });
    });
  }
  function wireLogoLinks(ctx) {
    $$("[data-logo]", ctx).forEach(function (b) {
      b.addEventListener("click", function () {
        var p = PRODUCTS.filter(function (x) { return x.name === b.getAttribute("data-logo"); })[0];
        if (p) navTo(p);
      });
    });
  }
  function wireSocial(ctx) {
    $$("[data-copylink]", ctx).forEach(function (b) {
      b.addEventListener("click", function () { copyText(b.getAttribute("data-copylink"), tr("Link copied")); });
    });
  }

  // ---- social hub ----------------------------------------------------------
  function socialListHTML(bk) {
    var items = BRANDS[bk].social || [];
    if (!items.length) return '<p class="fnone">Social links coming soon.</p>';
    return '<div class="socials">' + items.map(function (s) {
      return '<div class="social-card">' +
        '<a class="social-main" href="' + s.url + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="social-ic">' + socialIcon(s.network) + "</span>" +
          '<span class="social-meta"><span class="social-net">' + s.network + '</span><span class="social-handle">' + s.handle + "</span></span>" +
        "</a>" +
        '<button class="social-copy" data-copylink="' + s.url + '" title="' + tr("Copy link") + '" aria-label="' + escapeHTML(tr("Copy link") + " — " + s.network) + '">' + icon("link") + "</button>" +
      "</div>";
    }).join("") + "</div>";
  }
  function renderSocialHub() {
    var box = $("#social-hub"); if (!box) return;
    var bk = state.view;
    box.innerHTML =
      '<div class="section-head"><h2>' + tr("Follow {brand} on socials").replace("{brand}", BRANDS[bk].name) + '</h2><span class="badge">' + tr("Official accounts") + '</span></div>' +
      '<div class="hub-wrap"><div class="hub-brand">' + socialListHTML(bk) + "</div></div>";
    wireSocial(box);
  }

  // ---- logos & brand assets ------------------------------------------------
  // Current brand's logo files (in various formats). The full brand/style guide
  // is hidden for now — a designer-made guide will replace this later.
  function renderLogoAssets() {
    var box = $("#logo-assets"); if (!box) return;
    var bk = state.view, b = BRANDS[bk];
    var logoP = PRODUCTS.filter(function (p) { return p.isLogo && p.brand === bk; })[0];
    if (!logoP) { box.innerHTML = ""; return; }

    var logos = [];
    Object.keys(logoP.folders || {}).forEach(function (f) { (logoP.folders[f] || []).forEach(function (x) { logos.push(x); }); });
    var fmts = (logoP.formats || []).map(function (f) { return '<span class="fmt">' + f + "</span>"; }).join("");

    // Preview just the two primary marks — the black G and the black GPEN
    // wordmark (preferring SVG). "Browse all" shows every file/format.
    function rankFmt(f) { return f === "SVG" ? 3 : f === "PNG" ? 2 : 1; }
    function pickLogo(re) {
      return logos.filter(function (x) { return re.test(x.name) && x.thumb; })
        .sort(function (a, b) { return rankFmt(b.format) - rankFmt(a.format); })[0];
    }
    var preview = [pickLogo(/^gpen_g_black$/i), pickLogo(/wordmark_black/i)].filter(Boolean);
    if (!preview.length) preview = logos.filter(function (x) { return x.thumb; }).slice(0, 2);
    var tiles = preview.map(function (x) {
      var dark = /white|reverse/i.test(x.name);
      var media = x.thumb ? '<img src="' + x.thumb + '" alt="' + x.name.replace(/"/g, "") + '" loading="lazy" decoding="async"/>' : window.__icon("photo");
      return '<button class="logo-tile' + (dark ? " dark" : "") + '" data-logodl="' + escapeHTML(x.file || "#") + '" data-logourl="' + escapeHTML(x.url || "") + '" data-logoname="' + escapeHTML(fileLabel(x)) + '" title="' + escapeHTML(tr("Download") + " " + fileLabel(x)) + '">' +
        media + "</button>";
    }).join("");

    box.innerHTML =
      '<div class="logo-card">' +
        '<div class="logo-card-info">' +
          '<div class="logo-card-name">' + b.name + " " + tr("Logos") + "</div>" +
          '<p class="logo-card-note">' + tr("Official {brand} logos — black, white &amp; various versions. For approved partner, press &amp; retail use; please don’t alter, recolor, or distort the marks.").replace("{brand}", b.name) + "</p>" +
          (fmts ? '<div class="logo-card-fmts"><span class="logo-card-fmts-l">' + tr("Formats") + '</span>' + fmts + "</div>" : "") +
          '<div class="logo-card-actions">' +
            '<button class="btn" id="logo-dl">' + icon("download") + " " + tr("Download all logos") + "</button>" +
            '<button class="logo-browse-link" id="logo-browse">' + icon("eye") + " " + tr("Browse all {n} logo files →").replace("{n}", logoP.total) + "</button>" +
          "</div>" +
        "</div>" +
        (tiles ? '<div class="logo-preview">' + tiles + "</div>" : "") +
      "</div>";

    $("#logo-dl").addEventListener("click", function () { downloadAll(logoP); });
    // Straight to the open Logos folder (product-page folders start collapsed).
    $("#logo-browse").addEventListener("click", function () {
      var f = Object.keys(logoP.folders || {})[0];
      if (f) navToFile(pid(logoP), f); else navTo(logoP);
    });
    $$("[data-logodl]", box).forEach(function (btn) {
      btn.addEventListener("click", function () {
        var f = btn.getAttribute("data-logodl");
        var u = btn.getAttribute("data-logourl");
        if (f && f !== "#") directDownload(f, btn.getAttribute("data-logoname"));
        else if (u) downloadOne(u);   // the tile says "Download", so download — from Dropbox
        else navTo(logoP);
      });
    });
  }

  // ---- brand style guide page ----------------------------------------------
  function swatchBigHTML(c) {
    var rgb = hexToRgb(c.hex).join(", ");
    return '<button class="sw-big" data-hex="' + c.hex + '" title="' + tr("Copy") + " " + c.hex + '">' +
      '<span class="sw-big-chip" style="background:' + c.hex + '"></span>' +
      '<span class="sw-big-meta">' +
        '<span class="sw-big-name">' + c.name + "</span>" +
        '<span class="sw-big-hex">' + c.hex.toUpperCase() + "</span>" +
        '<span class="sw-big-rgb">rgb(' + rgb + ")</span>" +
      "</span></button>";
  }
  function fontSpecimenHTML(f) {
    return '<div class="fontspec">' +
      '<div class="fontspec-aa" style="font-family:' + f.stack + '">Aa</div>' +
      '<div class="fontspec-body">' +
        '<div class="fontspec-head"><span class="fontspec-name">' + f.name + '</span><span class="fontspec-role">' + tr(f.role) + "</span></div>" +
        '<div class="fontspec-line big" style="font-family:' + f.stack + '">The quick brown fox jumps over the lazy dog</div>' +
        '<div class="fontspec-line" style="font-family:' + f.stack + '">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789</div>' +
      "</div></div>";
  }
  function openStyleGuide(bk) {
    var b = own(BRANDS, bk) ? BRANDS[bk] : null;
    if (!b) { renderHome(); return; }
    rememberHome();
    $("#home").style.display = "none"; siteH1(false);
    $("#detail").style.display = "none";
    var sgBrowse = $("#browse"); if (sgBrowse) sgBrowse.style.display = "none";
    var sgHero = $("#hero"); if (sgHero) sgHero.style.display = "none";
    $("#additional").style.display = "none";
    var sg = $("#styleguide");
    sg.style.display = "block";
    animateIn(sg);
    // The key is stored HTML-escaped for the <h1>; a tab title is plain text.
    setTitle(tr("Brand &amp; Style Guide").replace(/&amp;/g, "&"));
    window.scrollTo(0, 0);
    // The type specimens name the brand's display/body faces; load them so the
    // samples are set in those faces, not in a system fallback.
    if (!document.getElementById("sg-fonts")) {
      var fl = document.createElement("link");
      fl.id = "sg-fonts"; fl.rel = "stylesheet";
      fl.href = "https://fonts.googleapis.com/css2?family=Kanit:wght@600;700&family=Lato:wght@400;700&display=swap";
      document.head.appendChild(fl);
    }

    sg.innerHTML =
      '<button class="back" id="sg-back">' + icon("arrowLeft") + " " + tr("Back to library") + "</button>" +
      '<div class="sg-hero">' +
        '<div class="sg-word">' + b.wordmark + "</div>" +
        "<h1>" + tr("Brand &amp; Style Guide") + "</h1>" +
        '<p class="sg-note">' + icon("info") + "<span>" + tr("Placeholder guide — the official {brand} brand guide will replace this. Colors, type, and logos below reflect current brand usage.").replace("{brand}", b.name) + "</span></p>" +
        '<div class="sg-actions">' +
          '<button class="btn" data-view-brand="' + bk + '">' + icon("stack") + " " + tr("View {brand} assets").replace("{brand}", b.name) + "</button>" +
          (b.logoProduct ? '<button class="btn ghost" data-logo="' + b.logoProduct + '">' + icon("download") + " " + tr("Download logos") + "</button>" : "") +
        "</div>" +
      "</div>" +
      '<div class="section-head"><h2>' + tr("Colors") + '</h2><span class="badge">' + tr("tap to copy") + '</span></div>' +
      '<div class="sg-colors">' + (b.colors || []).map(swatchBigHTML).join("") + "</div>" +
      '<div class="section-head"><h2>' + tr("Typography") + '</h2></div>' +
      '<div class="sg-fonts">' + (b.fonts || []).map(fontSpecimenHTML).join("") + "</div>" +
      '<div class="section-head"><h2>' + tr("Logos") + '</h2></div>' +
      '<div class="sg-logos">' +
        '<div class="sg-logo-tile"><img src="assets/img/gpen-g-black-200.png" alt="' + escapeHTML(b.name) + '" width="96" height="95" decoding="async"/></div>' +
        (b.logoProduct ? '<button class="btn ghost" data-logo="' + b.logoProduct + '">' + icon("download") + " " + tr("Download logo files") + "</button>" : "") +
      "</div>" +
      '<div class="section-head"><h2>' + tr("Follow {brand} on socials").replace("{brand}", b.name) + '</h2></div>' +
      socialListHTML(bk);

    $("#sg-back").addEventListener("click", function () { navHome(true); });
    $$("[data-view-brand]", sg).forEach(function (x) {
      x.addEventListener("click", function () { state.view = x.getAttribute("data-view-brand"); syncControls(); navHome(); });
    });
    wireSwatches(sg);
    wireLogoLinks(sg);
    wireSocial(sg);
  }

  // ---- rendering: card -----------------------------------------------------
  // level: the heading level that fits where the card sits. The name is the link;
  // CSS stretches it over the whole card, with Download above it as its own button.
  function cardHTML(p, layout, level) {
    return (layout || state.layout) === "list" ? rowHTML(p, level || 3) : gridCardHTML(p, level || 3);
  }
  function cardLink(p) { return '<a class="card-link" href="' + productHref(p) + '">' + p.name + "</a>"; }
  function gridCardHTML(p, level) {
    var showBrand = state.view === "both";
    return (
      '<article class="card" data-id="' + pid(p) + '">' +
        '<div class="card-frame">' +
          (p.newBadge && !p.isLogo ? '<span class="tag-new' + (typeof p.newBadge === "string" ? " tag-new-" + p.newBadge : "") + '">' + tr("New") + '</span>' : "") +
          (showBrand ? '<span class="tag-brand">' + BRANDS[p.brand].name + "</span>" : "") +
          coverHTML(p) +
        "</div>" +
        "<h" + level + ' class="card-name">' + cardLink(p) + "</h" + level + ">" +
        (p.label ? '<div class="card-label">' + tr(p.label) + "</div>" : "") +
        '<div class="card-sub">' + (p.isLogo ? p.total + " " + trn("logo files", p.total) : p.total + " " + trn("assets", p.total) + (p.label ? "" : " · " + tr(p.category))) + "</div>" +
        '<div class="quick">' +
          '<button type="button" class="qbtn" data-act="download" title="' + tr("Download all") + '" aria-label="' + escapeHTML(tr("Download all") + " – " + tr(p.name)) + '">' + icon("download") + "</button>" +
        "</div>" +
      "</article>"
    );
  }
  function rowHTML(p, level) {
    var showBrand = state.view === "both";
    return (
      '<article class="card row" data-id="' + pid(p) + '">' +
        '<div class="row-thumb">' + coverHTML(p) + "</div>" +
        '<div class="row-main">' +
          "<h" + level + ' class="row-name">' + cardLink(p) + (p.newBadge && !p.isLogo ? ' <span class="row-new' + (typeof p.newBadge === "string" ? " row-new-" + p.newBadge : "") + '">' + tr("New") + '</span>' : "") + (p.label ? ' <span class="row-label">' + tr(p.label) + "</span>" : "") + "</h" + level + ">" +
          '<div class="row-sub">' + (p.isLogo ? p.total + " " + trn("logo files", p.total) : p.total + " " + trn("assets", p.total) + (p.label ? "" : " · " + tr(p.category))) + "</div>" +
        "</div>" +
        (showBrand ? '<span class="row-brand">' + BRANDS[p.brand].name + "</span>" : "") +
        '<button type="button" class="row-dl" data-act="download" title="' + tr("Download all") + '" aria-label="' + escapeHTML(tr("Download all") + " — " + p.name) + '">' + icon("download") + "</button>" +
      "</article>"
    );
  }

  // ---- current / legacy split ----------------------------------------------
  function currentList(bk) { return (window.PORTAL_CURRENT && window.PORTAL_CURRENT[bk]) || []; }
  function isCurrentName(bk, name) { return currentList(bk).indexOf(name) !== -1; }
  // All legacy (non-current, non-logo) products for a brand — unfiltered.
  // `unlisted: true` = built but not announced. Reachable by direct URL (so the
  // page can be reviewed and shared internally) but kept out of every listing:
  // the home grid, this Additional Products page, product search and file search.
  function isUnlisted(p) { return !!(p && p.unlisted); }
  function legacyProducts(bk) {
    return PRODUCTS.filter(function (p) { return p.brand === bk && !p.isLogo && !isUnlisted(p) && !isCurrentName(bk, p.name); });
  }

  // ---- product families: group the featured grid by use-case -----------------
  // Each current product falls into one colour-coded family so a retailer can see
  // at a glance what a device is for. Order here is the order the bands render in.
  var PRODUCT_FAMILIES = [
    { key: "dryherb",     name: "Dry Herb Accessories", blurb: "Dry-herb devices & accessories",
      icon: '<svg viewBox="0 0 24 24"><path d="M11 20A7 7 0 0 1 4 13C4 7 9 3 20 3c0 11-4 16-9 16Z"/><path d="M11 20c0-6 3-10 8-13"/></svg>' },
    { key: "510",         name: "510 Batteries",       blurb: "510-thread cartridge batteries",
      icon: '<svg viewBox="0 0 24 24"><rect x="2" y="7" width="15" height="10" rx="2"/><path d="M20 10.5v3"/><path d="m9.5 9-2 3.2h2.8l-2 2.8"/></svg>' },
    { key: "concentrate", name: "Concentrate Accessories", blurb: "Concentrate tools & accessories",
      icon: '<svg viewBox="0 0 24 24"><path d="M12 3s6.5 6.8 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 9.8 12 3 12 3Z"/></svg>' },
    { key: "other",       name: "More products",       blurb: "",
      icon: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>' },
  ];
  // Derive a product's family from its category / label / type (no per-product
  // hardcoding — a new product slots itself in automatically).
  function familyOf(p) {
    var s = ((p.category || "") + " " + (p.label || "") + " " + (p.type || "")).toLowerCase();
    if (/510/.test(s)) return "510";
    if (/concentrate|hot knife|dab|wax|e-?nail|e-?rig|nectar/.test(s)) return "concentrate";
    if (/dry ?herb/.test(s)) return "dryherb";
    return "other";
  }
  // Render the featured products as colour-coded family bands (keeps the same
  // cards, just grouped). Sort order within a band follows the incoming list.
  function groupedProductsHTML(list, layout) {
    var byFam = {};
    list.forEach(function (p) { (byFam[familyOf(p)] = byFam[familyOf(p)] || []).push(p); });
    var gridClass = layout === "list" ? "grid list fam-grid" : "grid fam-grid";
    return PRODUCT_FAMILIES.map(function (f) {
      var items = byFam[f.key];
      if (!items || !items.length) return "";
      // Small groups (≤2 products) pair up side-by-side on desktop so they don't
      // leave a full-width band of empty space; they go full-width on narrower screens.
      var narrow = items.length <= 2 ? " fam-narrow" : "";
      return '<section class="famgroup fam-' + f.key + narrow + '">' +
          '<div class="fam-head">' +
            '<span class="fam-ic" aria-hidden="true">' + (f.icon || "") + "</span>" +
            '<h3 class="fam-name">' + tr(f.name) + "</h3>" +
            '<span class="fam-count">' + items.length + "</span>" +
            (f.blurb ? '<span class="fam-blurb">' + tr(f.blurb) + "</span>" : "") +
          "</div>" +
          '<div class="fam-body">' +
            '<div class="' + gridClass + '">' + items.map(function (p) { return cardHTML(p, layout, 4); }).join("") + "</div>" +
          "</div>" +
        "</section>";
    }).join("");
  }

  // ---- rendering: home -----------------------------------------------------
  function renderHome(noAnim) {
    $("#detail").style.display = "none";
    $("#styleguide").style.display = "none";
    $("#additional").style.display = "none";
    $("#materials-page").style.display = "none";
    $("#locator-page").style.display = "none";
    $("#home").style.display = "block"; siteH1(true);
    if (!noAnim) animateIn($("#home"));
    setTitle("");
    var browse = $("#browse"); if (browse) browse.style.display = "";
    var hero = $("#hero"); if (hero) hero.style.display = "";
    document.body.classList.remove("has-selection");

    // While searching, the browsing sections give way to a results view.
    var searching = !!state.query;
    ["resources", "catalogs-section", "instore-section", "store-locator", "social-hub", "additional-entry"].forEach(function (id) {
      var el = $(id.charAt(0) === "#" ? id : "#" + id); if (el) el.style.display = searching ? "none" : "";
    });
    if (searching) { renderSearch(); syncURL(); return; }

    $("#search-files").innerHTML = "";
    $("#search-files").style.display = "none";
    var hh = $("#home-head"); if (hh) hh.style.display = "";

    // Featured products in scope (brand), logos excluded.
    var vis = visibleProducts().filter(function (p) { return !p.isLogo; });
    $("#all-title").textContent = tr("Browse " + BRANDS[state.view].name + " by category");

    var curList = currentList(state.view);
    var byName = function (a, b) { return a.name.localeCompare(b.name); };
    // current keeps the curated order by default; A–Z when the sort toggle asks.
    var current = curList
      .map(function (n) { return vis.filter(function (p) { return p.name === n; })[0]; })
      .filter(Boolean);
    if (state.sort === "az") current = current.slice().sort(byName);

    var browseCount = $("#browse-count");
    if (browseCount) browseCount.textContent = current.length + " " + plural(current.length, "product", "products");
    $("#count-badge").textContent = current.length + " " + plural(current.length, "product", "products");

    renderActiveFilters();

    var allGrid = $("#all-grid");
    allGrid.className = "prodgroups";
    allGrid.innerHTML = current.length ? groupedProductsHTML(current, state.layout) : emptyState();

    renderCatalogs();
    renderLogoAssets();
    renderSocialHub();
    renderInStore();
    renderStoreLocator();
    renderAdditionalEntry();
    bindCards($("#home"));
    syncURL();
  }

  // Friendly folder label for search result captions.
  function folderLabel(f) { return (typeof typeLabel === "function" ? typeLabel(f) : f); }

  // ---- match highlighting: wrap the query terms (and their synonyms) in <mark>
  function reEscape(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function highlight(text, q) {
    var esc = escapeHTML(text || "");
    var toks = [];
    queryTerms(q).forEach(function (t) {
      termAliases(t).forEach(function (a) { if (a.length >= 2 && toks.indexOf(a) === -1) toks.push(a); });
    });
    if (!toks.length) return esc;
    toks.sort(function (a, b) { return b.length - a.length; });
    try {
      var re = new RegExp("(" + toks.map(reEscape).join("|") + ")", "ig");
      return esc.replace(re, "<mark>$1</mark>");
    } catch (e) { return esc; }
  }

  // Latest search result set — lets the facet bar and Enter-to-open reuse it.
  var _lastSearch = null;

  // Search results view: matching products (cards) + matching individual files.
  function renderSearch() {
    var q = state.query;
    var byName = function (a, b) { return a.name.localeCompare(b.name); };
    var prods = searchProducts(q);
    if (state.sort === "az") prods = prods.slice().sort(byName);
    var fileRes = searchFiles(q);
    var total = prods.length + fileRes.total;
    _lastSearch = { prods: prods, fileRes: fileRes };

    $("#all-title").textContent = tr("Search results");
    var label = total + " " + plural(total, "result", "results");
    var bc = $("#browse-count"); if (bc) bc.textContent = label;
    $("#count-badge").textContent = label;
    renderActiveFilters();

    var allGrid = $("#all-grid");
    allGrid.className = state.layout === "list" ? "grid list" : "grid";
    allGrid.innerHTML = prods.length ? prods.map(function (p) { return cardHTML(p, state.layout); }).join("") : "";
    // Only files matched: the products header (count, layout and sort toggles) has nothing to head.
    var ph = $("#home-head"); if (ph) ph.style.display = (prods.length || !total) ? "" : "none";
    bindCards($("#home"));

    var sf = $("#search-files");
    sf.style.display = "";
    if (!total) {
      allGrid.innerHTML = "";
      sf.innerHTML =
        '<div class="search-empty">' + icon("search") +
          "<div><strong>" + tr("No matches for") + " “" + escapeHTML(q) + "”.</strong>" +
          "<span>" + tr("Try a product name (Dash), a file type (PNG, MP4), a category (lifestyle, packaging), or “catalog”.") + "</span></div>" +
          '<a class="btn ghost sm" href="mailto:' + CFG.requestEmail + "?subject=" +
            encodeURIComponent("Asset request — " + q) + '">' + icon("mail") + " " + tr("Request this asset") + "</a>" +
        "</div>";
      return;
    }

    if (!fileRes.total) { sf.innerHTML = ""; return; }
    renderFileResults(sf, fileRes);
  }

  // The "matching files" block: facet bar + ranked tiles. Split out so facet
  // chips can re-render just this section without touching the product grid.
  function renderFileResults(sf, fileRes) {
    var facetChips = "";
    if (fileRes.facets.length > 1) {
      facetChips = '<div class="sf-facets" role="group" aria-label="' + tr("Filter results by type") + '">' +
        '<button class="sf-facet' + (fileRes.facet ? "" : " on") + '" data-facet="" aria-pressed="' + !fileRes.facet + '">' + tr("All") + ' <span>' + fileRes.total + "</span></button>" +
        fileRes.facets.map(function (fc) {
          return '<button class="sf-facet' + (fileRes.facet === fc.kind ? " on" : "") + '" data-facet="' + fc.kind + '" aria-pressed="' + (fileRes.facet === fc.kind) + '">' +
            escapeHTML(tr(fc.kind)) + " <span>" + fc.n + "</span></button>";
        }).join("") + "</div>";
    }
    var tiles = fileRes.items.map(function (r, i) { return searchFileTile(r, i); }).join("");
    var more = fileRes.shownTotal > fileRes.items.length
      ? '<p class="sf-more">' + tr("Showing the top {n} of {total} files — add a word to narrow it down.").replace("{n}", fileRes.items.length).replace("{total}", fileRes.shownTotal) + "</p>"
      : "";
    sf.innerHTML =
      '<div class="section-head"><h2>' + tr("Matching files &amp; assets") + '</h2><span class="badge">' + fileRes.total + "</span></div>" +
      facetChips +
      '<div class="sf-grid">' + tiles + "</div>" + more;
    bindSearchFiles(sf);
  }

  // Captions are built at RENDER time, never cached — the file index is built
  // once and reused, so baking tr() output into it froze search results in
  // whichever language happened to load first.
  function subOf(r) { return r.subFn ? r.subFn() : (r.sub || ""); }
  function searchFileTile(r, idx) {
    var f = r.file, isVid = f.type === "video";
    var safe = escapeHTML(r.label.replace(/"/g, ""));
    // Download filename WITH extension — catalogs/in-store entries carry a bare
    // title, so fileLabel() appends the format (.pdf/.png) instead of a no-ext save.
    var dlName = escapeHTML(fileLabel(f).replace(/"/g, ""));
    var media = f.thumb
      ? '<img src="' + escapeHTML(f.thumb) + '" alt="' + safe + '" loading="lazy" decoding="async"/>'
      : icon(typeIcon[f.type] || "photo");
    // Videos synced from Dropbox download like any file; how-to links (Vimeo/YouTube) don't.
    var dl = !isVid ? (f.file || f.url || "") : (/dropbox\.com/.test(f.url || "") ? f.url : "");
    var openAttr = r.openHash
      ? ' data-open="' + escapeHTML(r.openHash) + '"'
      : ' data-pid="' + pid(r.product) + '" data-folder="' + escapeHTML(r.folder) + '" data-idx="' + idx + '"';
    var title = r.openHash ? tr("Open") + " " + safe : tr("Open in") + " " + escapeHTML((subOf(r) || r.label).replace(/"/g, ""));
    return '<div class="sf-cell">' +
        '<button class="sf-open"' + openAttr + ' title="' + title + '">' +
          '<span class="sf-thumb' + (isVid ? " is-video" : "") + '">' + media + (isVid ? '<span class="sf-play">' + icon("play") + "</span>" : "") + "</span>" +
          '<span class="sf-meta"><span class="sf-name" title="' + safe + '">' + highlight(r.label, state.query) + "</span>" +
            '<span class="sf-sub">' + highlight(subOf(r), state.query) + (f.format ? ' · <span class="sf-fmt">' + escapeHTML(f.format) + "</span>" : "") + "</span></span>" +
        "</button>" +
        (dl ? '<button class="sf-dl" data-sfdl="' + escapeHTML(dl) + '" data-sfname="' + dlName + '"' + (f.file ? ' data-direct="1"' : "") + ' title="' + tr("Download") + '" aria-label="' + escapeHTML(tr("Download {name}").replace("{name}", dlName)) + '">' + icon("download") + "</button>" : "") +
      "</div>";
  }
  function bindSearchFiles(ctx) {
    $$(".sf-facet", ctx).forEach(function (b) {
      b.addEventListener("click", function () {
        state.fileFacet = b.getAttribute("data-facet") || "";
        if (_lastSearch) {
          var fr = searchFiles(state.query);
          _lastSearch.fileRes = fr;
          renderFileResults($("#search-files"), fr);
        }
        syncURL();   // the facet is part of the view "Share view" hands over
        // The re-render replaced this button; put focus back on its twin.
        var again = document.querySelector('.sf-facet[data-facet="' + state.fileFacet + '"]');
        if (again) again.focus();
      });
    });
    $$(".sf-open", ctx).forEach(function (b) {
      b.addEventListener("click", function () {
        var h = b.getAttribute("data-open");
        if (h) { go(h); return; }
        var it = _lastSearch && _lastSearch.fileRes && _lastSearch.fileRes.items[+b.getAttribute("data-idx")];
        navToFile(b.getAttribute("data-pid"), b.getAttribute("data-folder"), it && it.file);
      });
    });
    $$(".sf-dl", ctx).forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        if (b.getAttribute("data-direct")) directDownload(b.getAttribute("data-sfdl"), b.getAttribute("data-sfname"));
        else downloadOne(b.getAttribute("data-sfdl"));
      });
    });
  }
  // Open the single most relevant result (Enter in the search box). Products win
  // ties over files since a whole product page is the broader landing spot.
  function openTopResult() {
    if (!_lastSearch) return;
    if (_lastSearch.prods && _lastSearch.prods.length) { navTo(_lastSearch.prods[0]); return; }
    var items = _lastSearch.fileRes && _lastSearch.fileRes.items;
    if (items && items.length) {
      var r = items[0];
      if (r.openHash) { go(r.openHash); return; }
      navToFile(pid(r.product), r.folder, r.file);
    }
  }
  function navToFile(pidStr, folder, file) {
    var p = PRODUCTS.filter(function (x) { return pid(x) === pidStr; })[0];
    if (!p) return;
    rememberHome();
    openDetail(p, folder, file);
    focusView($("#detail"));
    var h = productHash(p, folder);
    if (viewHash() !== h) setAddress(h);
    markRouted();
  }

  // In-store marketing materials for the current brand — aggregated from each
  // product's "In-Store Marketing" folder (synced from Dropbox). Retailers browse
  // what's available and order via email. (INSTORE_FOLDER is declared up top so the
  // per-product stats pass can de-dupe it before counting.)
  // A product's own in-store materials, de-duplicated by base name: when a
  // transparent PNG and a white-background copy both exist, keep only the PNG so
  // retailers don't see doubles.
  function instoreOwn(p) {
    var list = (p.folders && p.folders[INSTORE_FOLDER]) || [];
    var seen = {}, out = [];
    list.forEach(function (x) {
      // Skip bare 64-char content-hash names — not real materials — UNLESS we've
      // given the file a curated label (some real pieces sync with a hash name).
      if (/^[0-9a-f]{64}$/i.test(x.name || "") && !INSTORE_LABELS[x.name]) return;
      if ((INSTORE_LABELS[x.name] || {}).hidden) return;   // synced but not produced yet
      var i = seen[x.name];
      if (i === undefined) { seen[x.name] = out.length; out.push(x); }
      else if (/png/i.test(x.format) && !/png/i.test(out[i].format)) out[i] = x;
    });
    return out;
  }
  function renderInStore() {
    var box = $("#instore"); if (!box) return;
    var bk = state.view, bname = BRANDS[bk].name;
    // All orderable materials for this brand: brand-level generics + per-product.
    var mats = [];
    (window.PORTAL_INSTORE_GENERAL || []).forEach(function (x) { mats.push(x); });
    currentList(bk)
      .map(function (n) { return PRODUCTS.filter(function (p) { return p.name === n; })[0]; })
      .filter(Boolean)
      .forEach(function (p) { instoreOwn(p).forEach(function (x) { mats.push(x); }); });

    var orderCta = '<a class="btn" href="#materials">' + icon("mail") + " " + tr("Order materials") + "</a>";
    if (!mats.length) {
      box.innerHTML =
        '<div class="instore-empty">' +
          "<p>" + tr("Retail displays, posters, shelf talkers and other in-store materials for {brand} will show here as they’re added — order what you need for your shop.").replace("{brand}", bname) + "</p>" + orderCta +
        "</div>";
      return;
    }

    // Two preview tiles (like the logos card) — clicking goes to the order page.
    var tiles = mats.slice(0, 2).map(function (x) {
      var media = x.thumb ? '<img src="' + x.thumb + '" alt="' + fileLabel(x).replace(/"/g, "") + '" loading="lazy" decoding="async"/>' : window.__icon("photo");
      return '<a class="logo-tile" href="#materials" title="' + tr("Order marketing materials") + '">' + media + "</a>";
    }).join("");

    box.innerHTML =
      '<div class="logo-card">' +
        '<div class="logo-card-info">' +
          '<div class="logo-card-name">' + tr("In-Store Marketing Materials") + '</div>' +
          '<p class="logo-card-note">' + tr("Posters, window clings, table tents and other in-store materials for {brand} — order what you need for your shop.").replace("{brand}", bname) + "</p>" +
          '<div class="logo-card-actions">' + orderCta +
            // Count what the order page will actually list (shared pieces like the
            // Retro window cling once) — counting per product promised 20, showed 17.
            (function () { var n = availableMaterials().length; return '<span class="instore-count">' + n + " " + plural(n, "material", "materials") + " " + trn("available", n) + "</span>"; })() +
          "</div>" +
        "</div>" +
        '<div class="logo-preview">' + tiles + "</div>" +
      "</div>";
  }

  // Store-locator sign-up callout — retailers request to be listed.
  // ---- Catalogs & brand documents ------------------------------------------
  // Not product-specific: regional catalogs + B2B resources, each with an in-site
  // page viewer, a direct PDF download, and a shareable deep link.
  function catalogBySlug(s) { return (window.PORTAL_CATALOGS || []).filter(function (x) { return x.slug === s; })[0]; }
  function catalogFileName(c) { return (c.title + (c.region ? " - " + c.region : "")).replace(/[^\w.-]+/g, "_") + ".pdf"; }
  // Share links must carry the language, or a retailer who copies a link while
  // browsing in Portuguese sends their colleague an English page. buildQuery()
  // already does this for "Share view"; these two paths did not.
  function langQS() { return state.lang !== "en" ? "?lang=" + state.lang : ""; }
  function catalogShareUrl(c) { return location.origin + "/" + langQS() + "#catalog/" + c.slug; }
  function catalogDownload(c) { if (c.file) directDownload(c.file, catalogFileName(c)); else downloadOne(c.url); }

  // One card per document family (e.g. "G Pen 2026 Catalog"); its regional
  // editions live behind a region toggle on the card, defaulting to US.
  var CAT_REGION_ORDER = ["US", "UK", "EU", "CAD"];
  function catalogFamilies() {
    var list = window.PORTAL_CATALOGS || [], byTitle = {}, order = [];
    list.forEach(function (c) {
      if (!byTitle[c.title]) { byTitle[c.title] = { title: c.title, group: c.group, variants: [] }; order.push(c.title); }
      byTitle[c.title].variants.push(c);
    });
    return order.map(function (t) {
      var f = byTitle[t];
      f.variants.sort(function (a, b) {
        var ia = CAT_REGION_ORDER.indexOf(a.region), ib = CAT_REGION_ORDER.indexOf(b.region);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
      f.primary = f.variants.filter(function (v) { return v.region === "US"; })[0] || f.variants[0];
      return f;
    });
  }

  var catPick = {};   // catalog title -> edition picked on its card; survives re-renders
  function catalogCard(f) {
    var c = f.variants.filter(function (v) { return v.slug === catPick[f.title]; })[0] || f.primary, alt = escapeHTML(f.title);
    var cover = c.thumb
      ? '<img class="cat-img" src="' + c.thumb + '" alt="' + alt + '" loading="lazy" decoding="async" onload="if(this.naturalWidth>this.naturalHeight)this.parentNode.classList.add(\'landscape\')"/>'
      : window.__icon("file");
    var multi = f.variants.length > 1;
    var regions = multi
      ? '<div class="cat-pills" role="group" aria-label="' + escapeHTML(tr("Region")) + " — " + alt + '">' +
          f.variants.map(function (v) {
            var on = v === c;
            return '<button class="cat-pill' + (on ? " on" : "") + '" data-slug="' + v.slug + '"' +
              ' data-thumb="' + escapeHTML(v.thumb || "") + '" aria-pressed="' + on + '">' +
              escapeHTML(v.region) + "</button>";
          }).join("") + "</div>"
      : (c.region ? '<div class="cat-pills"><span class="cat-region">' + escapeHTML(c.region) + "</span></div>" : "");
    return '<div class="cat-card" data-cur="' + c.slug + '">' +
      '<a class="cat-cover" href="#catalog/' + c.slug + '" aria-label="' + escapeHTML(tr("View")) + " " + alt + (multi ? " — " + escapeHTML(c.region) : "") + '">' +
        cover + '<span class="cat-view">' + icon("eye") + " " + tr("View") + "</span></a>" +
      '<div class="cat-meta"><span class="cat-grp">' + escapeHTML(tr(f.group)) + "</span>" +
        '<span class="cat-title">' + escapeHTML(f.title) + "</span></div>" +
      regions +
      '<div class="cat-acts">' +
        '<button class="cat-act" data-catdl>' + icon("download") + " " + tr("Download") + "</button>" +
        '<button class="cat-act" data-catshare>' + icon("link") + " " + tr("Share") + "</button>" +
      "</div></div>";
  }

  function renderCatalogs() {
    var sec = $("#catalogs-section"), box = $("#catalogs");
    if (!sec || !box) return;
    var list = window.PORTAL_CATALOGS || [];
    if (!list.length) { sec.style.display = "none"; return; }
    sec.style.display = "";
    var cnt = $("#catalog-count");
    if (cnt) cnt.textContent = list.length + " " + plural(list.length, "document", "documents");
    var fams = catalogFamilies();
    box.innerHTML = '<div class="cat-grid">' + fams.map(catalogCard).join("") + "</div>";

    $$(".cat-card", box).forEach(function (card) {
      var cover = $(".cat-cover", card), img = $(".cat-img", card);
      function cur() { return catalogBySlug(card.getAttribute("data-cur")); }
      cover.addEventListener("click", function (e) {
        if (!plainClick(e)) return;
        e.preventDefault();
        navCatalog(card.getAttribute("data-cur"));
      });
      $$(".cat-pill", card).forEach(function (p) {
        p.addEventListener("click", function (e) {
          e.stopPropagation();
          card.setAttribute("data-cur", p.getAttribute("data-slug"));
          cover.setAttribute("href", "#catalog/" + p.getAttribute("data-slug"));
          $$(".cat-pill", card).forEach(function (q) {
            var on = q === p;
            q.classList.toggle("on", on);
            q.setAttribute("aria-pressed", on);
          });
          var t = p.getAttribute("data-thumb");
          if (img && t) img.src = t;
          var c = cur();
          if (c) catPick[c.title] = c.slug;
          if (c && cover) cover.setAttribute("aria-label", tr("View") + " " + c.title + " — " + c.region);
        });
      });
      var dl = $("[data-catdl]", card);
      if (dl) dl.addEventListener("click", function (e) { e.stopPropagation(); var c = cur(); if (c) catalogDownload(c); });
      var sh = $("[data-catshare]", card);
      if (sh) sh.addEventListener("click", function (e) {
        e.stopPropagation();
        var c = cur(); if (c) copyText(catalogShareUrl(c), tr("Catalog link copied"));
      });
    });
  }

  // Tear the viewer down WITHOUT touching the URL. openCatalog() uses this to
  // replace an existing viewer — clearing the hash there would delete the very
  // route that is re-opening it (e.g. on a language switch).
  function teardownCatalog() {
    var ov = document.getElementById("catlb");
    if (!ov) return;
    if (ov.__key) document.removeEventListener("keydown", ov.__key);
    if (ov.__resize) window.removeEventListener("resize", ov.__resize);
    if (ov.__cancel) ov.__cancel();
    if (ov.__doc) { try { ov.__doc.destroy(); } catch (e) {} ov.__doc = null; }
    modalClose(ov);
    ov.remove();
  }
  // The user actually closing the viewer: tear down AND drop the catalog route.
  // True when this session opened the viewer by pushing a #catalog/ entry, so
  // closing can step back over it (no dead Back press afterwards).
  var catPushed = false, catLastSlug = null;
  function closeCatalog() {
    if (!document.getElementById("catlb")) return;
    teardownCatalog();
    setTitle("");
    if (/^#catalog\//i.test(location.hash)) {
      if (catPushed) { catPushed = false; history.back(); }
      // Keep location.search — dropping it wiped the user's ?q=/?t= filters (and
      // ?lang=) just because they closed a catalog.
      else { setAddress("", true); markRouted(); }
    }
    // The card that opened it is re-rendered behind the viewer, possibly only once
    // history.back() lands; focusCatalogCard() runs again from route() for that.
    catReturn = catLastSlug;
    setTimeout(focusCatalogCard, 60);
    setTimeout(function () { catReturn = null; }, 1000);
  }
  // Return focus to what opened the catalog: its card, or the search result.
  var catReturn = null;
  function focusCatalogCard() {
    var slug = catReturn, a = document.activeElement;
    if (!slug || document.getElementById("catlb") || (a && a !== document.body && a.id !== "site-h1")) return;
    function shown(sel) { var el = document.querySelector(sel); return el && el.offsetParent !== null ? el : null; }
    var el = shown('.cat-card[data-cur="' + slug + '"] .cat-cover');
    if (!el) {
      var pill = shown('.cat-pill[data-slug="' + slug + '"]');
      if (pill) { pill.click(); el = $(".cat-cover", pill.closest(".cat-card")); }
    }
    el = el || shown('.sf-open[data-open="catalog/' + slug + '"]');
    if (el) el.focus({ preventScroll: true });
  }

  // Open a catalog by routing through the hash, so the URL is the source of truth.
  // Without this the viewer is pure DOM state: any re-render (e.g. switching
  // language) would drop the user back to the homepage, and the open catalog
  // couldn't be shared or survive a refresh.
  function navCatalog(slug) {
    rememberHome();
    var h = "#catalog/" + slug;
    if (viewHash() !== h) { catPushed = true; go(h); }   // route() → openCatalog
    else openCatalog(slug);
  }
  function openCatalog(slug) {
    var c = catalogBySlug(slug);
    if (!c) {
      toast(tr("Catalog not found"));
      // None loaded at all: keep the link, so a reload can still open it.
      if ((window.PORTAL_CATALOGS || []).length && /^#catalog\//i.test(location.hash)) setAddress("", true);
      return;
    }
    if (!c.file) { catalogDownload(c); return; }   // not committed yet → Dropbox
    teardownCatalog();   // replace any open viewer, but keep the #catalog/ route
    catLastSlug = slug;
    setTitle(c.title + (c.region ? " (" + c.region + ")" : ""));
    var ov = document.createElement("dialog");
    ov.className = "catlb"; ov.id = "catlb";
    ov.innerHTML =
      '<div class="catlb-bar">' +
        '<div class="catlb-t">' + escapeHTML(c.title) +
          (c.region ? ' <span class="cat-region">' + escapeHTML(c.region) + "</span>" : "") + "</div>" +
        '<div class="catlb-acts">' +
          '<button class="btn ghost sm" id="catlb-dl">' + icon("download") + " " + tr("Download PDF") + "</button>" +
          '<button class="btn ghost sm" id="catlb-share">' + icon("link") + " " + tr("Share") + "</button>" +
          '<button class="catlb-x" id="catlb-x" autofocus aria-label="' + tr("Close viewer") + '">' + icon("x") + "</button>" +
        "</div></div>" +
      '<div class="catlb-stage"><div class="catlb-load" id="catlb-load">' + tr("Loading catalog…") + '</div>' +
        '<canvas id="catlb-canvas" role="img" aria-label="' + escapeHTML(c.title) + '"></canvas></div>' +
      '<div class="catlb-nav">' +
        '<button class="btn ghost sm" id="catlb-prev">' + icon("arrowLeft") + " " + tr("Prev") + "</button>" +
        '<span class="catlb-page" id="catlb-page" role="status" aria-live="polite">–</span>' +
        '<button class="btn ghost sm" id="catlb-next">' + tr("Next") + " " + icon("arrowRight") + "</button>" +
        '<button class="btn ghost sm" id="catlb-zoom" aria-label="' + tr("Zoom in") + '">' + icon("search") + ' <span>' + tr("Zoom in") + "</span></button>" +
      "</div>";
    document.body.appendChild(ov);
    modalOpen(ov, c.title, closeCatalog);

    // want: the page last asked for. Quick Next presses during a render add up.
    var doc = null, page = 1, want = 1, busy = false, zoomed = false;
    $("#catlb-x").addEventListener("click", closeCatalog);
    // Zoom: landscape pages fit a phone at ~0.3× (body text ~3px). Zoomed renders
    // fit-to-height (or ≥2× fit) at a higher pixel density in a pannable stage.
    $("#catlb-zoom").addEventListener("click", function () {
      if (!doc || busy) return;
      zoomed = !zoomed;
      var zb = $("#catlb-zoom");
      $("span", zb).textContent = zoomed ? tr("Fit to screen") : tr("Zoom in");
      zb.setAttribute("aria-label", $("span", zb).textContent);
      if (zoomed) stageEl.setAttribute("tabindex", "0"); else stageEl.removeAttribute("tabindex");
      render();
    });
    // Swipe to turn pages — off while zoomed (a drag pans) or pinch-zoomed.
    var tx = null, ty = 0, stageEl = $(".catlb-stage", ov);
    stageEl.addEventListener("touchstart", function (e) {
      if (zoomed || e.touches.length !== 1 || (window.visualViewport && visualViewport.scale > 1.01)) { tx = null; return; }
      tx = e.touches[0].clientX; ty = e.touches[0].clientY;
    }, { passive: true });
    stageEl.addEventListener("touchend", function (e) {
      if (tx == null) return;
      var dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
      tx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? want + 1 : want - 1);
    }, { passive: true });
    ov.addEventListener("click", function (e) { if (e.target === ov) closeCatalog(); });
    $("#catlb-dl").addEventListener("click", function () { catalogDownload(c); });
    $("#catlb-share").addEventListener("click", function () { copyText(catalogShareUrl(c), tr("Catalog link copied")); });
    $("#catlb-prev").addEventListener("click", function () { go(want - 1); });
    $("#catlb-next").addEventListener("click", function () { go(want + 1); });
    ov.__key = function (e) {
      var dir = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (!dir) return;
      // Zoomed wider than the screen: the arrows move across the page instead.
      if (zoomed && stageEl.scrollWidth > stageEl.clientWidth + 1) { e.preventDefault(); stageEl.scrollLeft += dir * 80; return; }
      go(want + dir);
    };
    document.addEventListener("keydown", ov.__key);
    var rt = null;
    ov.__resize = function () { clearTimeout(rt); rt = setTimeout(function () { if (doc && !busy) render(); }, 180); };
    window.addEventListener("resize", ov.__resize);

    function go(n) { if (doc && n >= 1 && n <= doc.numPages) { want = n; if (!busy) next(); } }
    function next() { if (want !== page && ov.isConnected) { page = want; render(); } }
    function render() {
      if (!ov.isConnected) return;   // closed while a page was on its way
      busy = true;
      doc.getPage(page).then(function (pg) {
        if (!ov.isConnected) return;
        var canvas = $("#catlb-canvas"), stage = canvas.parentNode;
        var base = pg.getViewport({ scale: 1 });
        var fw = (stage.clientWidth - 24) / base.width, fh = (stage.clientHeight - 24) / base.height;
        var fit = Math.min(fw, fh);
        var scale = zoomed ? Math.max(fw, fh, fit * 2) : fit;
        stage.classList.toggle("zoomed", zoomed);
        stage.scrollTop = 0; stage.scrollLeft = 0;
        var dpr = Math.min(window.devicePixelRatio || 1, zoomed ? 3 : 2);
        var vp = pg.getViewport({ scale: scale * dpr });
        canvas.width = vp.width; canvas.height = vp.height;
        canvas.style.width = Math.round(vp.width / dpr) + "px";
        canvas.style.height = Math.round(vp.height / dpr) + "px";
        return pg.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
      }).then(function () {
        busy = false;
        if (!ov.isConnected) return;
        var l = $("#catlb-load"); if (l) l.style.display = "none";
        $("#catlb-page").textContent = page + " / " + doc.numPages;
        // A button that turns itself off drops keyboard focus: hand it to the other one.
        var pv = $("#catlb-prev"), nx = $("#catlb-next"), was = document.activeElement;
        pv.disabled = page <= 1;
        nx.disabled = page >= doc.numPages;
        if (was === nx && nx.disabled && !pv.disabled) pv.focus();
        if (was === pv && pv.disabled && !nx.disabled) nx.focus();
        next();
      }).catch(function () { busy = false; if (ov.isConnected) toast(tr("Couldn’t render that page")); next(); });
    }

    // If the viewer can't come up (blocked script, bad PDF, slow device), don't sit
    // on "Loading catalog…" forever — hand the user the PDF instead.
    var settled = false;
    function giveUpNow() {
      if (settled || doc) return;
      settled = true;
      toast(tr("Viewer is taking too long — downloading instead"));
      catalogDownload(c); closeCatalog();
    }
    var giveUp = setTimeout(giveUpNow, 20000);
    // Closing the viewer mid-load must stop BOTH the load and the 20s give-up
    // timer — otherwise a slow load later fires a surprise download, or closes
    // whatever catalog the user opened next.
    var task = null;
    ov.__cancel = function () {
      settled = true; clearTimeout(giveUp);
      if (task && !doc) { try { task.destroy(); } catch (e) {} }
    };
    function bail(msg) {
      if (settled) return;
      settled = true; clearTimeout(giveUp);
      toast(msg); catalogDownload(c); closeCatalog();
    }
    loadPdfJs(function (lib) {
      if (settled) return;
      if (!lib) return bail(tr("Viewer unavailable — downloading instead"));
      // isEvalSupported:false closes CVE-2024-4367 in this pdf.js build (a crafted
      // font in a PDF could otherwise run script on the portal's origin).
      // Range requests, no background prefetch: page 1 of a 4–5 MB catalog shows
      // after its own bytes arrive instead of after the whole file (≈20 s on
      // slow 4G). A load that is still making progress is never abandoned.
      task = lib.getDocument({ url: c.file, isEvalSupported: false, disableStream: true, disableAutoFetch: true });
      task.onProgress = function () { clearTimeout(giveUp); giveUp = setTimeout(giveUpNow, 20000); };
      task.promise.then(function (d) {
        if (settled) { try { d.destroy(); } catch (e) {} return; }
        settled = true; clearTimeout(giveUp);
        doc = d; ov.__doc = d; render();
      }).catch(function () { if (ov.isConnected) bail(tr("Couldn’t open the catalog — downloading instead")); });
    });
  }

  function renderStoreLocator() {
    var box = $("#store-locator"); if (!box) return;
    box.innerHTML =
      '<div class="locator-card">' +
        '<div class="locator-copy">' +
          '<div class="locator-eyebrow">' + tr("Retailers") + '</div>' +
          "<h2>" + tr("Get your store on our Store Locator") + "</h2>" +
          "<p>" + tr("Carry G Pen? Request to be added to our official store locator so customers can find your shop.") + "</p>" +
        "</div>" +
        '<a class="btn lg" href="#locator">' + icon("mapPin") + " " + tr("Request to be listed") + "</a>" +
      "</div>";
  }

  // Bottom-of-page entry box → opens the dedicated Additional Products page.
  function renderAdditionalEntry() {
    var box = $("#additional-entry"); if (!box) return;
    var bk = state.view, legacy = legacyProducts(bk);
    if (!legacy.length) { box.innerHTML = ""; return; }
    box.innerHTML =
      '<button class="additional-entry-card" id="additional-entry-btn">' +
        '<span class="ae-main">' +
          '<span class="ae-title">' + tr("Additional Products") + '</span>' +
          '<span class="ae-sub">' + tr("{n} older {brand} products we no longer sell — assets kept for partners who still need them.").replace("{n}", legacy.length).replace("{brand}", BRANDS[bk].name) + "</span>" +
        "</span>" +
        '<span class="ae-go">' + tr("View all →") + '</span>' +
      "</button>";
    $("#additional-entry-btn").addEventListener("click", function () { navToAdditional(bk); });
  }

  // Dedicated page listing a brand's legacy products.
  function openAdditional(bk) {
    rememberHome();
    if (!own(BRANDS, bk)) { renderHome(); return; }
    $("#home").style.display = "none"; siteH1(false);
    $("#detail").style.display = "none";
    $("#styleguide").style.display = "none";
    var hero = $("#hero"); if (hero) hero.style.display = "none";
    var browse = $("#browse"); if (browse) browse.style.display = "none";
    var ad = $("#additional");
    ad.style.display = "block";
    animateIn(ad);
    setTitle(tr("Additional " + BRANDS[bk].name + " Products"));
    window.scrollTo(0, 0);
    var legacy = legacyProducts(bk).slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    ad.innerHTML =
      '<button class="back" id="add-back">' + icon("arrowLeft") + " " + tr("Back to library") + "</button>" +
      '<div class="section-head"><h1>' + tr("Additional " + BRANDS[bk].name + " Products") + '</h1><span class="badge">' + legacy.length + " " + plural(legacy.length, "product", "products") + "</span></div>" +
      '<p class="additional-note">' + tr("Products we no longer sell — assets kept here for partners who still need them.") + "</p>" +
      '<div class="grid">' + legacy.map(function (p) { return cardHTML(p, "grid", 2); }).join("") + "</div>";
    $("#add-back").addEventListener("click", function () { navHome(true); });
    bindCards(ad);
  }
  function navToAdditional(bk) {
    openAdditional(bk);
    focusView($("#additional"));
    var h = "#additional/" + bk;
    if (viewHash() !== h) setAddress(h);
    markRouted();
  }

  // ---- marketing materials order page --------------------------------------
  // All orderable in-store materials: brand-level generics + any per-product
  // "In-Store Marketing" pieces.
  function availableMaterials() {
    var out = [];
    (window.PORTAL_INSTORE_GENERAL || []).forEach(function (x) {
      out.push({ name: x.name, dim: x.dim || null, sku: x.sku || null, thumb: x.thumb, url: x.file || x.url || null });
    });
    var seen = {};
    PRODUCTS.forEach(function (p) {
      if (p.isLogo) return;
      instoreOwn(p).forEach(function (x) {
        if (seen[x.name]) return;    // shared pieces (e.g. Retro window cling) listed once
        seen[x.name] = true;
        var lbl = instoreLabel(x);
        out.push({
          name: lbl ? lbl.name : x.name + " — " + p.name,
          dim: lbl ? lbl.dim : (x.dim || null),
          sku: (lbl && lbl.sku) || x.sku || null,
          thumb: x.thumb, url: x.file || x.url || null
        });
      });
    });
    return out;
  }
  function openMaterials() {
    rememberHome();
    $("#home").style.display = "none"; siteH1(false);
    $("#detail").style.display = "none";
    $("#styleguide").style.display = "none";
    $("#additional").style.display = "none";
    var hero = $("#hero"); if (hero) hero.style.display = "none";
    var browse = $("#browse"); if (browse) browse.style.display = "none";
    var pg = $("#materials-page");
    pg.style.display = "block";
    animateIn(pg);
    setTitle(tr("Order Marketing Materials"));
    window.scrollTo(0, 0);

    var mats = availableMaterials();
    var head = '<button class="back" id="mat-back">' + icon("arrowLeft") + " " + tr("Back to library") + "</button>" +
      '<div class="section-head"><h1>' + tr("In-Store Marketing Materials") + '</h1>' +
        (mats.length ? '<span class="badge">' + mats.length + " " + trn("available", mats.length) + "</span>" : "") + "</div>";

    if (!mats.length) {
      pg.innerHTML = head +
        '<div class="instore-empty"><p>' + tr("Orderable in-store marketing materials will be listed here soon. In the meantime, reach out and we’ll let you know what’s available.") + '</p>' +
        '<a class="btn ghost sm" href="mailto:' + CFG.orderEmail + "?subject=" + encodeURIComponent("Marketing Material Request") + '">' + icon("mail") + " " + tr("Contact us") + "</a></div>";
      $("#mat-back").addEventListener("click", function () { navHome(true); });
      return;
    }

    var lbItems = [];   // enlargeable previews (materials that have a real image)
    var rows = mats.map(function (m, i) {
      var thumb;
      if (m.thumb) {
        var li = lbItems.length;
        // Enlarge with the FULL-RES image (thumb is now a downscaled grid preview).
        // Dropbox links can't be shown inline, so those fall back to the thumb.
        var full = (m.url && /^assets\//.test(m.url)) ? m.url : m.thumb;
        var local = (m.url && /^assets\//.test(m.url)) ? m.url : null;
        var ext = ((local || "").match(/\.(png|jpe?g|pdf)$/i) || ["", ""])[1].toLowerCase();
        // A same-origin file downloads (with a real filename); a Dropbox one opens its page.
        lbItems.push({ src: full, name: m.name + (ext ? "." + ext : ""), url: m.url || m.thumb, file: local });
        thumb = '<button type="button" class="mat-thumb mat-thumb-zoom" data-lbi="' + li + '" title="' + tr("Click preview to enlarge") + '" aria-label="' + tr("Enlarge") + " " + m.name.replace(/"/g, "") + '">' +
          '<img src="' + m.thumb + '" alt="' + m.name.replace(/"/g, "") + '" loading="lazy" decoding="async"/>' +
          '<span class="mat-zoom-badge">' + icon("search") + "</span></button>";
      } else {
        thumb = '<div class="mat-thumb">' + window.__icon("photo") + "</div>";
      }
      return '<div class="mat-row" data-matname="' + escapeHTML(m.name) + '">' + thumb +
        '<div class="mat-info"><div class="mat-name">' + escapeHTML(m.name) + "</div>" +
          (m.dim || m.sku ? '<div class="mat-dim">' + [m.dim ? tr(m.dim) : "", m.sku ? tr("SKU") + " " + m.sku : ""].filter(Boolean).join(" · ") + "</div>" : "") + "</div>" +
        '<div class="mat-qty"><button type="button" class="mat-step" data-step="-1" aria-label="' + escapeHTML(tr("Decrease") + ": " + m.name) + '">–</button>' +
          '<input type="number" min="0" step="1" inputmode="numeric" value="0" name="qty-' + (i + 1) + '" data-mat="' + i + '" aria-label="' + tr("Quantity for") + " " + m.name.replace(/"/g, "") + '"/>' +
          '<button type="button" class="mat-step" data-step="1" aria-label="' + escapeHTML(tr("Increase") + ": " + m.name) + '">+</button></div>' +
      "</div>";
    }).join("");

    pg.innerHTML = head +
      '<p class="mat-lead">' + icon("info") + " " + tr("Set a quantity for each item, add your store details, then send your request.") +
        (lbItems.length ? " " + tr("Select a preview to enlarge it.") : "") + "</p>" +
      '<form class="mat-layout" id="mat-form" novalidate aria-labelledby="mat-side-h">' +
        '<div class="mat-list">' + rows + "</div>" +
        '<aside class="mat-side">' +
          '<div class="mat-side-h" id="mat-side-h">' + tr("Your details") + '</div>' +
          '<div class="mat-fields">' +
            '<label class="mat-field"><span>' + tr("Store Name") + '</span><input type="text" id="mat-store-name" name="store" autocomplete="organization" required placeholder="' + tr("Store name") + '"/></label>' +
            '<label class="mat-field"><span>' + tr("Mailing Address") + '</span><input type="text" id="mat-store-address" name="address" autocomplete="street-address" required placeholder="' + tr("Street, City, Postal code") + '"/></label>' +
            '<label class="mat-field"><span>' + tr("Email Address") + '</span><input type="email" id="mat-store-email" name="email" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="email" inputmode="email" required placeholder="you@store.com"/></label>' +
          "</div>" +
          '<button type="submit" class="btn lg mat-order-btn" id="mat-order">' + icon("mail") + " " + tr("Order Materials") + '<span id="mat-count"></span></button>' +
          '<p class="mat-side-note">' + tr("You’ll confirm and send from your email app.") + '</p>' +
        "</aside>" +
      "</form>";

    // The order so far, kept while the visitor browses other products and across a
    // reload. Contact details stay in memory only: these are shared store computers.
    var fieldIds = ["mat-store-name", "mat-store-address", "mat-store-email"];
    $$("[data-mat]", pg).forEach(function (inp) {
      var q = own(matDraft.q, mats[+inp.getAttribute("data-mat")].name) && parseInt(matDraft.q[mats[+inp.getAttribute("data-mat")].name], 10);
      if (q > 0) inp.value = q;
    });
    fieldIds.forEach(function (id) {
      var el = $("#" + id);
      if (matDraft.f[id]) el.value = matDraft.f[id];
      el.addEventListener("input", function () { matDraft.f[id] = el.value; });
    });
    function updateMatCount() {
      var n = 0;
      matDraft.q = {};
      $$("[data-mat]", pg).forEach(function (inp) {
        var q = Math.max(0, parseInt(inp.value, 10) || 0); n += q;
        if (q) matDraft.q[mats[+inp.getAttribute("data-mat")].name] = q;
      });
      try { sessionStorage.setItem("portal_mat_q", JSON.stringify(matDraft.q)); } catch (e) {}
      var c = $("#mat-count"); if (c) c.textContent = n ? " · " + n : "";
    }
    $("#mat-back").addEventListener("click", function () { navHome(true); });
    $$(".mat-step", pg).forEach(function (b) {
      b.addEventListener("click", function () {
        var inp = b.parentNode.querySelector("input");
        inp.value = Math.max(0, (parseInt(inp.value, 10) || 0) + parseInt(b.getAttribute("data-step"), 10));
        updateMatCount();
      });
    });
    $$("[data-mat]", pg).forEach(function (inp) {
      inp.addEventListener("input", updateMatCount);
      // The field shows exactly what will be ordered: whole, non-negative numbers.
      inp.addEventListener("change", function () { inp.value = Math.max(0, parseInt(inp.value, 10) || 0); updateMatCount(); });
    });
    $$("[data-lbi]", pg).forEach(function (t) {
      t.addEventListener("click", function () { openLightbox(lbItems, +t.getAttribute("data-lbi")); });
    });
    // novalidate: our own checks and messages run, in the reader's language.
    $("#mat-form").addEventListener("submit", function (e) { e.preventDefault(); submitMaterialOrder(mats); });
    updateMatCount();
    // Arrived from a product page's "Order" tile: that piece is set to 1 and in view.
    if (pendingMat) {
      var row = $$(".mat-row", pg).filter(function (r) { return r.getAttribute("data-matname") === pendingMat; })[0];
      pendingMat = null;
      if (row) {
        var q = $("[data-mat]", row);
        if (q && !(parseInt(q.value, 10) > 0)) q.value = 1;
        updateMatCount();
        row.setAttribute("tabindex", "-1");
        row.focus({ preventScroll: true });
        row.classList.add("mat-row-hl");
        row.scrollIntoView({ block: "center", behavior: "instant" });
        setTimeout(function () { row.classList.remove("mat-row-hl"); }, 2400);
      }
    }
  }
  var matDraft = { q: {}, f: {} };   // quantities by piece name, contact fields by id
  try { matDraft.q = JSON.parse(sessionStorage.getItem("portal_mat_q")) || {}; } catch (e) {}
  var pendingMat = null;
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-matpick]");
    if (t) pendingMat = t.getAttribute("data-matpick");
  }, true);
  // Contact details on the two outbound forms are required in spirit — the phone
  // field is even labelled "(optional)", implying the rest are not — but nothing
  // enforced it, so an order could reach marketing@ with no store name, address
  // or email and simply could not be fulfilled. These guard that.
  function firstEmpty(ids) {
    for (var i = 0; i < ids.length; i++) { var el = $(ids[i]); if (el && !el.value.trim()) return el; }
    return null;
  }
  function validEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s); }
  // Bad fields get a red border and a line saying why, until typed in. The line sits
  // after the <label>, not in it, or it would become part of the field's name.
  var invN = 0;
  function markInvalid(el, msg) {
    el.setAttribute("aria-invalid", "true");
    var host = el.closest("label") || el, note = el.__note;
    if (!note || !note.isConnected) {
      note = el.__note = document.createElement("small");
      note.className = "field-err"; note.id = "field-err-" + (++invN);
      host.parentNode.insertBefore(note, host.nextSibling);
      el.setAttribute("aria-describedby", note.id);
    }
    note.textContent = tr(msg || "Required");
    if (!el.__inv) {
      el.__inv = true;
      el.addEventListener("input", function () {
        el.removeAttribute("aria-invalid"); el.removeAttribute("aria-describedby");
        if (el.__note) { el.__note.remove(); el.__note = null; }
      });
    }
  }
  function requireFields(ids, msg) {
    ids.forEach(function (id) { var el = $(id); if (el && !el.value.trim()) markInvalid(el); });
    var miss = firstEmpty(ids);
    if (miss) { toast(tr(msg), true); miss.focus(); return false; }
    return true;
  }
  function requireEmail(id) {
    var el = $(id);
    if (el && !validEmail(el.value.trim())) { markInvalid(el, "Enter a valid email address"); toast(tr("Enter a valid email address"), true); el.focus(); return false; }
    return true;
  }

  function submitMaterialOrder(mats) {
    var lines = [];
    $$("[data-mat]", $("#materials-page")).forEach(function (inp) {
      var q = parseInt(inp.value, 10) || 0;
      if (q > 0) { var mm = mats[+inp.getAttribute("data-mat")]; lines.push(mm.name + (mm.sku ? " (" + mm.sku + ")" : "") + " — Qty: " + q); }
    });
    if (!lines.length) { toast(tr("Set a quantity for at least one item first"), true); return; }
    // Physical materials get shipped — without a name, address and email the
    // order is unfulfillable, so block it here rather than mail a dead request.
    if (!requireFields(["#mat-store-name", "#mat-store-address", "#mat-store-email"],
      "Add your store name, mailing address and email so we can ship your order")) return;
    if (!requireEmail("#mat-store-email")) return;
    var v = function (id) { var el = $(id); return el ? el.value.trim() : ""; };
    var body = "Store Name: " + v("#mat-store-name") +
      "\nAddress: " + v("#mat-store-address") +
      "\nE-Mail Address: " + v("#mat-store-email") +
      "\n\nRequested Marketing Materials:\n" + lines.join("\n");
    window.location.href = "mailto:" + CFG.orderEmail + "?subject=" +
      encodeURIComponent("Marketing Material Request") + "&body=" + encodeURIComponent(body);
  }
  // ---- product training ------------------------------------------------------
  // Training and certification live on G Pen Training (training.gpen.com): videos,
  // lessons, the quiz, certificates and rewards. This portal only links each
  // product to its course there — see PORTAL_TRAINING_COURSES in assets.js.
  // A link into G Pen Training, carrying the visitor's language so they land in it
  // (the training site reads ?lang= on arrival, saves it and strips it). English is
  // left off: most visitors never chose it, and sending it would override a
  // language they had picked on the training site itself.
  function trainingSiteUrl(hashPath) {
    return (window.PORTAL_TRAINING_SITE || "https://training.gpen.com/") +
      (state.lang && state.lang !== "en" ? "?lang=" + state.lang : "") + (hashPath || "");
  }
  // The product's How to Use guide on help.gpen.com, in the reader's language
  // (that site honors ?lang= the same way this one does).
  function helpPageUrl(p) {
    var slug = p && (window.PORTAL_HELP_PAGES || {})[p.name];
    if (!slug) return null;
    return (window.PORTAL_HELP_SITE || "https://help.gpen.com/") + slug + "/" +
      (state.lang && state.lang !== "en" ? "?lang=" + state.lang : "");
  }
  function trainingCourseUrl(p) {
    var slug = p && (window.PORTAL_TRAINING_COURSES || {})[p.name];
    return slug ? trainingSiteUrl("#/course/" + slug) : null;
  }
  // Entry banner on the product page → that product's course on G Pen Training.
  // A real link (new tab), so it can be middle-clicked, copied and read by a
  // screen reader as leaving the site.
  function trainingEntryHTML(p) {
    var url = p.isLogo ? null : trainingCourseUrl(p);
    if (!url) return "";
    var title = tr("Become a {name} Product Specialist").replace("{name}", p.name);
    return '<a class="trn-entry" href="' + escapeHTML(url) + '" target="_blank" rel="noopener">' +
      '<span class="trn-entry-ic">' + icon("graduation") + "</span>" +
      '<span class="trn-entry-txt">' +
        '<span class="trn-entry-t">' + escapeHTML(title) + "</span>" +
        '<span class="trn-entry-s">' + tr("Take the course on G Pen Training — watch the videos, learn the product and pass a short quiz to get certified.") + "</span>" +
      "</span>" +
      '<span class="trn-entry-go">' + tr("Start training") + " " + icon("external") + "</span>" +
      '<span class="sr-only">' + tr("Opens G Pen Training in a new tab") + "</span>" +
    "</a>";
  }

  // ---- store locator request page ------------------------------------------
  // A retailer fills in one or more store locations and submits them all as a
  // single email to the PR team (CFG.locatorEmail).
  function storeBlockHTML(n) {
    return '<div class="loc-store" data-store>' +
        '<div class="loc-store-h">' +
          '<span class="loc-store-n">' + tr("Store") + ' <span class="loc-store-i">' + n + "</span></span>" +
          '<button type="button" class="loc-remove" data-remove title="' + tr("Remove this store") + '">' + icon("trash") + " " + tr("Remove") + "</button>" +
        "</div>" +
        '<div class="loc-fields">' +
          '<label class="mat-field loc-wide"><span>' + tr("Store Name") + '</span><input type="text" name="store-name" data-f="name" autocomplete="organization" required placeholder="' + tr("Store name") + '"/></label>' +
          '<label class="mat-field loc-wide"><span>' + tr("Address") + '</span><input type="text" name="store-address" data-f="address" autocomplete="street-address" required placeholder="' + tr("Street, City, Postal code") + '"/></label>' +
          '<div class="loc-row">' +
            '<label class="mat-field"><span>' + tr("Phone") + '</span><input type="tel" name="store-phone" data-f="phone" autocomplete="tel" placeholder="(555) 555-5555"/></label>' +
            '<label class="mat-field"><span>' + tr("Website") + '</span><input type="url" name="store-website" data-f="website" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="url" placeholder="yourstore.com"/></label>' +
          "</div>" +
        "</div>" +
      "</div>";
  }
  // What was typed in the locator form, kept in memory only (never stored: these are
  // contact details), so leaving the page and coming back does not wipe it.
  var locDraft = null;
  function openLocator() {
    var draft = locDraft;
    rememberHome();
    $("#home").style.display = "none"; siteH1(false);
    $("#detail").style.display = "none";
    $("#styleguide").style.display = "none";
    $("#additional").style.display = "none";
    $("#materials-page").style.display = "none";
    var hero = $("#hero"); if (hero) hero.style.display = "none";
    var browse = $("#browse"); if (browse) browse.style.display = "none";
    var pg = $("#locator-page");
    pg.style.display = "block";
    animateIn(pg);
    setTitle(tr("Store Locator Request"));
    window.scrollTo(0, 0);

    pg.innerHTML =
      '<button class="back" id="loc-back">' + icon("arrowLeft") + " " + tr("Back to library") + "</button>" +
      '<div class="section-head"><h1>' + tr("Store Locator Request") + '</h1></div>' +
      '<p class="mat-lead">' + icon("info") + "<span>" + tr("Add each store you'd like listed on our official locator, then send your request. Have more than one location? Use <strong>Add another store</strong> to include them all.") + "</span>" +
      "</p>" +
      '<form class="mat-layout" id="loc-form" novalidate aria-labelledby="loc-side-h">' +
        '<div class="loc-left">' +
          '<div class="loc-stores" id="loc-stores">' + storeBlockHTML(1) + "</div>" +
          '<button type="button" class="btn ghost loc-add" id="loc-add">' + icon("plus") + " " + tr("Add another store") + "</button>" +
        "</div>" +
        '<aside class="mat-side">' +
          '<div class="mat-side-h" id="loc-side-h">' + tr("Your contact info") + '</div>' +
          '<div class="mat-fields">' +
            '<label class="mat-field"><span>' + tr("Your Name") + '</span><input type="text" id="loc-contact-name" name="name" autocomplete="name" required placeholder="' + tr("Full name") + '"/></label>' +
            '<label class="mat-field"><span>' + tr("Email Address") + '</span><input type="email" id="loc-contact-email" name="email" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="email" inputmode="email" required placeholder="you@company.com"/></label>' +
            '<label class="mat-field"><span>' + tr("Phone") + ' <em>' + tr("(optional)") + '</em></span><input type="tel" id="loc-contact-phone" name="phone" autocomplete="tel" placeholder="(555) 555-5555"/></label>' +
          "</div>" +
          '<button type="submit" class="btn lg mat-order-btn" id="loc-submit">' + icon("mail") + " " + tr("Submit Request") + '<span id="loc-count"></span></button>' +
          '<p class="mat-side-note">' + tr("You’ll confirm and send from your email app.") + '</p>' +
        "</aside>" +
      "</form>";

    var stores = $("#loc-stores");
    function renumber() {
      $$(".loc-store", stores).forEach(function (s, i) {
        var n = s.querySelector(".loc-store-i"); if (n) n.textContent = i + 1;
      });
      var multi = $$(".loc-store", stores).length > 1;
      stores.classList.toggle("has-multi", multi);
      var c = $("#loc-count"); if (c) c.textContent = multi ? " · " + $$(".loc-store", stores).length + " " + trn("stores", $$(".loc-store", stores).length) : "";
    }
    function bindRemove(ctx) {
      $$("[data-remove]", ctx).forEach(function (b) {
        if (b.__bound) return; b.__bound = true;
        b.addEventListener("click", function () {
          if ($$(".loc-store", stores).length <= 1) { toast(tr("At least one store is required")); return; }
          var gone = b.closest(".loc-store"), next = gone.previousElementSibling || gone.nextElementSibling;
          gone.remove();
          renumber();
          locDraft = captureFormState();
          // Removing the focused button drops focus to <body>; land on the store
          // next to it instead.
          var f = next && next.querySelector("input");
          if (f) f.focus();
        });
      });
    }
    $("#loc-add").addEventListener("click", function () {
      stores.insertAdjacentHTML("beforeend", storeBlockHTML($$(".loc-store", stores).length + 1));
      bindRemove(stores);
      renumber();
      var last = stores.lastElementChild;
      if (last) { var f = last.querySelector("input"); if (f) f.focus(); }
      locDraft = captureFormState();
    });

    bindRemove(stores);
    renumber();
    $("#loc-back").addEventListener("click", function () { navHome(true); });
    $("#loc-form").addEventListener("submit", function (e) { e.preventDefault(); submitLocatorRequest(); });
    restoreFormState(draft);
    $(".mat-layout", pg).addEventListener("input", function () { locDraft = captureFormState(); });
  }
  function submitLocatorRequest() {
    var stores = $$("#loc-stores .loc-store");
    var blocks = [], valid = 0, bad = null;
    stores.forEach(function (s) {
      var field = function (f) { return s.querySelector('[data-f="' + f + '"]'); };
      var g = function (f) { var el = field(f); return el ? el.value.trim() : ""; };
      var name = g("name"), address = g("address"), phone = g("phone"), website = g("website");
      if (!(name || address || phone || website)) return;   // an untouched extra block is skipped, not sent empty
      // A listing needs a name and an address to be findable on the map.
      if (!name || !address) {
        ["name", "address"].forEach(function (f) { if (!g(f)) markInvalid(field(f)); });
        if (!bad) bad = !name ? field("name") : field("address");
        return;
      }
      valid++;
      blocks.push(
        "Store " + valid + ":" +
        "\n  Store Name: " + name +
        "\n  Address: " + address +
        "\n  Phone: " + phone +
        "\n  Website: " + website
      );
    });
    if (bad) { toast(tr("Add a name and address for each store"), true); bad.focus(); return; }
    if (!valid) {
      var first = $("#loc-stores .loc-store [data-f=\"name\"]");
      if (first) { markInvalid(first); first.focus(); }
      toast(tr("Add at least one store's details first"), true); return;
    }
    // Phone is explicitly "(optional)" in the UI; name + email are not, and without
    // them there is no way to reply about the listing request.
    if (!requireFields(["#loc-contact-name", "#loc-contact-email"],
      "Add your name and email so we can reply")) return;
    if (!requireEmail("#loc-contact-email")) return;
    var v = function (id) { var el = $(id); return el ? el.value.trim() : ""; };
    var body = "Store Locator Request" +
      "\n\nSubmitted by: " + v("#loc-contact-name") +
      "\nContact Email: " + v("#loc-contact-email") +
      "\nContact Phone: " + v("#loc-contact-phone") +
      "\n\n" + blocks.join("\n\n");
    window.location.href = "mailto:" + CFG.locatorEmail + "?subject=" +
      encodeURIComponent("Add to Store Locator") + "&body=" + encodeURIComponent(body);
  }
  function emptyState() {
    return '<p style="grid-column:1/-1;color:var(--stone);font-size:0.875rem;padding:30px 0;">' + tr("No assets match your filters.") + ' <a href="mailto:' + CFG.requestEmail + '" style="text-decoration:underline;">' + tr("Request one →") + "</a></p>";
  }

  function bindCards(ctx) {
    $$(".card", ctx).forEach(function (card) {
      var id = card.getAttribute("data-id");
      var p = PRODUCTS.filter(function (x) { return pid(x) === id; })[0];
      var act = $("[data-act]", card), link = $(".card-link", card);
      if (act) act.addEventListener("click", function () { downloadAll(p); });
      if (link) link.addEventListener("click", function (e) {
        if (!plainClick(e)) return;
        e.preventDefault();
        navTo(p);
      });
    });
  }

  // ---- rendering: detail ---------------------------------------------------
  function openDetail(p, initialFolder, initialFile) {
    $("#home").style.display = "none"; siteH1(false);
    $("#styleguide").style.display = "none";
    var dBrowse = $("#browse"); if (dBrowse) dBrowse.style.display = "none";
    var dHero = $("#hero"); if (dHero) dHero.style.display = "none";
    $("#additional").style.display = "none";
    // navTo() skips route(), so this is the only place these get
    // hidden on the way here — otherwise an order or locator page opened just
    // before stays rendered under the product page.
    ["#materials-page", "#locator-page"].forEach(function (id) { var el = $(id); if (el) el.style.display = "none"; });
    var d = $("#detail");
    d.style.display = "block";
    animateIn(d);
    window.scrollTo(0, 0);

    // The In-Store Marketing folder also has its own section below the gallery. In
    // the gallery it's PNG-de-duplicated (no white-bg doubles) and pinned as the
    // last card.
    if ((p.folders[INSTORE_FOLDER] || []).length) p.folders[INSTORE_FOLDER] = instoreOwn(p);
    var folderNames = Object.keys(p.folders).filter(function (f) { return (p.folders[f] || []).length; });
    // Canonical folders keep their fixed order (Product Photos first, etc.); the
    // In-Store Marketing card is always pinned last. Other non-canonical folders
    // (e.g. legacy products' colorway folders) sort by size, largest first.
    folderNames.sort(function (a, b) {
      if (a === INSTORE_FOLDER) return 1;
      if (b === INSTORE_FOLDER) return -1;
      return (folderRank(a) - folderRank(b)) ||
        // A colorway's copy of a folder sits right after the base color's.
        ((variantColor(a) ? 1 : 0) - (variantColor(b) ? 1 : 0)) ||
        ((p.folders[b] || []).length - (p.folders[a] || []).length);
    });
    // Colorway switch (Hydout: Black / Khalifa Kush): "all", or one color's folders.
    var vWays = ((window.PORTAL_FOLDER_VARIANTS || {})[p.name] || []).length ? ((window.PORTAL_COLORWAYS || {})[p.name] || []) : [];
    // A search result in the other color's folder: the color picked earlier would hide it.
    if (initialFolder && vWays.length && (variantColor(initialFolder) || vWays[0].color) !== colorPick[p.name]) delete colorPick[p.name];
    var colorSel = vWays.some(function (w) { return w.color === colorPick[p.name]; }) ? colorPick[p.name] : "all";
    if (colorSel !== "all") folderNames = folderNames.filter(function (f) { return (variantColor(f) || vWays[0].color) === colorSel; });
    // Photo / video folders are cards; the Documents folder is "Sales assets".
    var cardFolders = folderNames.filter(function (f) { return !isSalesFolder(f); });
    var docFolders = folderNames.filter(isSalesFolder);
    // Every card starts collapsed on page load, shared links and reloads included.
    // Only an in-page jump to a folder (a file search result, "Browse all logo
    // files") opens it, or for a sales document scrolls to that section.
    var active = (initialFolder && cardFolders.indexOf(initialFolder) !== -1) ? initialFolder : null;
    var jumpTo = (initialFolder && folderNames.indexOf(initialFolder) !== -1) ? initialFolder : null;
    var selected = {};   // fileKey -> file object; persists while opening/closing folders
    // A language switch re-renders the page: put back the open folder and the
    // ticked files instead of collapsing everything under the reader.
    if (keepDetail && keepDetail.name === p.name) {
      if (cardFolders.indexOf(keepDetail.active) !== -1) active = keepDetail.active;
      selected = keepDetail.selected || {};
      var keptOs = keepDetail.osRegion;
    }
    keepDetail = null;
    // Sales Assets: each Documents folder's one-sheets as one card, USD first.
    var oneSheets = {}, osRegion = {};
    docFolders.forEach(function (f) {
      var g = groupOneSheets(p.folders[f]); if (!g) return;
      oneSheets[f] = g;
      osRegion[f] = keptOs && g.files[keptOs[f]] ? keptOs[f] : ONE_SHEET_REGIONS.filter(function (r) { return g.files[r]; })[0];
    });
    // Arriving from a search hit on one edition (e.g. the CAD sheet): show that one.
    if (initialFile && oneSheets[initialFolder]) {
      var hitRegion = oneSheetRegion(initialFile.name);
      if (oneSheets[initialFolder].files[hitRegion] === initialFile) osRegion[initialFolder] = hitRegion;
    }
    detailState = function () { return { name: p.name, active: active, selected: selected, osRegion: osRegion }; };
    // What a folder's Select all covers: for Sales Assets, the files on show plus
    // the one-sheet in the region picked (not the three hidden editions).
    function visibleFiles(f) {
      var g = oneSheets[f];
      return g ? g.rest.concat([g.files[osRegion[f]]]) : (p.folders[f] || []);
    }

    function selectedList() { return Object.keys(selected).map(function (k) { return selected[k]; }); }
    function toggle(folder, file, on) {
      var k = fileKey(folder, file);
      if (on) selected[k] = file; else delete selected[k];
    }
    // Reflect selection state into the DOM without a full re-render.
    function syncSelection() {
      var n = Object.keys(selected).length;
      var bar = $("#selbar");
      if (bar) { $("#sel-n").textContent = n; $("#sel-l").textContent = trn("selected", n); bar.classList.toggle("show", n > 0); }
      document.body.classList.toggle("has-selection", n > 0);
      $$(".folder-toolbar[data-folder]", d).forEach(function (tb) {
        var f = tb.getAttribute("data-folder"), ff = visibleFiles(f);
        var some = ff.some(function (x) { return selected[fileKey(f, x)]; });
        var all = ff.length > 0 && ff.every(function (x) { return selected[fileKey(f, x)]; });
        var sa = $(".sel-all", tb);
        if (sa) { sa.checked = all; sa.indeterminate = some && !all; }
      });
      $$(".gcell", d).forEach(function (cell) {
        var k = cell.getAttribute("data-key"), on = !!selected[k];
        cell.classList.toggle("sel", on);
        var cb = $(".gcheck", cell); if (cb) cb.checked = on;
      });
      $$(".onesheet", d).forEach(function (card) {
        var f = card.getAttribute("data-osfolder"), x = oneSheets[f].files[osRegion[f]];
        var on = !!selected[fileKey(f, x)];
        card.classList.toggle("sel", on);
        var cb = $(".os-check", card); if (cb) cb.checked = on;
      });
    }
    // The one-sheet card: preview, region picker (only the editions that exist),
    // Download PDF and Copy link for the picked region.
    function oneSheetHTML(f, title) {
      var g = oneSheets[f], r = osRegion[f], x = g.files[r];
      var regs = ONE_SHEET_REGIONS.filter(function (k) { return g.files[k]; });
      var nm = escapeHTML(fileLabel(x)), on = !!selected[fileKey(f, x)];
      return '<div class="onesheet' + (on ? " sel" : "") + '" data-osfolder="' + escapeHTML(f) + '">' +
        '<div class="onesheet-media">' +
          '<label class="gselect"><input type="checkbox" class="gcheck os-check"' + (on ? " checked" : "") + ' aria-label="' + tr("Select {name}").replace("{name}", nm) + '"/></label>' +
          '<button type="button" class="onesheet-prev" aria-label="' + tr("Enlarge {name}").replace("{name}", nm) + '">' +
            (x.thumb ? '<img src="' + escapeHTML(x.thumb) + '" alt="" decoding="async"/>' : icon("file")) +
            (x.format ? '<span class="gfmt">' + escapeHTML(x.format) + "</span>" : "") +
          "</button>" +
        "</div>" +
        '<div class="onesheet-info">' +
          '<h3 class="onesheet-title">' + tr("One Sheet") + "</h3>" +
          '<p class="onesheet-sub">' + escapeHTML(title) + "</p>" +
          '<div class="onesheet-regions" role="group" aria-label="' + tr("Region") + '">' +
            regs.map(function (k) {
              return '<button type="button" aria-pressed="' + (k === r) + '"' + (k === r ? ' class="on"' : "") + ' data-region="' + k + '">' + k + "</button>";
            }).join("") +
          "</div>" +
          '<div class="onesheet-acts">' +
            '<button type="button" class="btn sm" data-osdl>' + icon("download") + " " + tr(/pdf/i.test(x.format || "") ? "Download PDF" : "Download") + "</button>" +
            '<button type="button" class="btn ghost sm" data-oscopy>' + icon("link") + " " + tr("Copy link") + "</button>" +
          "</div>" +
          '<div class="onesheet-file">' + nm + "</div>" +
        "</div>" +
      "</div>";
    }
    function wireOneSheet(card, title) {
      var f = card.getAttribute("data-osfolder");
      var cur = function () { return oneSheets[f].files[osRegion[f]]; };
      $$("[data-region]", card).forEach(function (b) {
        b.addEventListener("click", function () {
          if (osRegion[f] === b.getAttribute("data-region")) return;
          // A ticked sheet stays ticked across the switch — as the new region's file,
          // so "Download selected" sends the edition on screen.
          var was = !!selected[fileKey(f, cur())];
          if (was) toggle(f, cur(), false);
          osRegion[f] = b.getAttribute("data-region");
          if (was) toggle(f, cur(), true);
          var tmp = document.createElement("div"); tmp.innerHTML = oneSheetHTML(f, title);
          var fresh = tmp.firstChild; card.parentNode.replaceChild(fresh, card);
          wireOneSheet(fresh, title); syncSelection();
          var same = $('[data-region="' + osRegion[f] + '"]', fresh); if (same) same.focus({ preventScroll: true });
        });
      });
      $(".os-check", card).addEventListener("change", function (e) { toggle(f, cur(), e.target.checked); syncSelection(); });
      $(".onesheet-prev", card).addEventListener("click", function () {
        var x = cur();
        openLightbox([{ src: x.thumb, name: fileLabel(x), url: x.url || "#", file: x.file || null, type: x.type, format: x.format }], 0);
      });
      $("[data-osdl]", card).addEventListener("click", function () {
        var x = cur();
        if (x.file) directDownload(x.file, fileLabel(x)); else downloadOne(x.url);
      });
      $("[data-oscopy]", card).addEventListener("click", function () {
        var x = cur();
        if (!x.url) { toast(tr("No link yet")); return; }
        copyText(x.url, tr("Link copied"));
      });
    }
    function countLabel(n) { return n + " " + plural(n, "file", "files"); }
    // Select all / Copy folder link / Download folder for one folder. The title
    // row is only needed where the folder isn't already named by its card.
    function folderToolsHTML(f, titled) {
      return '<div class="folder-toolbar" data-folder="' + escapeHTML(f) + '">' +
        (titled ? '<h3 class="folder-title">' + escapeHTML(typeLabel(f)) + '<span class="ft-count">' + countLabel(p.folders[f].length) + "</span></h3>" : "") +
        '<div class="gallery-toolbar">' +
          '<label class="selectall"><input type="checkbox" class="sel-all"/> ' + tr("Select all") + '</label>' +
          '<button class="btn ghost sm" data-copyfolder>' + icon("link") + " " + tr("Copy folder link") + "</button>" +
          '<button class="btn ghost sm" data-dlfolder>' + icon("download") + " " + tr("Download folder") + "</button>" +
        "</div>" +
      "</div>";
    }
    function wireTools(scope) {
      $$(".folder-toolbar[data-folder]", scope).forEach(function (tb) {
        var f = tb.getAttribute("data-folder");
        $(".sel-all", tb).addEventListener("change", function (e) {
          var on = e.target.checked;
          visibleFiles(f).forEach(function (x) { toggle(f, x, on); });
          syncSelection();
        });
        $("[data-copyfolder]", tb).addEventListener("click", function () { copyFolderLink(p, f); });
        $("[data-dlfolder]", tb).addEventListener("click", function () { downloadFolder(p, f); });
      });
    }
    function fillGallery(f, el, only) {
      renderGallery(p, f, selected, function (x, on) { toggle(f, x, on); }, syncSelection, el, only);
    }
    // Square folder cards, the first photo/video frame cropped to fill each one,
    // in three labeled groups. The open folder's files sit in a full-width panel
    // placed straight after its card's row, inside that card's group.
    // The card's image: a hand-picked file (PORTAL_FOLDER_COVERS), else the first
    // file with a thumbnail. TV Screen Videos never leads with a how-to, cleaning
    // or tutorial video while the folder has another one.
    function folderCover(f) {
      var withThumb = (p.folders[f] || []).filter(function (x) { return x.thumb; });
      var pick = ((window.PORTAL_FOLDER_COVERS || {})[p.name] || {})[f];
      var chosen = pick && withThumb.filter(function (x) { return x.name === pick; })[0];
      if (chosen) return chosen;
      if (/tv screen/i.test(f)) {
        var promo = withThumb.filter(function (x) { return !/how.?to|tutorial|clean/i.test(x.name || ""); });
        if (promo.length) return promo[0];
      }
      // Illustrator/EPS/PDF renders are the least reliable previews (blank on
      // white artboards); a PNG/JPG/SVG of the same art is the better cover.
      var raster = withThumb.filter(function (x) { return !/^(AI|EPS|PDF)$/i.test(x.format || ""); });
      return raster[0] || withThumb[0];
    }
    function cardHTML(f) {
      var files = p.folders[f], on = f === active;
      var first = folderCover(f);
      // Folder names come from Dropbox — untrusted. getAttribute() decodes the
      // escaped data-folder, so the round-trip back to p.folders[...] matches.
      return '<button type="button" class="fcard' + (on ? " on" : "") + '" data-folder="' + escapeHTML(f) + '" aria-expanded="' + on + '"' + (on ? ' aria-controls="fpanel"' : "") + ">" +
        '<span class="fcard-img' + (first ? "" : " no-img") + '">' +
          (first ? '<img src="' + escapeHTML(first.thumb) + '" alt="" loading="lazy" decoding="async" onerror="window.__thumbRetry(this,\'card\')"/>' : "") +
          '<span class="fcard-fb">' + icon(folderIcon(f)) + "</span>" +
        "</span>" +
        '<span class="fcard-cap"><span class="fcard-tx"><span class="fcard-name">' + escapeHTML(colorSel !== "all" ? typeLabel(variantBase(f)) : typeLabel(f)) + '</span><span class="fcard-c">' + countLabel(files.length) + "</span></span>" +
          '<span class="fcard-chev">' + icon("chevronDown") + "</span></span>" +
      "</button>";
    }
    function cardsHTML() {
      return FOLDER_GROUPS.map(function (g, gi) {
        var fs = cardFolders.filter(function (f) { return folderGroup(f) === gi; });
        if (!fs.length) return "";
        // User Generated Content always closes the Videos group, after the brand's
        // own videos (legacy colorway folders included).
        var rank = function (f) { var b = variantBase(f), i = g.order.indexOf(b); return b === UGC_FOLDER ? 999 : i < 0 ? 99 : i; };
        fs.sort(function (a, b) { return rank(a) - rank(b); });   // stable: ties keep page order
        // A product whose folders all fall in one group (the Logos page) needs no group header.
        var groups = FOLDER_GROUPS.filter(function (gg, gj) { return cardFolders.some(function (x) { return folderGroup(x) === gj; }); }).length;
        return (groups > 1 ? '<div class="section-head sub fgroup-head"><h3>' + tr(g.label) + "</h3></div>" : "") +
          '<div class="fcards">' + fs.map(cardHTML).join("") +
          (fs.indexOf(active) !== -1 ? '<div class="fpanel" id="fpanel" role="region" aria-label="' + escapeHTML(typeLabel(active)) + '">' +
            folderToolsHTML(active, false) + '<div class="gallery" data-gallery></div></div>' : "") +
          "</div>";
      }).join("");
    }
    // Move the open panel to just after the last card on its card's row, so it
    // opens under the card at any column count (re-run on resize).
    function placePanel() {
      var panel = $("#fpanel", d), grid = panel && panel.parentNode, on = grid && $(".fcard.on", grid);
      if (!on) return;
      var last = on;
      $$(".fcard", grid).forEach(function (c) { if (c.offsetTop === on.offsetTop) last = c; });
      if (last.nextSibling !== panel) grid.insertBefore(panel, last.nextSibling);
    }
    placeOpenPanel = placePanel;
    function renderCards() {
      var box = $("#pv-assets", d); if (!box) return;
      box.innerHTML = cardsHTML();
      if (active) { fillGallery(active, $("[data-gallery]", box)); wireTools(box); placePanel(); }
      $$(".fcard", box).forEach(function (c) {
        c.addEventListener("click", function (ev) {
          var f = c.getAttribute("data-folder");
          var opening = active !== f, before = c.getBoundingClientRect().top;
          active = opening ? f : null;
          // Keep the address bar on the plain product link: a page always opens
          // with every folder collapsed, so a folder in the URL would mislead.
          setAddress(productHash(p), true);
          markRouted();
          renderCards();
          // renderCards() rebuilt the grid (closing a panel ABOVE this card shifts it
          // up by thousands of px on a phone). Put the tapped card back where it was,
          // then, if it opened low on screen, bring it and its files into view.
          var same = $$(".fcard", box).filter(function (x) { return x.getAttribute("data-folder") === f; })[0];
          if (!same) return;
          var delta = same.getBoundingClientRect().top - before;
          if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
          var panel = opening && $("#fpanel", box);
          if (panel && panel.getBoundingClientRect().top > window.innerHeight * 0.7) same.scrollIntoView({ block: "start", behavior: "instant" });
          // Keyboard users land on the opened folder's controls, not back on the card.
          var sa = panel && ev.detail === 0 && $(".sel-all", panel);
          (sa || same).focus({ preventScroll: true });
          if (sa && sa.getBoundingClientRect().bottom > window.innerHeight) sa.scrollIntoView({ block: "nearest", behavior: "instant" });
        });
      });
      syncSelection();
    }

    function colorSwitchHTML() {
      if (!vWays.length) return "";
      var opts = [{ color: "all", label: tr("All colors") }].concat(vWays.map(function (w) { return { color: w.color, label: tr(w.color), hex: w.hex }; }));
      return '<div class="cwseg" role="group" aria-label="' + escapeHTML(tr("Colorway")) + '">' + opts.map(function (o) {
        var on = o.color === colorSel;
        return '<button type="button" class="cwseg-b' + (on ? " on" : "") + '" data-color="' + escapeHTML(o.color) + '" aria-pressed="' + on + '">' +
          (o.hex ? '<span class="cwseg-dot" style="--c:' + o.hex + '"></span>' : "") + escapeHTML(o.label) + "</button>";
      }).join("") + "</div>";
    }
    function render() {
      var pvTotal = cardFolders.reduce(function (s, f) { return s + p.folders[f].length; }, 0);
      var docTotal = docFolders.reduce(function (s, f) { return s + p.folders[f].length; }, 0);
      // Eyebrow shows the product type (falls back to category); the title is the
      // full brand-prefixed name (e.g. "G Pen Dash II"), without double-prefixing
      // names that already lead with the brand (e.g. "G Pen Logos").
      var typeLine = tr(p.type || p.category || BRANDS[p.brand].name);
      var fullName = p.name.indexOf(BRANDS[p.brand].name) === 0 ? p.name : BRANDS[p.brand].name + " " + p.name;
      setTitle(productTitle(p, fullName));

      // Videos = every video file in the folders plus the hand-listed how-tos
      // (counting only the how-tos read "2 videos" on a page with 46).
      var nVid = (p.videos || []).length;
      Object.keys(p.folders || {}).forEach(function (f) { (p.folders[f] || []).forEach(function (x) { if (x.type === "video") nVid++; }); });
      var stat = p.total + " " + plural(p.total, "asset", "assets") +
        (nVid ? " · " + nVid + " " + plural(nVid, "video", "videos") : "") +
        " · " + tr("updated") + " " + fmtDate(p.updated || p.added);
      d.innerHTML =
        '<button class="back" id="back-btn">' + icon("arrowLeft") + " " + tr("Back to library") + "</button>" +
        '<div class="detail-hero">' +
          (p.cover
            ? '<button type="button" class="detail-cover-lg clickable" id="hero-cover" aria-label="' + escapeHTML(tr("Enlarge {name}").replace("{name}", fullName)) + '">' + coverHTML(p, true) + "</button>"
            : '<div class="detail-cover-lg">' + coverHTML(p, true) + "</div>") +
          '<div class="detail-info">' +
            '<div class="detail-eyebrow">' + typeLine + "</div>" +
            "<h1>" + fullName + "</h1>" +
            '<div class="detail-stat">' + stat + "</div>" +
            (infoOf(p).description ? '<p class="detail-desc">' + infoOf(p).description + "</p>" : "") +
            '<div class="detail-actions">' +
              '<button class="btn" id="dl-all">' + icon("download") + " " + tr("Download all") + "</button>" +
              '<button class="btn ghost" id="copy-link">' + icon("link") + " " + tr("Copy link") + "</button>" +
            "</div>" +
            overviewFactsHTML(p) +
          "</div>" +
        "</div>" +
        trainingEntryHTML(p) +
        highlightsHTML(p) +
        fullDescHTML(p) +
        whatsInBoxHTML(p) +
        partsHTML(p) +
        // FAQs are built and ready (28 of them on the Micro II) but pulled from
        // the page at the owner's request, 2026-08-26. The renderer and the data
        // both stay put — restore by uncommenting this one line.
        // faqHTML(p) +
        // ---- Photo / video assets: one square card per folder, all collapsed ----
        '<div class="section-head" id="docs-head"><h2>' + tr(p.isLogo ? "Logo files" : "Photo / Video Assets") + '</h2><span class="badge">' + countLabel(pvTotal) + "</span></div>" +
        colorSwitchHTML() +
        (cardFolders.length ? '<div id="pv-assets"></div>'
          : '<div class="gallery"><div class="gallery-empty">' + icon("photo") + "<p>" + tr("Assets are coming soon — check back shortly.") + "</p></div></div>") +
        // ---- Sales assets: the Documents folder (manual, one-sheets), open ----
        (docTotal ? '<div class="section-head sales-head" id="sales-head"><h2>' + tr("Sales Assets") + '</h2><span class="badge">' + countLabel(docTotal) + "</span></div>" +
          docFolders.map(function (f) {
            var g = oneSheets[f], rest = g ? g.rest : p.folders[f];
            return '<div class="sales-folder">' + folderToolsHTML(f, docFolders.length > 1) +
              (g ? oneSheetHTML(f, fullName) : "") +
              (rest.length ? '<div class="gallery" data-docs="' + escapeHTML(f) + '"></div>' : "") + "</div>";
          }).join("") : "") +
        '<div class="selbar" id="selbar">' +
          '<span class="selcount" role="status" aria-live="polite"><strong id="sel-n">0</strong> <span id="sel-l">' + tr("selected") + '</span></span>' +
          '<span class="selacts">' +
            '<button class="btn ghost sm" id="sel-clear">' + tr("Clear") + '</button>' +
            '<button class="btn sm" id="sel-dl" aria-label="' + tr("Download selected") + '">' + icon("download") + ' <span class="sel-dl-l">' + tr("Download selected") + "</span></button>" +
          "</span>" +
        "</div>" +
        (CFG.usageNote ? '<div class="usage usage-foot">' + icon("info") + "<span>" + tr(CFG.usageNote) + "</span></div>" : "") +
        // ---- product info below the assets ----
        inStoreHTML(p) +
        packagingHTML(p) +
        colorwaysHTML(p) +
        skuHTML(p) +
        // Specs sit BELOW the SKU table by request: stores come to this page for
        // SKUs and pack quantities first, and the 20-row spec table pushed that
        // down the page. Only Micro II carries `specs` today, so this is where
        // any future product's spec table will land too.
        specsHTML(p) +
        videoHubHTML(p);

      $$("[data-docs]", d).forEach(function (g) {
        var f = g.getAttribute("data-docs");
        fillGallery(f, g, oneSheets[f] ? oneSheets[f].rest : null);
      });
      $$(".onesheet", d).forEach(function (card) { wireOneSheet(card, fullName); });
      $$(".sales-folder", d).forEach(wireTools);
      renderCards();
      // Colorway switch: re-render this page showing one color's folders (or all),
      // keeping the scroll position, the open folder and the ticked files.
      $$(".cwseg-b", d).forEach(function (b) {
        b.addEventListener("click", function () {
          var c = b.getAttribute("data-color");
          if (c === colorSel) return;
          colorPick[p.name] = c;
          var y = window.pageYOffset;
          keepDetail = detailState();
          route();
          if (y) window.scrollTo(0, y);
          var nb = $$(".cwseg-b", $("#detail")).filter(function (x) { return x.getAttribute("data-color") === c; })[0];
          if (nb) nb.focus({ preventScroll: true });
        });
      });
      $$("[data-play]", d).forEach(function (el) {
        el.addEventListener("click", function () {
          openVideoModal(el.getAttribute("data-play"), el.getAttribute("data-title"), el.getAttribute("data-dl"), el.getAttribute("data-dlname"), el.getAttribute("data-share"));
        });
      });
      $$("[data-vdl]", d).forEach(function (b) {
        b.addEventListener("click", function (e) { e.stopPropagation(); directDownload(b.getAttribute("data-vdl"), b.getAttribute("data-vname")); });
      });
      $$("[data-soon]", d).forEach(function (b) {
        b.addEventListener("click", function (e) { e.stopPropagation(); toast(tr("Downloadable file coming soon — Dropbox link on the way")); });
      });
      // POP-display / packaging image → enlarge in the lightbox.
      $$("[data-lbimg]", d).forEach(function (b) {
        b.addEventListener("click", function () {
          var u = b.getAttribute("data-lbimg"), dl = b.getAttribute("data-lbdl") || u;
          openLightbox([{ src: u, name: b.getAttribute("data-lbname"), url: b.getAttribute("data-lbshare") || dl, file: dl }], 0);
        });
      });
      $$("[data-pkgdl]", d).forEach(function (b) {
        b.addEventListener("click", function (e) { e.stopPropagation(); directDownload(b.getAttribute("data-pkgdl"), b.getAttribute("data-pkgname")); });
      });
      $("#back-btn").addEventListener("click", function () { navHome(true); });
      var heroCover = $("#hero-cover");
      if (heroCover) heroCover.addEventListener("click", function () {
        // Our own cover image can be saved; one on Shopify's CDN can only be opened.
        var ext = /^assets\//.test(p.cover) && (p.cover.match(/\.\w+(?=$|\?)/) || [])[0];
        openLightbox([{ src: p.cover, name: fullName + (ext || ""), url: p.cover, file: ext ? p.cover : null }], 0);
      });
      $("#dl-all").addEventListener("click", function () { downloadAll(p); });
      $("#copy-link").addEventListener("click", function () {
        var url = location.origin + (isUnlisted(p) ? "/" + langQS() + productHash(p) : productPath(p) + langQS());
        copyText(url, tr("Link copied"));
      });
      var copyDesc = $("#copy-desc");
      if (copyDesc) copyDesc.addEventListener("click", function () {
        // infoOf, not p.info — a store reading the portal in Spanish must copy the
        // SPANISH menu copy, which is the whole point of the button.
        copyText(proseFor(infoOf(p)).join("\n\n"), tr("Description copied"));
      });
      $("#sel-clear").addEventListener("click", function (ev) {
        selected = {}; syncSelection();
        // The bar hides itself; a keyboard user goes back to the folder's controls.
        var sa = ev.detail === 0 && ($("#fpanel .sel-all") || $(".sel-all"));
        if (sa) sa.focus({ preventScroll: true });
      });
      $("#sel-dl").addEventListener("click", function () {
        var sel = selectedList();
        // Which folder(s) the selection came from (fileKey is "folder::name.ext").
        var from = {};
        Object.keys(selected).forEach(function (k) { from[k.slice(0, k.indexOf("::"))] = 1; });
        var one = Object.keys(from).length === 1 ? Object.keys(from)[0] : null;
        var whole = one ? (p.folders[one] || []) : [];
        // "Select all → Download selected" on an all-Dropbox folder: one folder .zip
        // is far more reliable than N hidden-iframe pulls (browsers gate those after
        // the first). Route the whole-folder case to the zip when we have the link.
        var allRemote = sel.length && sel.every(function (f) { return f.url && f.url.indexOf("dropbox.com") !== -1; });
        // Match on IDENTITY, not just count, so only a selection that is exactly
        // this one folder gets the folder's zip.
        var key = function (f) { return f.url || f.file || f.name; };
        var here = {}; whole.forEach(function (f) { here[key(f)] = 1; });
        var sameFolder = sel.length === whole.length && sel.every(function (f) { return here[key(f)]; });
        if (one && allRemote && whole.length && sameFolder && p.folderLinks && p.folderLinks[one]) {
          downloadFolder(p, one); return;
        }
        downloadFiles(sel, (one ? typeLabel(one) : fullName) + " · " + sel.length + " " + trn("selected", sel.length));
      });
      syncSelection();
      // Deep link: bring the requested folder into view once it's rendered.
      if (jumpTo) {
        var target = isSalesFolder(jumpTo) ? $("#sales-head", d) : $("#fpanel", d);
        // More than one sales folder (Hydout's black and Khalifa Kush): go to the right one.
        var sales = isSalesFolder(jumpTo) ? $$(".sales-folder", d) : [];
        if (sales.length > 1) target = sales.filter(function (s) {
          return $$("[data-folder]", s).some(function (x) { return x.getAttribute("data-folder") === jumpTo; });
        })[0] || target;
        if (target) target.scrollIntoView({ block: "start" });
        // From a search result: go to the file that was picked and mark it.
        var pick = initialFile && fileKey(jumpTo, initialFile);
        var cell = pick && $$(".gcell", d).filter(function (c) { return c.getAttribute("data-key") === pick; })[0];
        if (cell) {
          cell.classList.add("gcell-hl");
          cell.scrollIntoView({ block: "center", behavior: "instant" });
          setTimeout(function () { cell.classList.remove("gcell-hl"); }, 3000);
        }
        jumpTo = null;
      }
    }
    render();
  }

  // The product page's open folder panel, re-placed under its card's row when
  // the column count changes.
  var placeOpenPanel = null;
  // The open product page's folder + ticked files (set by openDetail), carried
  // across a language switch's re-render via keepDetail.
  var detailState = null, keepDetail = null;
  var colorPick = {};   // product name -> colorway picked on its page (Hydout: Black / Khalifa Kush)
  // A thumbnail that fails once (a transient 503) gets one retry before the
  // file-type icon replaces it for good.
  window.__thumbRetry = function (img, kind) {
    if (!img.getAttribute("data-retried")) {
      img.setAttribute("data-retried", "1");
      var u = img.src;
      setTimeout(function () { img.src = u.split("?")[0] + "?r=" + (+new Date()); }, 1500);
      return;
    }
    if (kind === "card") { img.parentNode.classList.add("no-img"); img.remove(); }
    else img.parentNode.innerHTML = window.__icon(img.getAttribute("data-icon") || "file");
  };
  window.addEventListener("resize", function () { if (placeOpenPanel) placeOpenPanel(); });
  // Packaging visuals: retail outer box + (for POP products) the POP display.
  // The materials to show for a product: its own "In-Store Marketing" folder if it
  // has any, otherwise the generic brand-level pieces as placeholders.
  function inStoreItems(p) {
    // Product pages show the product's own synced "In Store Marketing Materials"
    // folder (PNG-deduped). No generic/tagged fallback — those live in the
    // brand-level section and would otherwise double up the synced pieces.
    return { items: instoreOwn(p), generic: false };
  }
  // In-store printed marketing materials for this product — a dedicated section
  // under Digital Assets.
  function inStoreHTML(p) {
    if (p.isLogo) return "";
    var r = inStoreItems(p), items = r.items;
    // Discontinued products won't get new printed pieces — don't promise them.
    if (!items.length && !isCurrentName(p.brand, p.name)) return "";
    var head = '<div class="section-head"><h2>' + tr("In-Store Marketing Materials") + '</h2>' +
      (items.length ? '<span class="badge">' + items.length + " " + plural(items.length, "item", "items") + "</span>" : "") + "</div>";
    if (!items.length) {
      return head + '<div class="instore-empty">' +
        "<p>" + tr("Printed in-store materials (posters, shelf talkers, displays) for this product will appear here as they’re added.") + "</p>" +
        '<a class="btn ghost sm" href="mailto:' + CFG.orderEmail + "?subject=" +
          encodeURIComponent("In-store material request — " + p.name) + '">' + icon("mail") + " " + tr("Request materials") + "</a>" +
      "</div>";
    }
    var prodName = p.name.indexOf(BRANDS[p.brand].name) === 0 ? p.name : BRANDS[p.brand].name + " " + p.name;
    var note = '<p class="pkg-note">' + tr("{brand}-specific in-store materials.").replace("{brand}", prodName) + "</p>";
    var tiles = items.map(function (x) {
      var media = x.thumb ? '<img src="' + x.thumb + '" alt="' + fileLabel(x).replace(/"/g, "") + '" loading="lazy" decoding="async"/>' : window.__icon("photo");
      var lbl = instoreLabel(x);
      var cap = lbl ? '<span class="instore-tile-cap"><span class="instore-tile-nm">' + escapeHTML(lbl.name) +
        "</span><span class=\"instore-tile-dim\">" + escapeHTML(lbl.dim || "") + (lbl.sku ? (lbl.dim ? " · " : "") + '<span class="nowrap">' + escapeHTML(tr("SKU") + " " + lbl.sku) + "</span>" : "") + "</span></span>" : "";
      return '<a class="instore-tile' + (lbl ? " has-cap" : "") + '" href="#materials" data-matpick="' + escapeHTML(lbl ? lbl.name : fileLabel(x)) + '" title="' + tr("Order") + " " + fileLabel(x).replace(/"/g, "") + '">' +
        '<span class="instore-tile-media">' + media + '<span class="instore-tile-order">' + icon("mail") + " " + tr("Order") + "</span></span>" +
        cap + "</a>";
    }).join("");
    return head + note + '<div class="instore-grid">' + tiles + "</div>" +
      '<div class="instore-order"><a class="btn" href="#materials">' + icon("mail") + " " + tr("Order marketing materials") + "</a></div>";
  }

  function pkgCard(label, url, dlUrl, prod) {
    if (!url) return "";   // no placeholder — only show packaging cards that have an image
    // Dropbox file links → raw for inline display, dl=1 for download. dlUrl lets
    // us show a same-origin thumbnail but download the full-res Dropbox file.
    var dbox = /dropbox\.com/.test(url);
    var src = dbox ? dropboxRaw(url) : url;
    var dsrc = dlUrl || url;
    var dl = /dropbox\.com/.test(dsrc) ? dropboxZipUrl(dsrc) : dsrc;
    var name = ((prod ? prod + " - " : "") + label).replace(/[^\w.-]+/g, "_") + (/\.png/i.test(dsrc) ? ".png" : /\.jpe?g/i.test(dsrc) ? ".jpg" : "");
    var share = /dropbox\.com/.test(dsrc) ? escapeHTML(dsrc) : "";
    var L = escapeHTML(label);
    src = escapeHTML(src); dl = escapeHTML(dl);
    return '<div class="pkg-card">' +
      '<button class="pkg-media pkg-zoom" data-lbimg="' + src + '" data-lbname="' + escapeHTML(name) + '" data-lbdl="' + dl + '"' + (share ? ' data-lbshare="' + share + '"' : "") + ' title="' + tr("Click preview to enlarge") + '">' +
        '<img src="' + src + '" alt="' + L + '" loading="lazy" decoding="async"/></button>' +
      '<div class="pkg-label"><span>' + L + "</span>" +
        '<button class="pkg-dl" data-pkgdl="' + dl + '" data-pkgname="' + escapeHTML(name) + '" title="' + escapeHTML(tr("Download") + " " + label) + '">' + icon("download") + "</button>" +
      "</div></div>";
  }
  function packagingHTML(p) {
    var pk = function (label, url, dl) { return pkgCard(label, url, dl, p.name); };   // downloads named for the product
    if (p.isLogo) return "";
    var info = infoOf(p);
    // Auto-detect the single-box shot vs the POP-display shot from the product's
    // own "Packaging" Dropbox folder by filename. "POP" or "Display" in the name
    // ("Retro Purple Dash II Display Transparent Front") → the display;
    // everything else → the single retail box. Prefer transparent renders, and the
    // 3/4 hero angle for the box.
    var pkgFolder = (p.folders && p.folders["Packaging"]) || [];
    var imgs = pkgFolder.filter(function (f) { return f.thumb; });
    var isPop = function (f) { return /pop|display/i.test(f.name); };
    function pick(wantPop) {
      var pool = imgs.filter(function (f) { return wantPop === isPop(f); });
      pool.sort(function (a, b) {
        function s(f) {
          var n = 0, nm = f.name;
          if (/3-?4/i.test(nm)) n += 3;          // 3/4 hero angle — strongest signal
          if (/front/i.test(nm)) n += 2;
          if (/transparent/i.test(nm)) n += 1;
          if (/\bside\b|-side/i.test(nm)) n -= 2; // side angles are secondary
          if (/\bcopy\b|-copy|_copy/i.test(nm)) n -= 3; // working duplicates, never the hero
          return n;
        }
        return s(b) - s(a);
      });
      return pool[0];
    }
    var boxFile = pick(false), popFile = pick(true);
    // Card image: explicit material override (info.boxImg/popImg) wins; else the
    // synced file — thumbnail for display, full-res Dropbox file for download.
    function boxCard(label, override, overrideDl, file) {
      if (override) return pk(label, override, overrideDl);
      if (file) return pk(label, file.thumb, file.url);
      return "";
    }
    // Multi-colour collections (Retro) list one retail box per colourway.
    function colorBoxCards() {
      var COLORS = [["Red", /red/i], ["Blue", /blue/i], ["Green", /green/i], ["Pink", /pink|pin/i], ["Purple", /purple|pueple/i]];
      var nonpop = imgs.filter(function (f) { return !isPop(f); });
      function s(f) { var n = 0, nm = f.name; if (/3-?4/i.test(nm)) n += 3; if (/front/i.test(nm)) n += 2; if (/transparent/i.test(nm)) n += 1; if (/\bside\b|-side/i.test(nm)) n -= 2; return n; }
      var out = "";
      COLORS.forEach(function (cp) {
        var pool = nonpop.filter(function (f) { return cp[1].test(f.name); });
        pool.sort(function (a, b) { return s(b) - s(a); });
        // Name the color as the collection does ("Neon Green", not "Green").
        var way = ((window.PORTAL_COLORWAYS || {})[p.name] || []).filter(function (w) { return cp[1].test(w.color); })[0];
        if (pool[0]) out += pk(tr("Single Retail Packaging") + " — " + tr(way ? way.color : cp[0]), pool[0].thumb, pool[0].url);
      });
      return out;
    }
    var popLabel = (info.innerPack && info.innerPack !== "N/A")
      ? tr("{n}-Pack Retail POP Display").replace("{n}", info.innerPack) : tr("Retail POP display");
    var cards, note;
    var colorCards = /retro/i.test(p.name) ? colorBoxCards() : "";
    // Collections where each colorway ships in its own POP display (popSku on the
    // colorway cards, e.g. Dash II Retro): one display card per color.
    var ways = (window.PORTAL_COLORWAYS || {})[p.name] || [];
    var colorPops = "";
    if (ways.some(function (w) { return w.popSku; })) {
      ways.forEach(function (w) {
        var word = new RegExp(String(w.color).split(" ").pop(), "i");
        var pool = imgs.filter(function (f) { return isPop(f) && word.test(f.name); });
        pool.sort(function (a, b) { return (/front/i.test(b.name) ? 1 : 0) - (/front/i.test(a.name) ? 1 : 0); });
        if (pool[0]) colorPops += pk(popLabel + " — " + tr(w.color), pool[0].thumb, pool[0].url);
      });
    }
    // Colorway folders (Hydout: Khalifa Kush): the base color's box and POP from
    // the product's own Packaging / POP library, each colorway's from its own
    // synced folders, named by file in info.variantPkg.
    var vCols = (window.PORTAL_FOLDER_VARIANTS || {})[p.name] || [];
    if (vCols.length && ways.length) {
      var findV = function (c, want) {
        if (!want) return null;
        var hit = null, t = String(want).toLowerCase();
        Object.keys(p.folders || {}).forEach(function (f) {
          if (variantColor(f) !== c) return;
          (p.folders[f] || []).forEach(function (x) { if (!hit && x.thumb && String(x.name).toLowerCase() === t) hit = x; });
        });
        return hit;
      };
      var srp = tr("Single Retail Packaging"), baseC = tr(ways[0].color);
      var vBox = "", vPop = "";
      vCols.forEach(function (c) {
        var want = (info.variantPkg || {})[c] || {};
        var b = findV(c, want.boxFile), q = findV(c, want.popFile);
        if (b) vBox += pk(srp + " — " + tr(c), b.thumb, b.url);
        if (q) vPop += pk(popLabel + " — " + tr(c), q.thumb, q.url);
      });
      cards = boxCard(srp + " — " + baseC, info.boxImg, info.boxImgDl, boxFile) + vBox +
        boxCard(popLabel + " — " + baseC, info.popImg, info.popImgDl, popFile) + vPop +
        pk(tr("Master carton"), info.cartonImg);
      note = tr("Each colorway ships in its own retail-ready POP display — see SKU details for inner-pack &amp; master-carton quantities.");
    } else if (colorPops) {
      cards = colorCards + colorPops + pk(tr("Master carton"), info.cartonImg);
      note = tr("Each colorway ships in its own retail-ready POP display — see SKU details for inner-pack &amp; master-carton quantities.");
    } else if (colorCards) {
      // Retro collection: one retail box per colourway, then the collection POP display.
      cards = colorCards + boxCard(popLabel, info.popImg, info.popImgDl, popFile) +
        pk(tr("Master carton"), info.cartonImg);
      note = tr("Ships in a retail-ready POP display — one retail box shown per colorway. See SKU details for inner-pack &amp; master-carton quantities.");
    } else if (info.pop) {
      // Ships in a retail-ready POP display. Label the POP card with its pack count.
      cards = boxCard(tr("Single Retail Packaging"), info.boxImg, info.boxImgDl, boxFile) +
        boxCard(popLabel, info.popImg, info.popImgDl, popFile) +
        pk(tr("Master carton"), info.cartonImg);
      note = tr("Ships in a retail-ready POP display — see SKU details for inner-pack &amp; master-carton quantities.");
    } else {
      // Ships in single retail boxes — no POP display for this product.
      cards = boxCard(tr("Single Retail Packaging"), info.boxImg, info.boxImgDl, boxFile) + pk(tr("Master carton"), info.cartonImg);
      note = tr("Ships in single retail boxes — no POP display. See SKU details for master-carton quantities.");
    }
    return '<div class="section-head"><h2>' + tr("Packaging") + '</h2>' + (info.pop ? '<span class="badge">' + tr("Ships in POP display") + '</span>' : "") + "</div>" +
      (cards ? '<div class="pkg-grid">' + cards + "</div>" : "") +
      '<p class="pkg-note">' + note + "</p>";
  }

  // Collection Colorways — per-colour SKU/UPC/name for the multi-colour Retro
  // collections, in a fun, colour-coded card grid.
  function colorwaysHTML(p) {
    var ways = (window.PORTAL_COLORWAYS || {})[p.name];
    if (!ways || !ways.length) return "";
    var cards = ways.map(function (w) {
      var code = function (l, v) {
        return '<div class="cway-code"><span class="cway-cl">' + l + "</span>" +
          '<span class="cway-cv">' + (v || "—") + "</span></div>";
      };
      return '<div class="cway-card" style="--c:' + w.hex + '">' +
        '<div class="cway-top"><span class="cway-dot"></span><span class="cway-color">' + tr(w.color) + "</span></div>" +
        '<div class="cway-name">' + escapeHTML(w.name) + "</div>" +
        '<div class="cway-codes">' + code("SKU", w.sku) + code("UPC", w.upc) +
          (w.popSku ? code(tr("POP SKU"), w.popSku) : "") +
          (w.popUpc ? code(tr("POP UPC"), w.popUpc) : "") + "</div>" +
        (w.productUrl ? '<a class="cway-link" href="' + escapeHTML(w.productUrl) + '" target="_blank" rel="noopener noreferrer">' + icon("link") + " " + tr("View on site") + "</a>" : "") +
      "</div>";
    }).join("");
    return '<div class="section-head cways-head"><h2>' + tr(/collection/i.test(p.name) ? "Collection Colorways" : "Colorways") + '</h2>' +
      '<span class="badge">' + tr("{n} colors").replace("{n}", ways.length) + "</span></div>" +
      '<div class="cways">' + cards + "</div>";
  }

  // SKU details: identifiers + the pack/case breakdown for stores & ops.
  // Measurements from the (English) ops data, in the reader's number format:
  // "59.5 g" → "59,5 g", "1,250mAh" → "1.250mAh" (fr: "1 250mAh"). Only numbers
  // attached to a unit or "×" change — SKUs, UPCs and HTS codes are left alone.
  function localNum(v) {
    if (v == null || v === "") return v;
    v = String(v);
    if (v === "N/A") return tr("N/A");
    if (state.lang === "en") return v;
    var th = state.lang === "fr" ? "\u00a0" : ".";
    return v
      .replace(/(\d),(\d{3})(?=\s?mAh\b)/g, "$1\u0001$2")
      .replace(/(\d)\.(\d+)(?=\s?(?:mm|cm|kg|g|lbs?|oz|in|V|W|Ω|°|×|x\b|\s?\/))/g, "$1,$2")
      .replace(/\u0001/g, th);
  }
  function skuHTML(p) {
    if (p.isLogo) return "";
    var info = infoOf(p);
    // Every product shows the full SKU/packaging field set (like Dash II) so
    // it's clear what still needs filling in — blanks render as a muted "—".
    var missing = 0;
    function row(label, val) {
      var v = val ? '<span class="sku-v">' + val + "</span>" : (missing++, '<span class="sku-v sku-tbd">—</span>');
      return '<div class="sku-row"><span class="sku-l">' + tr(label) + "</span>" + v + "</div>";
    }
    // Multi-colour collections list per-colour SKU/UPC in the Colorways section,
    // so the collection-level Product SKU/UPC rows are omitted here to avoid
    // duplicating the POP-display codes.
    var colorways = (window.PORTAL_COLORWAYS && window.PORTAL_COLORWAYS[p.name]) || null;
    var multiColor = !!colorways;
    // Each colorway in its own POP display (Dash II Retro): those codes are on the
    // colorway cards, so there's no collection-level POP SKU/UPC to show here.
    var popPerColor = !!(colorways && colorways.some(function (w) { return w.popSku; }));
    // For multi-colour collections, annotate the POP-display count with its
    // colourway breakdown, e.g. "20 (4 × 5 colorways)".
    var perPop = info.innerPack;
    if (colorways && colorways.length && !popPerColor && info.innerPack && info.innerPack !== "N/A") {
      var nUnits = parseInt(info.innerPack, 10), nCol = colorways.length;
      if (nUnits && nUnits % nCol === 0) perPop = nUnits + " (" + (nUnits / nCol) + " × " + nCol + " " + trn("colorways", nCol) + ")";
    }
    var rows =
      row("Product Name", info.fullName) +
      (multiColor ? "" : row("Product SKU", info.sku) + row("Product UPC", info.upc)) +
      // Retail POP display SKU/UPC only apply to products that ship in a POP display.
      (info.pop === true && !popPerColor
        ? row("Retail POP Display SKU", info.popSku) +
          row("Retail POP Display UPC", info.popUpc)
        : "") +
      row(info.dimsDevice ? "Device Dimensions" : "Packaged Unit Dimensions", localNum(info.dimensions)) +
      row(info.weightDevice ? "Device Weight" : "Packaged Unit Weight", localNum(info.unitWeight)) +
      row("Ships In Retail POP Display", info.pop === true ? tr("Yes") : info.pop === false ? tr("No") : "") +
      row("Units Per POP Display", localNum(perPop)) +
      row("Units Per Master Case", localNum(info.masterCarton)) +
      row("Case Weight", localNum(info.caseWeight)) +
      row("Case Dimensions", localNum(info.caseDimensions)) +
      row("HTS (Harmonized Tariff Schedule) Code", info.htsCode);
    return '<div class="section-head"><h2>' + tr("SKU details") + '</h2></div>' +
      '<div class="sku-table">' + rows + "</div>" +
      (missing ? '<p class="pkg-note">' + icon("info") + " " + tr("Fields shown as <strong>—</strong> are still to be confirmed.") + "</p>" : "");
  }

  // Accessories & replacement parts sold on their own, MSRP in the current region.
  function partsHTML(p) {
    var parts = (p.info && p.info.parts) || [];
    if (!parts.length) return "";
    var R = REGIONS[state.region];
    return '<div class="section-head"><h2>' + tr("Accessories & Replacement Parts") + '</h2></div>' +
      '<div class="parts-table" role="table" aria-label="' + escapeHTML(tr("Accessories & Replacement Parts")) + '">' +
        '<div class="parts-row parts-head" role="row"><span role="columnheader">' + tr("Part") + '</span><span role="columnheader">' + tr("SKU") + '</span><span role="columnheader">' + tr("MSRP (" + R.cur + ")") + "</span></div>" +
        parts.map(function (x) {
          var v = x.msrp && x.msrp[state.region] != null ? fmtMoney(x.msrp[state.region], state.region) : "—";
          return '<div class="parts-row" role="row"><span role="cell" class="parts-n">' + escapeHTML(tr(x.name)) + '</span><span role="cell" class="parts-sku">' + escapeHTML(x.sku) + '</span><span role="cell" class="parts-p">' + v + "</span></div>";
        }).join("") +
      "</div>" +
      (parts.some(function (x) { return !x.msrp || x.msrp[state.region] == null; })
        ? '<p class="pkg-note">' + icon("info") + " " + tr("— = not on the {region} price list.").replace("{region}", tr(R.name)) + "</p>" : "");
  }
  // "View on site": a colorway with its own product page (Hydout: Khalifa Kush)
  // follows the page's color switch. One color picked → that color's page; all
  // colors → the base page plus one button per colorway page.
  function siteLinksHTML(p, info) {
    var btn = function (url, label) {
      return '<a class="btn ghost sm" href="' + escapeHTML(url) + '" target="_blank" rel="noopener noreferrer">' + icon("link") + " " + label + "</a>";
    };
    var ways = ((window.PORTAL_FOLDER_VARIANTS || {})[p.name] || []).length ? ((window.PORTAL_COLORWAYS || {})[p.name] || []) : [];
    var own_ = ways.filter(function (w) { return w.productUrl; });
    if (!own_.length) return info.productUrl ? btn(info.productUrl, tr("View on site")) : "";
    var pick = ways.filter(function (w) { return w.color === colorPick[p.name]; })[0];
    if (pick) { var u = pick.productUrl || info.productUrl; return u ? btn(u, tr("View on site")) : ""; }
    return (info.productUrl ? btn(info.productUrl, tr("View {color} on site").replace("{color}", tr(ways[0].color))) : "") +
      own_.filter(function (w) { return w !== ways[0]; }).map(function (w) {
        return btn(w.productUrl, tr("View {color} on site").replace("{color}", tr(w.color)));
      }).join("");
  }
  // MSRP / warranty facts + FAQ/site CTAs (sits in the hero info column).
  function overviewFactsHTML(p) {
    var info = infoOf(p);
    var faq = p.isLogo ? null : (info.faqUrl || BRANDS[p.brand].faqUrl);
    var manual = helpPageUrl(p) || info.manual;
    var factItems =
      ((info.msrp || info.msrpRegion) ? (function () {
        var R = REGIONS[state.region], price = msrpFor(info);
        return '<div class="ov-fact ov-msrp">' + icon("tag") + '<div class="ov-fact-t"><div class="ov-fact-l">' + tr("MSRP (" + R.cur + ")") + '</div>' +
          '<div class="ov-fact-v">' + (price || '<span class="ov-na">' + tr("Not on the {region} price list").replace("{region}", tr(R.name)) + "</span>") + "</div>" +
          '<div class="ov-region">' + regionSwitchHTML() +
            (state.regionAuto ? '<span class="ov-region-note">' + tr("Set by your location") + "</span>" : "") +
          "</div></div></div>";
      })() : "") +
      (info.warranty ? '<div class="ov-fact">' + icon("shield") + '<div class="ov-fact-t"><div class="ov-fact-l">' + tr("Warranty") + '</div><div class="ov-fact-v">' +
        // "…see policy" names a page — link it.
        (BRANDS[p.brand].warrantyUrl ? '<a class="ov-fact-link" href="' + BRANDS[p.brand].warrantyUrl + '" target="_blank" rel="noopener noreferrer">' + info.warranty + "</a>" : info.warranty) +
        "</div></div></div>" : "");
    var ctas =
      (manual ? '<a class="btn ghost sm" href="' + escapeHTML(manual) + '" target="_blank" rel="noopener noreferrer">' + icon("file") + " " + tr("Product Manual") + "</a>" : "") +
      (faq ? '<a class="btn ghost sm" href="' + faq + '" target="_blank" rel="noopener noreferrer">' + icon("info") + " " + tr("Product FAQs") + "</a>" : "") +
      siteLinksHTML(p, info);
    if (!factItems && !ctas) return "";
    return '<div class="ov-facts">' +
      (factItems ? '<div class="ov-fact-group">' + factItems + "</div>" : "") +
      (ctas ? '<div class="ov-cta">' + ctas + "</div>" : "") +
    "</div>";
  }
  // Highlights — a full-width two-column grid below the hero.
  function highlightsHTML(p) {
    var info = infoOf(p);
    if (!(info.highlights && info.highlights.length)) return "";
    return '<div class="section-head"><h2>' + tr("Highlights") + '</h2></div>' +
      '<ul class="highlights">' + info.highlights.map(function (h) { return "<li>" + h + "</li>"; }).join("") + "</ul>";
  }
  // Official scraped product description (copy-to-clipboard).
  function fullDescHTML(p) {
    var info = infoOf(p);
    if (!(info.fullDescription && info.fullDescription.length)) return "";
    return '<div class="section-head"><h2>' + tr("Official Product Description") + '</h2>' +
        '<button class="btn ghost sm fd-copy" id="copy-desc">' + icon("copy") + " " + tr("Copy") + "</button></div>" +
      '<div class="fulldesc"><div class="fd-body">' +
        proseFor(info).map(function (t) { return "<p>" + t + "</p>"; }).join("") +
      "</div></div>";
  }
  // Product FAQs, rendered inline as a native <details> accordion (no JS, keyboard
  // accessible for free). Shown only when a product carries its own `faqs`; the
  // hero's "Product FAQs" button still links out to the brand FAQ page.
  // Shape: [question, [paragraph, ...]]. A paragraph starting with "\u2022 " becomes a
  // bullet, and consecutive bullets are grouped into one list.
  function faqHTML(p) {
    if (p.isLogo) return "";
    var faqs = infoOf(p).faqs;
    if (!(faqs && faqs.length)) return "";
    var items = faqs.map(function (qa) {
      var body = "", open = false;
      (qa[1] || []).forEach(function (line) {
        var bullet = line.indexOf("\u2022 ") === 0;
        if (bullet && !open) { body += "<ul>"; open = true; }
        if (!bullet && open) { body += "</ul>"; open = false; }
        body += bullet
          ? "<li>" + escapeHTML(line.slice(2)) + "</li>"
          : "<p>" + escapeHTML(line) + "</p>";
      });
      if (open) body += "</ul>";
      return "<details class=\"faq-item\"><summary>" + escapeHTML(tr(qa[0])) + "</summary>" +
        '<div class="faq-a">' + body + "</div></details>";
    }).join("");
    return '<div class="section-head"><h2>' + tr("Product FAQs") + '</h2>' +
        '<span class="badge">' + faqs.length + "</span></div>" +
      '<div class="faq-list">' + items + "</div>";
  }

  // Technical specifications. Reuses the SKU table's row markup so the two
  // spec-style tables on a product page stay visually identical.
  // Authored as ordered [label, value] pairs — unlike the SKU table there is no
  // fixed field set, since specs differ completely between a grinder and a vape.
  function specsHTML(p) {
    if (p.isLogo) return "";
    var specs = infoOf(p).specs;
    if (!(specs && specs.length)) return "";
    var rows = specs.map(function (kv) {
      return '<div class="sku-row"><span class="sku-l">' + tr(kv[0]) + '</span>' +
        '<span class="sku-v">' + escapeHTML(localNum(kv[1])) + "</span></div>";
    }).join("");
    return '<div class="section-head"><h2>' + tr("Technical specifications") + '</h2></div>' +
      '<div class="sku-table">' + rows + "</div>";
  }

  // "What's In the Box?" — contents list + components image (from gpen.com).
  function whatsInBoxHTML(p) {
    if (p.isLogo) return "";
    var b = infoOf(p).box;
    if (!b || !(b.contents && b.contents.length)) return "";
    var list = '<ul class="box-list">' + b.contents.map(function (c) { return "<li>" + c + "</li>"; }).join("") + "</ul>";
    var head = '<div class="section-head"><h2>' + tr("What’s In the Box?") + '</h2></div>';
    if (!b.image) return head + '<div class="box-single">' + list + "</div>";
    var img = '<div class="box-media"><img src="' + b.image + '" alt="' + escapeHTML(tr("What’s in the box")) + '" loading="lazy" decoding="async"/></div>';
    return head + '<div class="box-grid">' + list + img + "</div>";
  }

  // Educational video hub. Each card: click to watch in the large player, a
  // Download button (real Dropbox MP4, or a placeholder until we have the link),
  // and a "Share on YouTube" link when a matching channel video exists.
  function videoHubHTML(p) {
    if (!p.videos || !p.videos.length) return "";
    var cards = p.videos.map(function (v) {
      // Title as shown (translated); the download filename below stays English, so a
      // file saves under the same name whichever language someone browses in.
      var shown = tr(v.title);
      var safe = v.title.replace(/"/g, "");
      var poster = v.thumb ? '<img src="' + v.thumb + '" alt="' + escapeHTML(shown) + '" loading="lazy" decoding="async"/>' : "";
      var dlname = safe.replace(/[^\w.-]+/g, "_") + ".mp4";
      // Play source: a real Dropbox MP4 takes priority; else the Vimeo/YouTube embed.
      var playSrc = v.mp4 ? dropboxRaw(v.mp4) : (v.embed || v.url || "");
      var dl = v.mp4 ? dropboxZipUrl(v.mp4) : v.dlFile ? dropboxZipUrl(v.dlFile) : "";
      // Shareable link for the modal's Copy button: the original Dropbox share URL
      // (not the raw= playback variant), else the YouTube/Vimeo page.
      var share = v.mp4 || v.youtube || v.url || "";

      var vtag = playSrc ? "button" : "div";
      var thumb = "<" + vtag + ' class="vthumb' + (playSrc ? " vplay" : "") + '"' +
        (playSrc ? ' data-play="' + playSrc + '" data-title="' + escapeHTML(shown) + '"' + (dl ? ' data-dl="' + dl + '" data-dlname="' + dlname + '"' : "") + (share ? ' data-share="' + escapeHTML(share) + '"' : "") + ' type="button" aria-label="' + escapeHTML(tr("Watch video") + " — " + shown) + '"' : "") + ">" +
        poster + '<span class="play-badge">' + icon("play") + "</span>" + (playSrc ? '<span class="vthumb-hint">' + tr("Watch video") + "</span>" : "") + "</" + vtag + ">";

      // Only offer a download when there's a real downloadable file; watch-only
      // tutorials (YouTube/Vimeo) just show Watch + the YouTube link.
      var dlBtn = dl
        ? '<button class="vbtn" data-vdl="' + dl + '" data-vname="' + dlname + '">' + icon("download") + " " + tr("Download") + "</button>"
        : "";
      var ytBtn = v.youtube
        ? '<a class="vbtn" href="' + v.youtube + '" target="_blank" rel="noopener noreferrer" title="' + tr("Share on YouTube") + '">' + icon("youtube") + " " + tr("YouTube") + "</a>"
        : "";

      return '<div class="vcard">' + thumb +
        '<div class="vmeta">' +
          '<div class="vtitle">' + escapeHTML(shown) + "</div>" +
          '<div class="vactions">' + dlBtn + ytBtn + "</div>" +
        "</div>" +
      "</div>";
    }).join("");
    return '<div class="section-head"><h2>' + tr("How to use videos") + '</h2><span class="badge">' + p.videos.length + " " + plural(p.videos.length, "video", "videos") + "</span></div>" +
      '<p class="vhub-note">' + icon("eye") + " " + tr("Select a video to watch it, then download it or open it on YouTube where available.") + "</p>" +
      '<div class="vhub">' + cards + "</div>";
  }
  // Dropbox shared-file link → inline-streamable URL (raw=1) for <video>.
  function dropboxRaw(link) {
    if (/[?&]dl=/.test(link)) return link.replace(/([?&])dl=\d/, "$1raw=1");
    return link + (link.indexOf("?") === -1 ? "?raw=1" : "&raw=1");
  }
  // Large in-browser video player (modal overlay).
  // ---- shared behavior for the three overlays (lightbox, video, catalog) ----
  // Each is a native <dialog> opened with showModal(): the browser makes the page
  // behind it inert, keeps focus inside, closes it on Esc or the phone's back
  // gesture, and hands focus back to whatever opened it.
  var modalY = 0;
  function openModalEl() { return $("#vlb") || $("#catlb") || (lbOpen() ? $("#lightbox") : null); }
  // onClose runs when the browser closed the dialog itself, so our own cleanup
  // (history entry, player, route) still happens.
  function modalOpen(ov, label, onClose) {
    if (label) ov.setAttribute("aria-label", label);
    if (!ov.__wired) {
      ov.__wired = true;
      ov.addEventListener("close", function () { if (!ov.open && ov.isConnected) onClose(); });
    }
    modalY = window.pageYOffset;
    ov.appendChild($("#toast"));   // messages must sit inside the dialog to be seen and read out
    ov.showModal();
  }
  function modalClose(ov) {
    var t = $("#toast");
    if (ov.contains(t)) document.body.appendChild(t);
    if (ov.open) ov.close();
    // Safari can still scroll the page behind an open dialog: put it back.
    if (window.pageYOffset !== modalY) window.scrollTo({ top: modalY, behavior: "instant" });
  }
  function openVideoModal(src, title, dlUrl, dlName, shareUrl) {
    closeVideoModal(true);   // a replaced player reuses the open one's history entry
    var ov = document.createElement("dialog");
    ov.className = "vlb"; ov.id = "vlb";
    // Vimeo/YouTube embeds play in an iframe; real MP4s use a <video> element.
    var isEmbed = /player\.vimeo\.com|youtube\.com\/embed/.test(src);
    var media = isEmbed
      ? '<iframe src="' + src + (src.indexOf("?") === -1 ? "?" : "&") + 'autoplay=1" title="' + escapeHTML(title || "Video player") + '" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>'
      : '<video src="' + src + '" controls autoplay playsinline></video>';
    ov.innerHTML =
      '<button class="vlb-close" aria-label="' + tr("Close") + '">' + icon("x") + "</button>" +
      '<div class="vlb-stage">' + media + "</div>" +
      // The title is a Dropbox filename (via a data- attribute, which decodes) — escape it.
      '<div class="vlb-bar"><span class="vlb-name">' + escapeHTML(title || "") + "</span>" +
        '<span class="vlb-acts">' +
          (shareUrl ? '<button class="btn ghost vlb-copy">' + icon("link") + " " + tr("Copy link") + "</button>" : "") +
          (dlUrl ? '<button class="btn vlb-dl">' + icon("download") + " " + tr("Download video") + "</button>" : "") +
        "</span></div>";
    document.body.appendChild(ov);
    modalOpen(ov, title || tr("Video player"), closeVideoModal);
    pushModalState();
    ov.addEventListener("click", function (e) { if (e.target === ov || e.target.classList.contains("vlb-stage")) closeVideoModal(); });
    $(".vlb-close", ov).addEventListener("click", closeVideoModal);
    var dlBtn = $(".vlb-dl", ov);
    if (dlBtn) dlBtn.addEventListener("click", function () { directDownload(dlUrl, dlName); });
    var cpBtn = $(".vlb-copy", ov);
    if (cpBtn) cpBtn.addEventListener("click", function () { copyText(shareUrl, tr("Link copied")); });
  }
  function closeVideoModal(fromPop) {
    var ov = $("#vlb");
    if (ov) { var v = $("video", ov); if (v) v.pause(); modalClose(ov); ov.remove(); if (fromPop !== true) popModalState(); }
  }
  // An open lightbox / video is one history entry, so Back (the Android back
  // gesture) closes it instead of leaving the page. The entry keeps the same URL,
  // so no hashchange fires and the router never sees it.
  var modalPushed = false;
  function pushModalState() {
    if (modalPushed) return;
    try { history.pushState({ portalModal: 1 }, "", location.href); modalPushed = true; } catch (e) {}
  }
  function popModalState() {
    if (!modalPushed) return;
    modalPushed = false;
    if (history.state && history.state.portalModal) history.back();
  }
  window.addEventListener("popstate", function () {
    if (!modalPushed) return;
    modalPushed = false;
    if (lbOpen()) closeLightbox(true);
    if ($("#vlb")) closeVideoModal(true);
  });

  function renderGallery(p, folder, selected, onToggle, onChange, el, only) {
    var g = el;
    var files = only || p.folders[folder] || [];
    if (!files.length) {
      g.innerHTML = '<div class="gallery-empty">' + icon("photo") +
        "<p>" + tr("Assets are coming soon — check back shortly.") + "</p></div>";
      if (onChange) onChange();
      return;
    }
    var items = [];     // previewable assets in this folder: { src, name, url }
    var lastIdx = null; // anchor cell for shift-click range selection
    // Show every file in the folder (thumbnails are lazy-loaded, so even large
    // folders stay responsive).
    var shown = files;
    g.innerHTML = shown.map(function (file) {
      var key = fileKey(folder, file);
      var on = selected && selected[key];
      var ext = isExtVideo(file);   // YouTube (or other external) video link
      // A Dropbox-hosted video: plays inline in the lightbox. Distinct from `ext`,
      // which leaves the portal. Both get a play badge; only `ext` swaps the row's
      // download action for a "watch on YouTube" one.
      var vid = !ext && file.type === "video" && !!file.url;
      var hasImg = !!file.thumb;
      // Everything below is escaped before going into markup: synced filenames and
      // Dropbox URLs (which contain &) are data, never trusted HTML.
      var nm = escapeHTML(fileLabel(file)), fmt = escapeHTML(file.format || "");
      var lbAttr = "", ytAttr = "", badge = "";
      if (ext && hasImg) {
        ytAttr = ' data-yt="' + escapeHTML(file.url) + '"';
        badge = '<span class="play-badge">' + icon("play") + "</span>";
      } else if (hasImg) {
        lbAttr = ' data-lbidx="' + items.length + '"';
        if (vid) badge = '<span class="play-badge">' + icon("play") + "</span>";
        // type/format ride along so the lightbox knows to play this rather than
        // show its poster frame as a still.
        items.push({ src: file.thumb, name: fileLabel(file), url: file.url || "#", file: file.file || null,
                     type: file.type, format: file.format });
      }
      var thumb = hasImg
        ? '<img src="' + escapeHTML(file.thumbS || file.thumb) + '" alt="' + escapeHTML(file.name) + '" loading="lazy" decoding="async" data-icon="' + (typeIcon[file.type] || "file") + '" onerror="window.__thumbRetry(this,\'cell\')"/>' + badge
        : window.__icon(typeIcon[file.type] || "file");
      return (
        '<div class="gcell' + (on ? " sel" : "") + '" data-key="' + escapeHTML(key) + '">' +
          '<label class="gselect"><input type="checkbox" class="gcheck"' + (on ? " checked" : "") + ' aria-label="' + tr("Select {name}").replace("{name}", nm) + '"/></label>' +
          '<button type="button" class="gthumb' + (ext || vid ? " is-video" : "") + '" aria-label="' + tr(ext || vid ? "Play {name}" : "Enlarge {name}").replace("{name}", nm) + '"' + lbAttr + ytAttr + ">" + thumb +
            (file.format ? '<span class="gfmt">' + fmt + "</span>" : "") + "</button>" +
          // The format tag on the thumbnail already says JPG/PNG/MP4, so the visible
          // name drops the extension (and stops "_ALF2043.j/pg" splitting); the
          // tooltip, aria label and download keep the full filename.
          '<div class="gbar"><span class="gn" title="' + nm + '">' + (file.format ? escapeHTML(own(window.PORTAL_FILE_NAMES || {}, file.name) ? window.PORTAL_FILE_NAMES[file.name] : file.name) : nm) + '</span>' +
          '<span class="ga">' +
            '<button type="button" data-copy="' + escapeHTML(file.url || "#") + '" aria-label="' + tr("Copy link to {name}").replace("{name}", nm) + '" title="' + tr("Copy link") + '">' + icon("link") + "</button>" +
            '<button type="button" data-dl="' + escapeHTML(file.file || file.url || "#") + '" data-name="' + nm + '"' + (file.file ? ' data-direct="1"' : "") +  ' aria-label="' + tr(ext ? "Watch {name}" : "Download {name}").replace("{name}", nm) + '" title="' + tr(ext ? "Watch on YouTube" : "Download") + '">' + icon(ext ? "play" : "download") + "</button>" +
          "</span></div>" +
        "</div>"
      );
    }).join("");
    $$(".gthumb", g).forEach(function (t) {
      var idx = t.getAttribute("data-lbidx");
      if (idx === null) return;
      t.addEventListener("click", function () { openLightbox(items, +idx); });
    });
    $$(".gthumb[data-yt]", g).forEach(function (t) {
      t.addEventListener("click", function () { downloadOne(t.getAttribute("data-yt")); });
    });
    // per-asset selection checkboxes (with Dropbox-style shift-click range)
    $$(".gcell", g).forEach(function (cell, idx) {
      var file = shown[idx];
      var cb = $(".gcheck", cell);
      var label = $(".gselect", cell);
      if (!cb || !file) return;
      var shiftHeld = false;
      if (label) label.addEventListener("click", function (e) { shiftHeld = e.shiftKey; });
      cb.addEventListener("change", function () {
        if (shiftHeld && lastIdx !== null) {
          var a = Math.min(lastIdx, idx), b = Math.max(lastIdx, idx);
          for (var j = a; j <= b; j++) onToggle(shown[j], cb.checked);
        } else {
          onToggle(file, cb.checked);
        }
        lastIdx = idx;
        onChange();
      });
    });
    $$("[data-dl]", g).forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.getAttribute("data-direct")) directDownload(b.getAttribute("data-dl"), b.getAttribute("data-name"));
        else downloadOne(b.getAttribute("data-dl"));
      });
    });
    $$("[data-copy]", g).forEach(function (b) {
      b.addEventListener("click", function () {
        var url = b.getAttribute("data-copy");
        if (!url || url === "#") { toast(tr("No link yet")); return; }
        copyText(url, tr("Link copied"));
      });
    });
  }
  window.__icon = function (n) { return '<div style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;">' + icon(n).replace('stroke-width="1.8"', 'stroke-width="1.4"') + "</div>"; };

  // ---- downloads --------------------------------------------------------
  // Trigger a real browser download of a (same-origin or blob) URL.
  // Robust across desktop, tablet, and mobile (incl. iOS Safari):
  //  • same-origin / blob: / data:  → the download attribute is honored everywhere
  //  • cross-origin (Dropbox dl=1)   → the download attr is ignored, so open in a
  //    new tab and let Content-Disposition trigger the save (works on iOS/Android)
  //  • the anchor is removed on a delay — removing it immediately can cancel the
  //    download on some mobile browsers.
  function directDownload(href, name) {
    if (!href || href === "#") { toast(tr("Download coming soon")); return; }
    var crossOrigin = /^https?:\/\//i.test(href) && href.indexOf(location.origin) !== 0;
    var a = document.createElement("a");
    a.href = href;
    if (crossOrigin) { a.target = "_blank"; a.rel = "noopener"; }
    else { a.download = name || ""; }
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 1500);
  }
  // Lazy-load JSZip only when a bundle download is requested. Self-hosted (like
  // PDF.js) so multi-file downloads keep working on store networks that block
  // third-party CDNs.
  function loadJSZip(cb) {
    if (window.JSZip) return cb(window.JSZip);
    var s = document.createElement("script");
    s.src = "assets/vendor/jszip/jszip.min.js";
    s.onload = function () { cb(window.JSZip || null); };
    s.onerror = function () { cb(null); };
    document.head.appendChild(s);
  }
  // Lazy-load PDF.js (only when a catalog is opened) so the page-by-page viewer
  // renders on every device — an <iframe> PDF is unusable on iOS.
  // Self-hosted on purpose: a cross-origin worker URL throws SecurityError, which
  // silently drops PDF.js onto a main-thread "fake worker" and freezes the UI while
  // it parses a 10 MB catalog. Same-origin gives us a real, off-main-thread worker.
  function loadPdfJs(cb) {
    if (window.pdfjsLib) return cb(window.pdfjsLib);
    var s = document.createElement("script");
    s.src = "assets/vendor/pdfjs/pdf.min.js";
    s.onload = function () {
      if (!window.pdfjsLib) return cb(null);
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "assets/vendor/pdfjs/pdf.worker.min.js";
      cb(window.pdfjsLib);
    };
    s.onerror = function () { cb(null); };
    document.head.appendChild(s);
  }
  // A single file: force a direct download from its Dropbox link (dl=1) so the
  // browser saves the file instead of opening Dropbox's preview page.
  function downloadOne(url) {
    if (!url || url === "#") { toast(tr("Connect storage to enable downloads")); return; }
    // Per-file Dropbox links (scl/fi) → force a direct download. Leave folder
    // links (scl/fo) alone so a single-file click never pulls the whole folder.
    if (/dropbox\.com\/scl\/fi\//.test(url)) url = dropboxZipUrl(url);
    window.open(url, "_blank", "noopener");
  }
  // A folder / selection: fetch the real synced files and bundle them into a
  // .zip in the browser. Files too large to host (big videos) come via the
  // Dropbox "Download all" instead.
  // Dropbox-hosted files can't be zipped in the browser (no CORS), so pull each
  // one straight from Dropbox. A hidden iframe per file dodges the popup blocker.
  // Above this many remote files, fanning out one download per file is a bad
  // experience (browsers gate it after the first, and it trickles for minutes),
  // so offer the single Dropbox zip instead.
  var FANOUT_MAX = 25;
  // Pending fan-out timers, so leaving the page cancels the queue instead of
  // spraying downloads at whatever the user navigated to next.
  var dropboxTimers = [];
  function cancelDropboxPulls() {
    dropboxTimers.forEach(function (t) { clearTimeout(t); });
    dropboxTimers = [];
  }
  function pullFromDropbox(remote) {
    remote.forEach(function (f, i) {
      dropboxTimers.push(setTimeout(function () {
        var fr = document.createElement("iframe");
        fr.style.display = "none"; fr.src = dropboxZipUrl(f.url);
        document.body.appendChild(fr);
        setTimeout(function () { try { fr.remove(); } catch (e) {} }, 90000);
      }, i * 800));
    });
  }
  // Same-origin committed files → bundle into a single .zip in the browser.
  function zipCommitted(committed, label, alsoFromDropbox) {
    toast(tr("Preparing {n} files as a .zip…").replace("{n}", committed.length));
    loadJSZip(function (JSZip) {
      if (!JSZip) { toast(tr("Couldn’t load the zipper — try again")); return; }
      var zip = new JSZip();
      Promise.all(committed.map(function (f) {
        return fetch(f.file).then(function (r) { return r.blob(); }).then(function (b) { zip.file(fileLabel(f), b); });
      })).then(function () { return zip.generateAsync({ type: "blob" }); })
        .then(function (blob) {
          var href = URL.createObjectURL(blob);
          directDownload(href, String(label || "assets").replace(/[^\w.-]+/g, "_") + ".zip");
          setTimeout(function () { URL.revokeObjectURL(href); }, 8000);
          toast(trn(committed.length === 1 ? "Downloaded {n} file" : "Downloaded {n} files", committed.length).replace("{n}", committed.length) +
            (alsoFromDropbox ? " · " + tr("{n} more coming from Dropbox").replace("{n}", alsoFromDropbox) : ""));
        })
        .catch(function () { toast(tr("Couldn’t build the zip")); });
    });
  }
  // A folder / selection. Files live in two places — same-origin (committed to the
  // repo) and Dropbox — and a selection can mix the two, so handle BOTH sets:
  // zip what we can, and pull the rest from Dropbox. Never silently drop a file.
  function downloadFiles(files, label, bulkZipUrl) {
    if (!files || !files.length) { toast(tr("Select at least one asset first")); return; }
    var committed = files.filter(function (f) { return f && f.file; });
    var remote = files.filter(function (f) { return f && !f.file && f.url; });
    var n = committed.length + remote.length;
    if (!n) { toast(tr("Use “Download all” to get these from Dropbox")); return; }

    // Too many to fan out sensibly, and we have a single zip to offer → ask.
    // Declining still works (they get the fan-out), but nobody ends up with one
    // file out of 335 and no explanation.
    if (remote.length > FANOUT_MAX && bulkZipUrl) {
      var ask = tr("This folder has {n} files. Downloading them one at a time can take several minutes and your browser may block it. Open the full Dropbox download instead?").replace("{n}", remote.length);
      if (window.confirm(ask)) {
        toast(tr("Opening Dropbox download…"));
        window.open(dropboxZipUrl(bulkZipUrl), "_blank", "noopener");
        return;
      }
    }

    // A single file either way → save it directly; no point zipping one file.
    if (n === 1) {
      if (committed.length) directDownload(committed[0].file, fileLabel(committed[0]));
      else downloadOne(remote[0].url);
      return;
    }
    if (remote.length) pullFromDropbox(remote);
    if (committed.length === 1) {
      directDownload(committed[0].file, fileLabel(committed[0]));
      if (remote.length) toast(tr("Downloading {n} files…").replace("{n}", n));
    } else if (committed.length) {
      zipCommitted(committed, label, remote.length);
    } else {
      // Partial all-Dropbox selection: can't zip cross-origin, so each file pulls
      // separately. Browsers ask permission for multiple downloads — say so, and
      // point at the folder .zip for grabbing everything in one go.
      toast(tr("{n} downloads starting — allow multiple if your browser asks, or use “Download folder”.").replace("{n}", remote.length));
    }
  }
  // A whole category folder: prefer the folder's Dropbox share link (one .zip);
  // fall back to the product link, then to bundling committed files.
  function downloadFolder(p, folderName) {
    var link = p.folderLinks && p.folderLinks[folderName];
    var folderCount = Object.keys(p.folders || {}).filter(function (f) { return (p.folders[f] || []).length; }).length;
    // Use the one-zip path only when we have a link that scopes to THIS folder:
    // either a real per-folder link, or the product has a single folder (so the
    // whole-product link IS this folder — e.g. Logos). Some legacy products
    // collapsed every subfolder to the whole-product link; routing a single
    // category there would pull the entire library, so scope to its files instead.
    if (link && (link !== p.dropbox || folderCount <= 1)) {
      toast(tr("Opening Dropbox download…"));
      window.open(dropboxZipUrl(link), "_blank", "noopener");
      return;
    }
    downloadFiles((p.folders && p.folders[folderName]) || [], folderName, p.dropbox);
  }
  // Turn a Dropbox shared-folder link into a direct "download whole folder as
  // .zip" URL (forces dl=1).
  function dropboxZipUrl(link) {
    var u = /[?&]dl=/.test(link) ? link.replace(/([?&]dl=)\d/, "$11")
      : link + (link.indexOf("?") === -1 ? "?dl=1" : "&dl=1");
    // Safari (iPhone AND Mac) gets an HTML "open in the app" page from
    // www.dropbox.com even with dl=1, so the file never downloads. The content
    // host serves the file itself, with its real filename, to every browser.
    // Single files only — the content host 404s folder (scl/fo) zip links.
    return u.replace(/^https:\/\/www\.dropbox\.com\/scl\/fi\//, "https://dl.dropboxusercontent.com/scl/fi/");
  }
  // The same shared-folder link, but as a *viewable* Dropbox page (dl=0). This is
  // what gets copied to share with someone — a dl=1 link would fire a download at
  // them the moment they open it.
  function dropboxViewUrl(link) {
    if (/[?&]dl=/.test(link)) return link.replace(/([?&]dl=)\d/, "$10");
    return link + (link.indexOf("?") === -1 ? "?dl=0" : "&dl=0");
  }
  // Copy a shareable link to one category folder (Product Photos, Logos, …).
  function copyFolderLink(p, folderName) {
    var link = (p.folderLinks && p.folderLinks[folderName]) ||
      (folderName === UGC_FOLDER && p.folderLinks && p.folderLinks[p.ugcFrom]) || p.dropbox;
    if (!link) { toast(tr("No shareable link for this folder yet")); return; }
    copyText(dropboxViewUrl(link), tr("Copied link to {folder}").replace("{folder}", typeLabel(folderName)));
  }
  function downloadAll(p) {
    // Real Dropbox: download the whole product folder as a .zip from the shared
    // link (works on the static site, no backend). Per-file/zip-of-selection
    // still needs the Dropbox API sync (see GitHub Action) to resolve paths.
    if (p.dropbox) {
      // Accessories and extra colorways live in their own Dropbox folders, outside
      // the product's. With a color picked on the page, get that color's folder.
      var onPage = $("#detail").style.display !== "none", pick = onPage ? colorPick[p.name] : null;
      var link = pick && own(p.variantLinks, pick) ? p.variantLinks[pick] : null;
      var left = {};
      Object.keys(p.folders).forEach(function (f) {
        if (!(p.folders[f] || []).length) return;
        var c = variantColor(f);
        if (c ? !link && (!pick || pick === "all" || pick === c) : !link && f === "Accessories") left[c ? tr(c) : typeLabel(f)] = 1;
      });
      left = Object.keys(left);
      toast(left.length ? tr("This zip does not include: {names}. Open each folder to download it.").replace("{names}", left.join(", ")) : tr("Opening Dropbox download…"));
      window.open(dropboxZipUrl(link || p.dropbox), "_blank", "noopener");
      return;
    }
    var files = [];
    Object.keys(p.folders).forEach(function (f) {
      p.folders[f].forEach(function (x) { files.push(x); });
    });
    downloadFiles(files, p.name);
  }
  window.__open = function (url) {
    if (!url || url === "#") { toast(tr("Document coming soon")); return; }
    window.open(url, "_blank", "noopener");
  };

  // ---- lightbox / asset viewer ---------------------------------------------
  var lbItems = [], lbIdx = 0;   // items: { src, name, url }
  function openLightbox(items, idx) {
    lbItems = items && items.length ? items : [];
    lbIdx = idx || 0;
    showLb();
    var wasOpen = lbOpen();
    $("#lightbox").classList.add("open");
    document.body.classList.add("lb-open");
    if (!wasOpen) { modalOpen($("#lightbox"), tr("Asset preview"), closeLightbox); pushModalState(); }
  }
  function lbCurrent() { return lbItems[lbIdx] || {}; }
  // A synced asset the lightbox should PLAY rather than show as a still.
  // Dropbox-hosted only: an external YouTube/Vimeo item is a link, not a file.
  function lbIsVideo(it) {
    return !!(it && it.type === "video" && it.url && it.url !== "#" &&
              !/youtube\.com|youtu\.be|vimeo\.com/.test(it.url));
  }
  // Stop and detach the player. removeAttribute + load() rather than src="",
  // which would make the browser re-request the page URL; and leaving the src set
  // keeps the file streaming in the background after the lightbox has moved on.
  function lbResetVideo() {
    var v = $("#lb-video");
    if (!v) return;
    v.pause();
    v.removeAttribute("src");
    v.removeAttribute("poster");
    v.load();
    v.hidden = true;
    var fb = $("#lb-vfallback"); if (fb) fb.hidden = true;
  }
  function showLb() {
    var it = lbCurrent();
    var lbImg = $("#lightbox img");
    var vid = $("#lb-video");
    lbResetVideo();
    if (vid && lbIsVideo(it)) {
      lbImg.removeAttribute("src");
      lbImg.hidden = true;
      if (it.src) vid.poster = it.src;      // the synced thumbnail is the poster frame
      vid.classList.remove("tall");
      vid.onloadedmetadata = function () { vid.classList.toggle("tall", vid.videoHeight > vid.videoWidth); };
      vid.src = dropboxRaw(it.url);
      vid.hidden = false;
      // Autoplay can be refused (browser policy, or a codec the browser will not
      // take — 21 of the synced files are .MOV). Either way the controls remain,
      // and the error handler swaps in a "download to view" note, not a black box.
      var pl = vid.play();
      if (pl && pl.catch) pl.catch(function () {});
    } else {
      lbImg.hidden = false;
      if (it.src) lbImg.src = it.src; else lbImg.removeAttribute("src");
    }
    $("#lb-name").textContent = it.name || "";
    if (lbImg) lbImg.alt = it.name || "";
    $("#lb-count").textContent = lbItems.length > 1 ? (lbIdx + 1) + " / " + lbItems.length : "";
    var multi = lbItems.length > 1 ? "flex" : "none";
    $("#lb-prev").style.display = multi;
    $("#lb-next").style.display = multi;
  }
  function lbStep(d) {
    if (lbItems.length < 2) return;
    lbIdx = (lbIdx + d + lbItems.length) % lbItems.length;
    showLb();
  }
  // removeAttribute, not src="" — an empty src makes the browser re-request the page URL.
  function closeLightbox(fromPop) {
    if (!lbOpen()) return;
    $("#lightbox").classList.remove("open");
    document.body.classList.remove("lb-open");
    $("#lightbox img").removeAttribute("src");
    lbResetVideo();
    lbItems = [];
    modalClose($("#lightbox"));
    if (fromPop !== true) popModalState();
  }
  function lbOpen() { return $("#lightbox").classList.contains("open"); }

  // ---- toast ---------------------------------------------------------------
  var toastTimer;
  // `urgent` marks a blocked-action message (failed validation) rather than a
  // status update: assertive so a screen reader interrupts and says why the
  // submit did nothing, instead of the user waiting on a form that looks inert.
  function toast(msg, urgent) {
    var t = $("#toast");
    t.setAttribute("aria-live", urgent ? "assertive" : "polite");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, Math.min(6000, Math.max(2200, String(msg).length * 55)));
  }

  // ---- wire up the static shell -------------------------------------------
  function init() {
    // Not a route: following "#main" as a link sent keyboard users to the home page.
    var skip = $(".skip-link");
    if (skip) skip.addEventListener("click", function (e) {
      e.preventDefault();
      var m = $("#main");
      m.focus({ preventScroll: true });
      m.scrollIntoView({ block: "start", behavior: "instant" });
    });
    // hero text from config
    $("#hero-tagline").textContent = CFG.tagline;
    var heroIntro = $("#hero-intro"); if (heroIntro) heroIntro.textContent = CFG.intro;
    // Pre-fill the request with where the retailer is, so it isn't a blank email.
    $$(".req-mail").forEach(function (a) {
      a.href = "mailto:" + CFG.requestEmail;
      a.addEventListener("click", function () {
        var h = $("#detail") && $("#detail").style.display !== "none" && $("#detail .detail-info h1");
        var where = h ? h.textContent.trim() : "";
        a.href = "mailto:" + CFG.requestEmail +
          "?subject=" + encodeURIComponent("Asset request" + (where ? " — " + where : "")) +
          "&body=" + encodeURIComponent("What I'm looking for:\n\n\nStore name:\n\nPage: " + location.href);
      });
    });

    // nav "Catalogs" link scrolls to the catalogs & brand documents section.
    // The header shortcuts always land on the full home page, even mid-search
    // (the search results view hides those sections).
    function clearSearch() {
      var se = $("#search"); if (se) se.value = "";
      state.query = ""; state.fileFacet = "";
      var ce = $("#search-clear"); if (ce) ce.classList.remove("show");
    }
    var navCatalogs = $("#nav-catalogs");
    if (navCatalogs) navCatalogs.addEventListener("click", function () {
      clearSearch();
      navHome();
      var s = $("#catalogs-section"); if (s) { focusView($("h2", s)); s.scrollIntoView({ block: "start" }); }
    });
    // nav "Logos & assets" link scrolls down to the de-emphasized resources strip.
    var navGuides = $("#nav-guides");
    if (navGuides) navGuides.addEventListener("click", function () {
      clearSearch();
      navHome();
      var r = $("#resources"); if (r) { focusView($("h2", r)); r.scrollIntoView({ block: "start" }); }
    });
    var homeLink = $("#home-link");
    if (homeLink) {
      homeLink.addEventListener("click", function (e) {
        if (!plainClick(e)) return;
        e.preventDefault();
        clearSearch(); navHome(); window.scrollTo({ top: 0, behavior: "instant" });
      });
    }

    // sort toggle
    $$("#sort-toggle button").forEach(function (b) {
      b.addEventListener("click", function () {
        $$("#sort-toggle button").forEach(function (x) { setPressed(x, x === b); });
        state.sort = b.getAttribute("data-sort");
        renderHome();
      });
    });
    // grid / list view toggle
    $$("#view-mode button").forEach(function (b) {
      b.innerHTML = icon(b.getAttribute("data-layout"));
      b.addEventListener("click", function () {
        $$("#view-mode button").forEach(function (x) { setPressed(x, x === b); });
        state.layout = b.getAttribute("data-layout");
        renderHome();
      });
    });
    // search — live results as you type (no page fade re-trigger per keystroke)
    var searchEl = $("#search");
    var clearEl = $("#search-clear");
    var syncClear = function () { if (clearEl) clearEl.classList.toggle("show", !!searchEl.value); };

    // Suggestion panel: shown when the field is focused and empty, to point
    // people at the most-wanted assets without them having to guess.
    var SUGGESTIONS = ["Lifestyle", "Packaging", "Logos", "Catalog", "Videos", "PNG"];
    var suggestEl = null, suggestLang = null;
    function buildSuggest() {
      if (suggestEl && suggestLang === state.lang) return suggestEl;
      if (suggestEl) { suggestEl.remove(); suggestEl = null; }   // rebuild in the new language
      suggestLang = state.lang;
      var host = document.querySelector(".browse-search");
      if (!host) return null;
      suggestEl = document.createElement("div");
      suggestEl.className = "search-suggest";
      suggestEl.innerHTML =
        '<div class="ss-label">' + tr("Popular searches") + '</div>' +
        '<div class="ss-chips">' + SUGGESTIONS.map(function (s) {
          return '<button type="button" class="ss-chip" data-q="' + s + '">' + escapeHTML(tr(s)) + "</button>";
        }).join("") + "</div>" +
        '<div class="ss-hint">' + tr("Press <kbd>/</kbd> to search from anywhere · <kbd>Enter</kbd> opens the top result") + '</div>';
      host.appendChild(suggestEl);
      $$(".ss-chip", suggestEl).forEach(function (b) {
        b.addEventListener("mousedown", function (e) { e.preventDefault(); }); // keep focus
        b.addEventListener("click", function () {
          searchEl.value = b.getAttribute("data-q");
          state.query = searchEl.value.trim(); state.fileFacet = "";
          syncClear(); hideSuggest(); renderHome(true);
          searchEl.focus();   // keyboard users keep their place instead of dropping to <body>
        });
        b.addEventListener("keydown", function (e) {
          if (e.key === "Escape") { e.stopPropagation(); hideSuggest(); searchEl.focus(); }
        });
      });
      return suggestEl;
    }
    function showSuggest() { var s = buildSuggest(); if (s && !searchEl.value) s.classList.add("show"); }
    function hideSuggest() { if (suggestEl) suggestEl.classList.remove("show"); }

    searchEl.addEventListener("input", function (e) {
      state.query = e.target.value.trim();
      state.fileFacet = "";  // new query → reset the results facet
      syncClear();
      if (searchEl.value) hideSuggest(); else showSuggest();
      renderHome(true);
    });
    searchEl.addEventListener("focus", function () { if (!searchEl.value) showSuggest(); });
    // Hide only when focus leaves the whole search box — Tab from the input onto
    // a "Popular searches" chip must keep the panel (and the focused chip) visible.
    var searchHost = document.querySelector(".browse-search");
    (searchHost || searchEl).addEventListener("focusout", function (e) {
      var to = e.relatedTarget;
      if (to && searchHost && searchHost.contains(to)) return;
      setTimeout(function () {
        if (!searchHost || !searchHost.contains(document.activeElement)) hideSuggest();
      }, 120);
    });
    searchEl.addEventListener("keydown", function (e) {
      // Not while Japanese, Chinese or Korean text is still being composed: that Enter
      // confirms the characters. keyCode 229 covers Safari, which reports it late.
      if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) { hideSuggest(); if (state.query) { searchEl.blur(); openTopResult(); } }
    });
    if (clearEl) clearEl.addEventListener("click", function () {
      searchEl.value = ""; state.query = ""; state.fileFacet = ""; syncClear(); renderHome(true); searchEl.focus();
    });
    syncClear();

    // lightbox / asset viewer
    labelLightbox();
    // A format the browser will not decode (chiefly the 21 synced .MOV files)
    // fires `error` and would otherwise leave a black stage. Swap in a short note
    // pointing at the Download button, which is right there in the same bar.
    var lbVid = $("#lb-video");
    if (lbVid) lbVid.addEventListener("error", function () {
      if (lbVid.hidden) return;                 // reset in progress, not a real failure
      var it = lbCurrent(), fb = $("#lb-vfallback");
      lbVid.hidden = true;
      if (!fb) return;
      fb.querySelector(".lb-vfallback-t").textContent =
        tr("This video can't be played in the browser.");
      fb.querySelector(".lb-vfallback-s").textContent =
        tr("Use Download below to save it") + (it.format ? " (" + it.format + ")" : "") + ".";
      fb.hidden = false;
    });
    $("#lb-close").addEventListener("click", closeLightbox);
    $("#lb-prev").addEventListener("click", function () { lbStep(-1); });
    $("#lb-next").addEventListener("click", function () { lbStep(1); });
    $("#lb-copy").addEventListener("click", function () {
      var u = lbCurrent().url;
      if (!u || u === "#") { toast(tr("No link yet")); return; }
      // Same-origin items (product covers, packaging) carry a relative path —
      // "assets/img/…" is useless pasted into an email. Hand over a full URL.
      try { u = /dropbox\.com/.test(u) ? dropboxViewUrl(u) : new URL(u, document.baseURI).href; } catch (e) {}
      copyText(u, tr("Link copied"));
    });
    $("#lb-dl").addEventListener("click", function () { var it = lbCurrent(); if (it.file) directDownload(it.file, it.name); else downloadOne(it.url); });
    var lbStage = $("#lightbox .lb-stage"), sx = null, sy = 0;
    if (lbStage) {
      lbStage.addEventListener("touchstart", function (e) {
        if (e.touches.length !== 1 || e.target.id === "lb-video") { sx = null; return; }
        sx = e.touches[0].clientX; sy = e.touches[0].clientY;
      }, { passive: true });
      lbStage.addEventListener("touchend", function (e) {
        if (sx == null) return;
        var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
        sx = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) lbStep(dx < 0 ? 1 : -1);
      }, { passive: true });
    }
    $("#lightbox").addEventListener("click", function (e) {
      if (e.target.id === "lightbox" || e.target.classList.contains("lb-stage")) closeLightbox();
    });

    // keyboard shortcuts
    document.addEventListener("keydown", function (e) {
      var el = document.activeElement;
      var typing = el && /^(INPUT|TEXTAREA)$/.test(el.tagName);
      if (e.key === "Escape") {
        if (openModalEl()) return;   // the browser closes the dialog
        if (typing && el.id === "search") { el.value = ""; state.query = ""; var ce = $("#search-clear"); if (ce) ce.classList.remove("show"); el.blur(); renderHome(true); }
        return;
      }
      if (lbOpen()) {
        if (e.key === "ArrowLeft") lbStep(-1);
        else if (e.key === "ArrowRight") lbStep(1);
        return;
      }
      if (e.key === "/" && !typing && !document.getElementById("vlb") && !document.getElementById("catlb")) {
        e.preventDefault();
        // "from anywhere": off the home page, go home first (the search box lives there).
        var br = $("#browse");
        if (br && br.style.display === "none") navHome();
        var s = $("#search"); if (s) { window.scrollTo({ top: 0, behavior: "instant" }); s.focus(); }
      }
    });

    // floating scroll-to-top — shows once you're a screen or two down
    var toTop = $("#to-top");
    if (toTop) {
      var onScroll = function () { toTop.classList.toggle("show", window.scrollY > 640); };
      window.addEventListener("scroll", onScroll, { passive: true });
      toTop.addEventListener("click", function () { window.scrollTo({ top: 0 }); });   // smooth via CSS, instant with reduced motion
      onScroll();
    }

    // language selector — persists per visitor, ?lang= makes it shareable
    var langBtn = $("#lang-btn");
    if (langBtn) {
      langBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        langMenuOpen() ? closeLangMenu() : openLangMenu();
      });
      // Click-away / Escape close, and Escape returns focus to the button.
      document.addEventListener("click", function (e) {
        if (langMenuOpen() && !e.target.closest("#lang-select")) closeLangMenu();
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && langMenuOpen()) { closeLangMenu(); langBtn.focus(); }
      });
      // Tabbing out of the menu closes it (it stayed open, aria-expanded=true, behind the focus).
      // Safari and Firefox on Mac (and iOS) don't focus a button on click, so pressing a
      // language blurs the menu with no relatedTarget — closing then hid the item before the
      // click landed, and the selector did nothing. Ignore focus loss mid-press; clicks
      // outside are still closed by the document click handler above.
      // Pricing-region switch (rendered inside product pages, so delegated).
      document.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest(".regionseg-b");
        if (b) setRegion(b.getAttribute("data-region"));
      });
      var ls = $("#lang-select"), langPress = false;
      if (ls) {
        ls.addEventListener("pointerdown", function () { langPress = true; });
        document.addEventListener("pointerup", function () { setTimeout(function () { langPress = false; }, 0); }, true);
        document.addEventListener("pointercancel", function () { langPress = false; }, true);
        ls.addEventListener("focusout", function (e) {
          if (langPress) return;
          if (langMenuOpen() && (!e.relatedTarget || !ls.contains(e.relatedTarget))) closeLangMenu();
        });
      }
    }
    // restore filters from the URL (shareable views), then route to product/home
    parseURL();
    window.addEventListener("hashchange", onAddress);
    window.addEventListener("popstate", function () { setTimeout(onAddress, 0); });
    // Links to the home page's own views ("#materials") work from a product's address
    // without reloading the page.
    document.addEventListener("click", function (e) {
      var a = plainClick(e) && e.target.closest && e.target.closest('a[href^="#"]'), h = a && a.getAttribute("href");
      if (!h || h.length < 2 || a.target) return;
      e.preventDefault();
      go(h);
    });
    // The router restores the home list's place itself; the browser's own
    // restore lands before the list is rendered and scrolls to the wrong spot.
    try { history.scrollRestoration = "manual"; } catch (e) {}

    // A returning visitor's language must be ready BEFORE the first render —
    // otherwise the page paints English and then visibly flips. If the pack
    // can't be fetched we fall back to English rather than render half-translated.
    loadLangPack(state.lang, function (ok) {
      if (!ok) state.lang = "en";
      document.documentElement.lang = state.lang;
      syncLangToggle();
      applyStaticI18n();
      labelLightbox();
      bindLangBar();
      maybeOfferLang();
      route();
      // First render is in: reveal the page (index.html hides the shell until now
      // so a deep link never flashes the home hero first).
      document.documentElement.classList.remove("booting", "deep");
      booted = true;
    });
  }

  // Re-trigger a subtle fade-in each time a page renders.
  function animateIn(el) {
    if (!el) return;
    el.classList.remove("page-anim");
    void el.offsetWidth;
    el.classList.add("page-anim");
  }
  var DEFAULT_TITLE = "G Pen Brand Assets Portal | Product Photos, Logos, Catalogs";   // same as <title> in index.html
  // One <h1> per view. The shell's screen-reader-only site name is the home page's
  // heading; every other view renders its own title as <h1> (product name, course
  // name, page name), so the site name steps aside there instead of leaving two
  // top-level headings — or, as before, a site-name <h1> over a product-name <h2>.
  function siteH1(onHome) { var h = $("#site-h1"); if (h) h.hidden = !onHome; }
  // English only: the same words the page's own <title> carries (build-static.mjs).
  function productTitle(p, name) { return state.lang === "en" && !p.isLogo ? name + " Product Photos & Assets" : name; }
  function setTitle(t) { document.title = t ? t + " — G Pen Brand Assets Portal" : DEFAULT_TITLE; }

  document.addEventListener("DOMContentLoaded", init);
})();

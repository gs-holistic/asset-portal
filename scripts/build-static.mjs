#!/usr/bin/env node
// Deploy-time extras for search engines, AI search and readers without JavaScript.
//
//   LASTMOD=YYYY-MM-DD node scripts/build-static.mjs <source dir> <site dir>
//
// Writes ONLY into the site dir (_site in deploy-pages.yml), never the repo:
//   llms.txt, llms-full.txt  product facts for AI search, from assets/data/*.js
//   index.html               a plain product list inside the empty #all-grid
//                            (app.js replaces it on its first render)
//   gpen/<name>/index.html   a real page for each product: the same app, with that
//                            product's title, description, preview image and facts
//   sitemap.xml              the home and product URLs, each with a real <lastmod>
//
// Each output stands alone. If one cannot be built, this logs a ::warning::,
// leaves the file that was already copied, and still exits 0: nothing here may
// block or break a deploy.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const SITE = "https://assets.gpen.com/";
const BRAND = "gpen";
const WARRANTY_URL = "https://gpen.com/pages/warranty";

// Facts that are still unsettled, so they are not published here. Remove an
// entry once it is settled.
const HOLD_MSRP = ["Slim 3-Piece Grinder"];        // $19.95 or $24.95
const HOLD_DISPLAY = ["Hydout Retro Collection"];  // display SKU equals the Purple unit's SKU
const HOLD_VOLTAGES = ["510 Original", "510 Original Retro Collection"];
// Highlights that contradict confirmed facts: the Melt pairs with the Micro II
// only, and its listed size does not match its spec sheet.
const HOLD_HIGHLIGHT = { "Melt Hot Knife": /^works with|^ultra-compact:/i };
// The official name, where the portal's own product name differs.
const DISPLAY_NAME = { "Slim 3-Piece Grinder": "G Pen 3-Piece Slim Grinder" };

const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const text = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const escapeHTML = (s) => text(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Must match slugify() in assets/js/app.js: these are the /gpen/<slug>/ addresses.
export function slugify(s) {
  return String(s).toLowerCase().replace(/ü/g, "u").replace(/\+/g, " plus ")
    .replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export const displayName = (p) => own(DISPLAY_NAME, p.name) ? DISPLAY_NAME[p.name] : "G Pen " + text(p.name).replace(/^G Pen /, "");
const typeOf = (p) => text(p.type || p.category);
const pathOf = (p) => BRAND + "/" + slugify(p.name) + "/";
const portalUrl = (p) => SITE + pathOf(p);

// Run the two data files the way the page does and hand back their globals.
export function loadData(src) {
  const w = {};
  w.window = w;
  vm.createContext(w);
  for (const f of ["synced.js", "assets.js"]) {
    const path = join(src, "assets/data", f);
    vm.runInContext(readFileSync(path, "utf8"), w, { filename: path, timeout: 20000 });
  }
  const names = w.PORTAL_CURRENT?.[BRAND];
  if (!names?.length || !w.PORTAL_PRODUCTS?.length) throw new Error("the product data is empty");
  const current = names.map((n) => {
    const p = w.PORTAL_PRODUCTS.find((x) => x.brand === BRAND && x.name === n);
    if (!p) throw new Error(`PORTAL_CURRENT lists "${n}" but no product has that name`);
    return p;
  });
  const older = w.PORTAL_PRODUCTS.filter((p) => p.brand === BRAND && !p.isLogo && !p.unlisted && !names.includes(p.name));
  const logos = w.PORTAL_PRODUCTS.filter((p) => p.brand === BRAND && p.isLogo && !p.unlisted);
  return { w, current, older, pages: [...current, ...older, ...logos] };
}

/* ---------------------------------------------------------------- llms files */

export function highlightsOf(p) {
  const hold = own(HOLD_HIGHLIGHT, p.name) ? HOLD_HIGHLIGHT[p.name] : null;
  return (p.info?.highlights || []).map(text).map((h) => {
    if (!HOLD_VOLTAGES.includes(p.name)) return h;
    // "Three preset voltages (3.2 / 3.6 / 3.8V)" → "Three preset voltages"
    return text(h.replace(/\s*\([^)]*\dV[^)]*\)/g, "").replace(/\d+(\.\d+)?V\b\s*/g, ""));
  }).filter((h) => h && !/warranty|dropbox|\bV3\b|\$\d/i.test(h) && !(hold && hold.test(h)));
}

function msrpOf(p) {
  const m = p.info?.msrpRegion;
  if (!m || HOLD_MSRP.includes(p.name)) return "";
  const f = { US: (n) => `US $${n} USD`, CA: (n) => `Canada $${n} CAD`, EU: (n) => `Europe €${n} EUR` };
  return Object.keys(f).filter((r) => typeof m[r] === "number").map((r) => f[r](m[r].toFixed(2))).join(", ");
}

const colorwaysOf = (w, p) => own(w.PORTAL_COLORWAYS, p.name) ? w.PORTAL_COLORWAYS[p.name] : [];

// One entry per sellable unit: each color where the product comes in several.
function unitsOf(w, p) {
  const ways = colorwaysOf(w, p);
  if (ways.length) return ways.map((c) => ({ label: text(c.color), sku: c.sku, upc: c.upc, display: c.popSku, url: c.productUrl }));
  return p.info?.sku ? [{ label: "", sku: p.info.sku, upc: p.info.upc, display: p.info.popSku }] : [];
}

function displaysOf(w, p) {
  if (HOLD_DISPLAY.includes(p.name) || !p.info?.pop) return [];
  const units = unitsOf(w, p), per = units.filter((u) => u.display);
  const list = per.length ? per.map((u) => ({ label: u.label, sku: u.display })) : p.info.popSku ? [{ label: "", sku: p.info.popSku }] : [];
  // A display that shares a unit's SKU is a data mix-up; do not repeat it.
  return list.filter((d) => !units.some((u) => u.sku === d.sku));
}

function folderTypes(w, p) {
  const LABEL = { "E-Comm Render Photos": "Product Photos", "Misc": "Documents", "In Store Marketing Materials": "In-Store Marketing Materials", "In-Store Marketing": "In-Store Marketing Materials" };
  const colors = own(w.PORTAL_FOLDER_VARIANTS, p.name) ? w.PORTAL_FOLDER_VARIANTS[p.name] : [];
  const out = [];
  for (const [folder, files] of Object.entries(p.folders || {})) {
    if (!files?.length) continue;
    const color = colors.find((c) => folder.startsWith(c + " / "));
    const base = color ? folder.slice(color.length + 3) : folder;
    const label = /^ugc\b/i.test(base) ? "User Generated Content" : own(LABEL, base) ? LABEL[base] : text(base);
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

function linksOf(w, p) {
  const out = [["Portal page with all assets", portalUrl(p)]];
  const http = (u) => /^https:\/\//.test(u || "") && !/dropbox/i.test(u);
  const ways = colorwaysOf(w, p).filter((c) => http(c.productUrl));
  if (ways.length) ways.forEach((c) => out.push([`Product page on gpen.com (${text(c.color)})`, c.productUrl]));
  else if (http(p.info?.productUrl)) out.push(["Product page on gpen.com", p.info.productUrl]);
  if (own(w.PORTAL_HELP_PAGES, p.name)) out.push(["How-to guide", w.PORTAL_HELP_SITE + w.PORTAL_HELP_PAGES[p.name] + "/"]);
  if (own(w.PORTAL_TRAINING_COURSES, p.name)) out.push(["Training course for retail staff", w.PORTAL_TRAINING_SITE + "#/course/" + w.PORTAL_TRAINING_COURSES[p.name]]);
  return out;
}

const skuLine = (u) => (u.label ? u.label + " " : "") + u.sku;

function shortEntry(w, p) {
  const units = unitsOf(w, p), price = msrpOf(p);
  return `- [${displayName(p)}](${portalUrl(p)}): ${typeOf(p)}.` +
    (units.length ? ` SKU ${units.map(skuLine).join(", ")}.` : "") +
    (price ? ` MSRP ${price}.` : "");
}

function fullEntry(w, p) {
  const L = [`### ${displayName(p)}`, "", `- Type: ${typeOf(p)}`];
  const price = msrpOf(p);
  if (price) L.push(`- MSRP: ${price}`);
  for (const u of unitsOf(w, p)) L.push(`- SKU${u.label ? ` (${u.label})` : ""}: ${u.sku}${u.upc ? `, UPC ${u.upc}` : ""}`);
  const pack = /^\d+$/.test(p.info?.innerPack || "") ? `, ${p.info.innerPack} units` : "";
  for (const d of displaysOf(w, p)) L.push(`- Retail display SKU (${d.label ? d.label + pack : pack.slice(2) || "POP"}): ${d.sku}`);
  const list = (title, items) => { if (items.length) L.push("", `${title}:`, "", ...items.map((x) => "- " + x)); };
  list("Highlights", highlightsOf(p));
  const box = (p.info?.box?.contents || []).map((x) => text(x).replace(/^\*\s*/, ""));
  const extra = /not included|sold separately/i;
  list("In the box", box.filter((x) => !extra.test(x)));
  list("Not in the box", box.filter((x) => extra.test(x)).map((x) => text(x.replace(/\s*not included\s*/i, "").replace(/\s*sold separately/i, " (sold separately)"))));
  list("Parts sold separately", (p.info?.parts || []).map((x) => `${text(x.name)}: SKU ${x.sku}`));
  list("Asset folders in the portal", folderTypes(w, p));
  list("Links", linksOf(w, p).map(([t, u]) => `[${t}](${u})`));
  return L.join("\n");
}

// The synced PDF's own address holds its content hash and dies with every new
// catalog. Copy each to a fixed one, so a saved or indexed link keeps working.
export function copyCatalogs(w, src, site, log = console.log) {
  const done = new Set();
  for (const c of w.PORTAL_CATALOGS || []) {
    if (!CATALOG_FILE.test(c.file || "") || !/^[a-z0-9-]+$/.test(c.slug || "")) continue;
    try {
      mkdirSync(join(site, "catalogs"), { recursive: true });
      copyFileSync(join(src, c.file), join(site, "catalogs", c.slug + ".pdf"));
      done.add(c.slug);
    } catch (e) { log(`::warning::build-static: no fixed address for ${text(c.slug)} (${text(e?.message || e)})`); }
  }
  return done;
}
const CATALOG_FILE = /^assets\/(?!.*\.\.)[^\s()]+\.pdf$/i;

function catalogLines(w, fixed) {
  const region = { CAD: "Canada" };
  return (w.PORTAL_CATALOGS || []).map((c) => {
    const pdf = fixed.has(c.slug) ? `${SITE}catalogs/${c.slug}.pdf` : CATALOG_FILE.test(c.file || "") ? SITE + c.file : SITE + "#catalog/" + c.slug;
    const r = text(c.region);
    return `- [${text(c.title)}${r ? ` (${own(region, r) ? region[r] : r})` : ""}](${pdf})`;
  });
}

function resourceLines(w, full) {
  return [
    `- [G Pen store](https://gpen.com/): product pages and registration`,
    `- [Warranty](${w.PORTAL_BRANDS?.[BRAND]?.warrantyUrl || WARRANTY_URL}): current terms for each device`,
    `- [How-to guides](${w.PORTAL_HELP_SITE}): charge, load, use and clean each device`,
    `- [G Pen Training](${w.PORTAL_TRAINING_SITE}): product courses for retail staff`,
    full ? `- [Short version of this file](${SITE}llms.txt)` : `- [Full product details](${SITE}llms-full.txt): highlights, box contents, SKUs, UPCs and asset types for each current product`,
  ];
}

export function buildLlms({ w, current, older }, full, fixed = new Set()) {
  const catalogs = catalogLines(w, fixed);
  const out = [
    "# G Pen Brand Assets Portal",
    "",
    "> The official G Pen portal for retailers, distributors and press: product photos, lifestyle photos, videos, logos, one sheets, catalogs and in-store marketing materials to download, plus SKU, packaging and MSRP details.",
    "",
    `The portal is at ${SITE}, with a page for each product at ${SITE}${BRAND}/<name>/. Downloads there need JavaScript; this file carries the main facts as text. Assets are for approved partner, press and retail use. Please do not alter logos or product images.`,
    "",
    "## Current products",
    "",
    full ? current.map((p) => fullEntry(w, p)).join("\n\n") : current.map((p) => shortEntry(w, p)).join("\n"),
    "",
    "## Older products",
    "",
    `Assets for these are still available on the [older products page](${SITE}#additional/${BRAND}).`,
    "",
    ...older.map((p) => `- [${displayName(p)}](${portalUrl(p)}): ${typeOf(p)}`),
    ...(catalogs.length ? ["", "## Catalogs (PDF)", "", ...catalogs] : []),
    "",
    "## More from G Pen",
    "",
    ...resourceLines(w, full),
    "",
    "Support: +1 833-691-3224, help@gpen.com",
    "",
  ].join("\n");
  // Last check on the finished text, whatever the data held.
  const bad = /dropbox|\bV3\b|marketing@|undefined|\[object|NaN/i.exec(out);
  if (bad) throw new Error(`refusing to publish text containing "${bad[0]}"`);
  return out;
}

/* ---------------------------------------------------------------- index.html */

const GRID = '<div class="grid" id="all-grid"></div>';
const BADGE = '<span class="badge" id="count-badge"></span>';

export function buildIndex(html, { current }) {
  if (html.split(GRID).length !== 2) throw new Error("index.html does not hold exactly one empty #all-grid");
  const items = current.map((p) => `<li><a href="/${pathOf(p)}">${escapeHTML(displayName(p))}</a>: ${escapeHTML(typeOf(p))}</li>`);
  items.push(`<li><a href="#additional/${BRAND}">Older G Pen products</a></li>`);
  // Function replacements: a "$" in the text must not be read as a pattern.
  return html
    .replace(GRID, () => `<div class="grid" id="all-grid"><ul>${items.join("")}</ul></div>`)
    .replace(BADGE, () => BADGE.replace("></", `>${current.length} products</`));
}

/* ------------------------------------------------------------- product pages */

// The heading and title app.js shows for the product: what is on the page and
// what its <head> says must match.
const pageName = (p) => /^G Pen/.test(p.name) ? text(p.name) : "G Pen " + text(p.name);
export const pageTitle = (p) => pageName(p) + (p.isLogo ? "" : " Product Photos & Assets") + " — G Pen Brand Assets Portal";
export function pageDescription(w, p) {
  if (p.isLogo) return "Download official G Pen logo files for approved retail, partner and press use.";
  // Older products use other folder names: "Black / Renders", "Cookies / Photos".
  const has = Object.entries(p.folders || {}).filter(([, files]) => files?.length).map(([k]) => k).join("|");
  const kinds = [/product photos|renders|(^|\/ )photos?(\||$)/i.test(has) && "product photos", /lifestyle/i.test(has) && "lifestyle photos", /video|user generated/i.test(has) && "videos", /logos?\b/i.test(has) && "logos"].filter(Boolean);
  const list = kinds.length > 1 ? kinds.slice(0, -1).join(", ") + " and " + kinds.at(-1) : kinds[0] || "assets";
  return `Download official ${pageName(p)} ${list}${p.info?.sku || colorwaysOf(w, p).length ? ", plus SKU and packaging details" : ""}. For G Pen retailers, distributors and press.`;
}

// Same addresses and sizes as coverHTML() in app.js, so the picture the browser
// starts loading here is the one the app then shows.
const isCdn = (u) => /cdn\.shopify\.com/.test(u);
const coverAt = (u, n) => !isCdn(u) ? u : /[?&]width=/.test(u) ? u.replace(/([?&]width=)\d+/, "$1" + n) : u + (u.includes("?") ? "&" : "?") + "width=" + n;
function coverImg(p) {
  if (!p.cover) return "";
  const set = isCdn(p.cover) ? ` srcset="${[350, 700, 1050].map((n) => escapeHTML(coverAt(p.cover, n)) + ` ${n}w`).join(", ")}" sizes="(max-width: 740px) min(294px, calc(100vw - 98px)), 294px"` : "";
  return `<img src="${escapeHTML(coverAt(p.cover, 700))}"${set} alt="${escapeHTML(p.name)}" loading="eager" fetchpriority="high" decoding="async" />`;
}

export function buildProductPage(html, { w }, p) {
  const swap = (from, to) => {
    const n = html.split(from).length - 1;
    if (n !== 1) throw new Error(`index.html holds ${n} of ${String(from).slice(0, 60)}`);
    html = html.replace(from, () => to);
  };
  // One tag, found by its name or property, whatever its text.
  const meta = (key, value) => {
    const re = new RegExp(`(<meta (?:name|property)="${key}" content=")[^"]*(")`);
    if (!re.test(html)) throw new Error(`index.html has no ${key}`);
    html = html.replace(re, (_, a, b) => a + escapeHTML(value) + b);
  };
  const url = portalUrl(p), title = pageTitle(p), description = pageDescription(w, p);
  const image = p.cover ? new URL(coverAt(p.cover, 1050), SITE).href : "";
  html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHTML(title)}</title>`);
  for (const k of ["description", "og:description", "twitter:description"]) meta(k, description);
  for (const k of ["og:title", "twitter:title"]) meta(k, pageName(p) + (p.isLogo ? "" : " Product Photos & Assets"));
  meta("og:url", url);
  swap(`<link rel="canonical" href="${SITE}" />`, `<link rel="canonical" href="${url}" />`);
  if (image) {
    meta("og:image", image); meta("twitter:image", image); meta("og:image:alt", pageName(p));
    meta("twitter:card", "summary");   // a square product photo, not the wide card
    html = html.replace(/\s*<meta property="og:image:(width|height|type)"[^>]*>/g, "");
  }
  const page = { "@context": "https://schema.org", "@type": "WebPage", "@id": url, url, name: pageName(p), description, isPartOf: { "@id": SITE + "#website" }, ...(image && { primaryImageOfPage: { "@type": "ImageObject", url: image } }) };
  swap("</head>", `  <script type="application/ld+json">${JSON.stringify(page).replace(/</g, "\\u003c")}</script>\n</head>`);
  // Home's own parts stay in the file for the app but start hidden.
  swap('<html lang="en">', '<html lang="en" class="deep">');
  swap('<h1 class="sr-only" id="site-h1">', '<h1 class="sr-only" id="site-h1" hidden>');
  swap('<div id="home">', '<div id="home" style="display:none;">');
  html = html.replace(/(<img class="hero-logo[^>]*) fetchpriority="high"/, '$1 loading="lazy"');
  const li = (items) => `<ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  const high = highlightsOf(p), units = unitsOf(w, p);
  const links = linksOf(w, p).slice(1);
  swap('<div id="detail" class="detail" style="display:none;"></div>',
    `<div id="detail" class="detail"><p><a href="/">G Pen Brand Assets Portal</a></p><h1>${escapeHTML(pageName(p))}</h1><p>${escapeHTML(typeOf(p))}</p>${coverImg(p)}` +
    (p.info?.description ? `<p>${escapeHTML(p.info.description)}</p>` : "") +
    (high.length ? `<h2>Highlights</h2>${li(high.map(escapeHTML))}` : "") +
    (p.isLogo ? "" : `<h2>Assets to download</h2>${li(folderTypes(w, p).map(escapeHTML))}`) +
    (units.length ? `<h2>SKU details</h2>${li(units.map((u) => escapeHTML(skuLine(u) + (u.upc ? ", UPC " + u.upc : ""))))}` : "") +
    (links.length ? `<h2>More</h2>${li(links.map(([t, u]) => `<a href="${escapeHTML(u)}">${escapeHTML(t)}</a>`))}` : "") + "</div>");
  const bad = /undefined|\[object|NaN|\bV3\b/.exec(html.slice(html.indexOf('id="detail"'), html.indexOf('id="styleguide"')) + title + description);
  if (bad) throw new Error(`refusing to publish text containing "${bad[0]}"`);
  return html;
}

/* --------------------------------------------------------------- sitemap.xml */

// products: the ones whose page was written, dated by their newest asset.
export function buildSitemap(lastmod, products = [], now = new Date()) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(lastmod || "") ? new Date(lastmod + "T00:00:00Z") : null;
  // toISOString round trip: rejects dates that do not exist, like 2026-02-30.
  if (!d || isNaN(d) || d.toISOString().slice(0, 10) !== lastmod) throw new Error(`"${text(lastmod)}" is not a valid date`);
  if (d > now) throw new Error(`${lastmod} is in the future`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE}</loc>
    <lastmod>${lastmod}</lastmod>
  </url>${products.map((p) => `
  <url>
    <loc>${portalUrl(p)}</loc>${/^\d{4}-\d{2}-\d{2}$/.test(p.updated || "") && new Date(p.updated) <= now ? `
    <lastmod>${p.updated}</lastmod>` : ""}
  </url>`).join("")}
</urlset>
`;
}

/* ---------------------------------------------------------------------- main */

// Write beside the target, then rename: a failed write never leaves half a file.
function publish(path, body) {
  const tmp = path + ".tmp";
  try { writeFileSync(tmp, body); renameSync(tmp, path); } finally { rmSync(tmp, { force: true }); }
}

export function run(src, site, lastmod, log = console.log) {
  if (!src || !site || !existsSync(site) || resolve(src) === resolve(site)) {
    log("::warning::build-static: needs a source dir and a separate, existing site dir; nothing generated");
    return;
  }
  let data, dataError;
  try { data = loadData(src); } catch (e) { dataError = e; }
  const need = () => { if (dataError) throw dataError; return data; };
  const step = (file, make) => {
    try {
      publish(join(site, file), make());
      log(`build-static: wrote ${file}`);
    } catch (e) {
      log(`::warning::build-static: ${file} not generated (${text(e?.message || e)}); the site ships without this change`);
    }
  };
  const fixed = data ? copyCatalogs(data.w, src, site, log) : new Set();
  step("llms.txt", () => buildLlms(need(), false, fixed));
  step("llms-full.txt", () => buildLlms(need(), true, fixed));
  step("index.html", () => buildIndex(readFileSync(join(site, "index.html"), "utf8"), need()));
  // Each page is the finished home page with one product's facts swapped in.
  const written = [];
  for (const p of data?.pages || []) {
    step(pathOf(p) + "index.html", () => {
      const body = buildProductPage(readFileSync(join(site, "index.html"), "utf8"), data, p);
      mkdirSync(join(site, pathOf(p)), { recursive: true });
      written.push(p);
      return body;
    });
  }
  step("sitemap.xml", () => buildSitemap(lastmod, written));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv[2], process.argv[3], process.env.LASTMOD);
}

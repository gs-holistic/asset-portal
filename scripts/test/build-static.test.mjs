// node --test scripts/test/build-static.test.mjs
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { buildIndex, buildLlms, buildSitemap, pageTitle, highlightsOf, loadData, run, slugify } from "../build-static.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SCRIPT = join(REPO, "scripts/build-static.mjs");
const TODAY = new Date().toISOString().slice(0, 10);
const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

const catalogs = loadData(REPO).w.PORTAL_CATALOGS;

// A source dir (data only) and a site dir holding the files the workflow copies.
function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "build-static-"));
  temps.push(dir);
  const src = join(dir, "src"), site = join(dir, "_site");
  mkdirSync(join(src, "assets/data"), { recursive: true });
  mkdirSync(site);
  for (const f of ["assets.js", "synced.js"]) cpSync(join(REPO, "assets/data", f), join(src, "assets/data", f));
  for (const f of ["index.html", "sitemap.xml"]) cpSync(join(REPO, f), join(site, f));
  mkdirSync(join(src, "assets/synced/catalogs/files"), { recursive: true });
  for (const c of catalogs) writeFileSync(join(src, c.file), "pdf " + c.slug);
  return { src, site, read: (f) => readFileSync(join(site, f), "utf8"), files: () => readdirSync(site).sort() };
}
const original = (f) => readFileSync(join(REPO, f), "utf8");
function build(s, lastmod = TODAY) { const log = []; run(s.src, s.site, lastmod, (m) => log.push(m)); return log; }
const warnings = (log) => log.filter((l) => l.startsWith("::warning::"));

test("a good run writes all four files and no leftovers", () => {
  const s = sandbox();
  assert.deepEqual(warnings(build(s)), []);
  assert.deepEqual(s.files(), ["catalogs", "gpen", "index.html", "llms-full.txt", "llms.txt", "sitemap.xml"]);
});

test("every current product is listed, with links the app's router resolves", () => {
  const s = sandbox(); build(s);
  const { current } = loadData(REPO);
  for (const f of ["llms.txt", "llms-full.txt", "index.html"])
    for (const p of current) assert.ok(s.read(f).includes(`/gpen/${slugify(p.name)}/`), `${f}: ${p.name}`);
  assert.ok(s.read("index.html").includes(`id="count-badge">${current.length} products<`));
});

test("slugify is the same function as in app.js", () => {
  const src = /function slugify\(s\) \{[\s\S]*?\n {2}\}/.exec(original("assets/js/app.js"))[0];
  const appSlug = new Function(src + "; return slugify;")();
  for (const p of loadData(REPO).w.PORTAL_PRODUCTS) assert.equal(slugify(p.name), appSlug(p.name));
});

test("only #all-grid and the count badge change in index.html", () => {
  const s = sandbox(); build(s);
  const back = s.read("index.html").replace(/(id="all-grid">)<ul>.*?<\/ul>/, "$1").replace(/(id="count-badge">)[^<]*/, "$1");
  assert.equal(back, original("index.html"));
});

test("unsettled facts stay out of the llms files", () => {
  const s = sandbox(); build(s);
  const { w } = loadData(REPO);
  for (const f of ["llms.txt", "llms-full.txt"]) {
    const t = s.read(f);
    assert.doesNotMatch(t, /dropbox|\bV3\b|marketing@|undefined|3\.2 \/ 3\.6|Works with rigs|19\.95|24\.95 USD.*Grinder/i);
    assert.doesNotMatch(t, /\d+[- ](day|month|year)\b/i, "warranty terms");
    assert.ok(t.includes("https://gpen.com/pages/warranty"));
    assert.ok(t.includes("G Pen 3-Piece Slim Grinder") && !t.includes("Slim 3-Piece Grinder"));
    for (const p of w.PORTAL_PRODUCTS) for (const d of p.info.fullDescription || [])
      if (d.length > 80) assert.ok(!t.includes(d), "long description copied");
  }
  const section = (name) => s.read("llms-full.txt").split("\n### ").find((x) => x.startsWith(name + "\n"));
  assert.doesNotMatch(section("G Pen 3-Piece Slim Grinder"), /MSRP/);
  assert.doesNotMatch(section("G Pen Hydout Retro Collection"), /Retail display/);
  for (const n of ["G Pen 510 Original", "G Pen 510 Original Retro Collection"]) assert.doesNotMatch(section(n), /\dV\b/);
});

test("510 voltages are removed whatever their wording", () => {
  const h = highlightsOf({ name: "510 Original", info: { highlights: ["Three preset voltages (3.2 / 3.6 / 3.8V)", "1.8V 10-second pre-heat mode", "3.8V", "400mAh battery"] } });
  assert.deepEqual(h, ["Three preset voltages", "10-second pre-heat mode", "400mAh battery"]);
});

test("catalogs get a fixed address; one that cannot be copied keeps its old link", () => {
  const s = sandbox(), lost = catalogs[0];
  rmSync(join(s.src, lost.file));
  const log = warnings(build(s)), llms = s.read("llms.txt");
  assert.equal(log.length, 1);
  assert.ok(llms.includes(`(https://assets.gpen.com/${lost.file})`));
  assert.ok(catalogs.length > 1);
  for (const c of catalogs.slice(1)) {
    assert.ok(llms.includes(`(https://assets.gpen.com/catalogs/${c.slug}.pdf)`), c.slug);
    assert.equal(s.read(`catalogs/${c.slug}.pdf`), "pdf " + c.slug);
  }
});

test("missing or broken data: the original files ship", () => {
  for (const spoil of [
    (s) => rmSync(join(s.src, "assets/data/synced.js")),
    (s) => writeFileSync(join(s.src, "assets/data/assets.js"), "window.PORTAL_CURRENT = {"),
    (s) => writeFileSync(join(s.src, "assets/data/assets.js"), "window.PORTAL_CURRENT = { gpen: [] };"),
  ]) {
    const s = sandbox(); spoil(s);
    assert.equal(warnings(build(s)).length, 3);
    assert.deepEqual(s.files(), ["index.html", "sitemap.xml"]);
    assert.equal(s.read("index.html"), original("index.html"));
    assert.ok(s.read("sitemap.xml").includes("<lastmod>"), "the sitemap does not need the data");
  }
});

test("a current name without a product stops the lists", () => {
  const s = sandbox();
  writeFileSync(join(s.src, "assets/data/assets.js"), original("assets/data/assets.js") + '\nwindow.PORTAL_CURRENT.gpen.push("Renamed");');
  const log = warnings(build(s));
  assert.equal(log.length, 3);
  assert.match(log[0], /lists "Renamed"/);
});

test("no single empty #all-grid: index.html ships unchanged", () => {
  for (const change of [(h) => h.replace('id="all-grid"', 'id="all-grid" data-x'), (h) => h + '<div class="grid" id="all-grid"></div>']) {
    const s = sandbox(), html = change(original("index.html"));
    writeFileSync(join(s.site, "index.html"), html);
    assert.match(warnings(build(s)).join(), /index\.html not generated/);
    assert.equal(s.read("index.html"), html);
    assert.ok(s.files().includes("llms.txt"));
  }
});

test("product text is escaped and never read as a replacement pattern", () => {
  const out = buildIndex(original("index.html"), { current: [{ name: "A$&<b>", type: "x$'y" }] });
  assert.ok(out.includes("G Pen A$&amp;&lt;b&gt;</a>: x$&#39;y</li>"));
});

test("a bad date keeps the copied sitemap", () => {
  for (const bad of [undefined, "", "2026-02-30", "2026-13-01", "Dec 24", "{\"message\":\"Not Found\"}", "2099-01-01"]) {
    const s = sandbox();
    assert.match(warnings(build(s, bad ?? "")).join(), /sitemap\.xml not generated/);
    assert.equal(s.read("sitemap.xml"), original("sitemap.xml"));
    assert.throws(() => buildSitemap(bad));
  }
});

test("text that must not be published is refused", () => {
  const d = loadData(REPO);
  d.current[0].type = "Gravity V3";
  assert.throws(() => buildLlms(d, false), /refusing/);
});

test("the command always exits 0 and never writes into the source", () => {
  for (const args of [[], ["."], [".", "/no/such/dir"], [".", "."]]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: sandbox().src, encoding: "utf8" });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /::warning::/);
  }
});

test("every listed product gets its own page, and the sitemap names exactly those", () => {
  const s = sandbox(); build(s);
  const { pages, w } = loadData(REPO);
  assert.equal(pages.length, w.PORTAL_PRODUCTS.filter((p) => !p.unlisted).length);
  const seen = new Set();
  for (const p of pages) {
    const url = `https://assets.gpen.com/gpen/${slugify(p.name)}/`, h = s.read(`gpen/${slugify(p.name)}/index.html`);
    assert.equal(h.split('rel="canonical"').length, 2);
    assert.ok(h.includes(`<link rel="canonical" href="${url}" />`) && h.includes(`property="og:url" content="${url}"`), url);
    assert.ok(h.includes('<base href="/" />') && h.includes('<div id="home" style="display:none;">'));
    assert.equal((h.match(/<h1(?![^>]*hidden)/g) || []).length, 1, "one visible h1");
    for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
    const title = /<title>([^<]*)/.exec(h)[1], d = /name="description" content="([^"]*)/.exec(h)[1];
    assert.ok(!seen.has(title) && !seen.has(d), "unique title and description"); seen.add(title).add(d);
    assert.ok(d.length <= 180 && /product photos|logo files/.test(d), `${d.length}: ${d}`);
    assert.doesNotMatch(h.slice(h.indexOf('id="detail"'), h.indexOf('id="styleguide"')), /MSRP|dropbox|warranty|\$\d/i);
    assert.ok(s.read("sitemap.xml").includes(`<loc>${url}</loc>`));
  }
  assert.equal(s.read("sitemap.xml").split("<loc>").length - 1, pages.length + 1);
});

test("the page title is the one app.js sets", () => {
  const app = original("assets/js/app.js");
  assert.ok(app.includes('name + " Product Photos & Assets"') && app.includes('t + " — G Pen Brand Assets Portal"'));
  assert.equal(pageTitle({ name: "Dash II" }), "G Pen Dash II Product Photos & Assets — G Pen Brand Assets Portal");
  assert.equal(pageTitle({ name: "G Pen Logos", isLogo: true }), "G Pen Logos — G Pen Brand Assets Portal");
});

test("an index.html the pages cannot be made from: no product pages, and no sitemap entries for them", () => {
  const s = sandbox();
  writeFileSync(join(s.site, "index.html"), original("index.html").replace('<div id="home">', '<div id="home" data-x>'));
  build(s);
  assert.ok(!s.files().includes("gpen"));
  assert.equal(s.read("sitemap.xml").split("<loc>").length, 2);
});

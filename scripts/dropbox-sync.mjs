/* =============================================================================
   DROPBOX SYNC — regenerates assets/data/synced.js from real Dropbox folders.
   Runs in GitHub Actions (see .github/workflows/dropbox-sync.yml). Node 18+.

   Env (GitHub Secrets): DROPBOX_APP_KEY, DROPBOX_APP_SECRET, DROPBOX_REFRESH_TOKEN

   For each product it lists the shared folder, walks the subfolders, and builds a
   thumbnail for EVERY file:
     - images  → Dropbox get_thumbnail_v2 (jpeg)
     - svg     → the vector itself (committed, renders natively)
     - pdf     → first page rendered with pdftoppm (poppler)
     - video   → a frame grabbed with ffmpeg
   Thumbnails are content-addressed (named by Dropbox content_hash) and committed
   under assets/synced/<slug>/, so unchanged files are never re-downloaded.
   Writes window.PORTAL_SYNCED into assets/data/synced.js.

   A product that cannot be read, or that suddenly loses more than half its files,
   keeps its previous data and the run ends red. After a real large deletion, run
   the workflow by hand with "allow_shrink" ticked (env ALLOW_SHRINK=true).
   Tests: node --test scripts/test/dropbox-sync.test.mjs
   ========================================================================== */
import { writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync, unlinkSync, createWriteStream, statSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const APP_KEY = process.env.DROPBOX_APP_KEY;
const APP_SECRET = process.env.DROPBOX_APP_SECRET;
const REFRESH = process.env.DROPBOX_REFRESH_TOKEN;
if (!APP_KEY || !APP_SECRET || !REFRESH) {
  // In Actions a deleted or misnamed secret arrives as an empty string. Exiting 0
  // there would look like "no changes" every day while the portal goes stale.
  const missing = ["DROPBOX_APP_KEY", "DROPBOX_APP_SECRET", "DROPBOX_REFRESH_TOKEN"].filter((k) => !process.env[k]).join(", ");
  console.error(`${process.env.GITHUB_ACTIONS ? "::error::" : ""}Missing ${missing} — nothing to sync.`);
  process.exit(process.env.GITHUB_ACTIONS ? 1 : 0);
}
const ALLOW_SHRINK = process.env.ALLOW_SHRINK === "true";

// Products to sync: portal product name → its public Dropbox shared-folder link.
const PRODUCTS = [
  {
    // Nothing is hosted on GitHub anymore — every file downloads straight from
    // Dropbox via a per-file share link (see sharedFileLink). Only tiny SVG logos
    // are still committed since the vector itself IS the thumbnail preview.
    name: "Dash II",
    slug: "dash-ii",
    link: "https://www.dropbox.com/scl/fo/5hz9ej94k16g5fdv87gtj/AKc2Ts1QEgWfRugLZ_GoFvM?rlkey=9ueqe3ucvu30dgp6hlgixclpq&dl=0",
    // `extra`: folders shared on their own link (not inside the product folder)
    // that still belong on this product's page as one more folder.
    extra: [{ folder: "Accessories", link: "https://www.dropbox.com/scl/fo/2ti86t4i9lj9oj04mi7zl/ANnfycjeIQArNT3wPyDY1uc?rlkey=rnn9zqig9ttlditwolrpj6gh9&dl=0" }],
  },
  { name: "Dash II Retro Collection", slug: "dash-ii-retro", link: "https://www.dropbox.com/scl/fo/8v6ma41wp0239n9gk8bgp/APH4-e-BzEEPnKk2bwAbuRo?rlkey=8qvd4oxc9pn44esupi8d8tkk2&dl=0",
    extra: [{ folder: "Accessories", link: "https://www.dropbox.com/scl/fo/j0psj8tcaa5h79xyhj0p5/AGN5SFKa02pFQhogGl9nI60?rlkey=9ak6o1zingsyjybeem8cpn19z&dl=0" }] },
  { name: "Micro II", slug: "micro-ii", link: "https://www.dropbox.com/scl/fo/spharop9yvc7bnk5g3w4z/AKUC7ALBupRa8e039bvfNr4?rlkey=5560kr7brds1hco7tgeiafsbx&dl=0",
    extra: [{ folder: "Accessories", link: "https://www.dropbox.com/scl/fo/omjgtqqxhcvnk0segj7ti/AMZdzRUaT2qfFeJfYnTl3ak?rlkey=wt0v44p9fmytb3faysh486d63&dl=0" }] },
  { name: "Slim 3-Piece Grinder", slug: "slim-3-piece-grinder", link: "https://www.dropbox.com/scl/fo/8lfqlq0faeml5pqnvzoys/ADcfy5cYRTh2lHbK13o_I60?rlkey=4jjwd6s48mon6tcpis5uass3x&dl=0" },
  { name: "510 Original", slug: "510-original", link: "https://www.dropbox.com/scl/fo/mtuk2kb73ln5pv0qj68y5/AOnLPmrirA3wsvOdaA0v9rw?rlkey=e8svbeey6dql240rjqzch9qco&st=tvt2s0qf&dl=0" },
  { name: "510 Original Retro Collection", slug: "510-original-retro", link: "https://www.dropbox.com/scl/fo/shfo4arqn8cb0hgs7wbi5/AH9A3v7LBdLMtbzkJRi15zE?rlkey=4hyypo3a92gplotrlfp55rlxk&st=te4ygopg&dl=0" },
  { name: "Dash+", slug: "dash-plus", link: "https://www.dropbox.com/scl/fo/5wps4y20eqmpbzj0j4ijq/h?rlkey=5bna5as30dz79lmqumcml47x7&st=xt8upom3&dl=0",
    extra: [{ folder: "Accessories", link: "https://www.dropbox.com/scl/fo/qgh6d87l6rg1i0vgoqz4r/AECrm_6nlSUs3eIplHJnWIo?rlkey=ld27a5clcetw9t5lr34ijb9dv&dl=0" }] },
  { name: "Hydout", slug: "hydout", link: "https://www.dropbox.com/scl/fo/n9ddtzpx0x057qsdmfwoy/AHXmj-4gwaME5kQLZSmcBgw?rlkey=jy88uxm10tctjt6759gw015r4&st=frr8irpc&dl=0",
    // `variants`: another colorway's full product folder on its own link. Each of
    // its subfolders becomes "<variant> / <folder>" on this product's page (the
    // portal's color switch shows one colorway or both).
    variants: [{ name: "Khalifa Kush", link: "https://www.dropbox.com/scl/fo/xjb8alyzdwcwaj5zlg70z/AMilOjftPQdZTSlkVnkalLQ?rlkey=m3w8qfyb6z36nb4un2w88wyo7&dl=0" }] },
  { name: "Hydout Retro Collection", slug: "hydout-retro", link: "https://www.dropbox.com/scl/fo/fnsys0ijwhl2059nu45u5/AEE18ADvSJZ1RYdf0EDDk0Q?rlkey=2cz8o729ku9u1c9unhewv55wr&st=5lrpymts&dl=0" },
  { name: "Melt Hot Knife", slug: "melt", link: "https://www.dropbox.com/scl/fo/qvw93szg11i4ka3d9yuaq/AC8I-n2z09RvRGiA__rNYEs?rlkey=a0yhcy2ok0j1l4dnmk6ktwcoy&st=zx3371he&dl=0" },
  // Additional (legacy) products. `deep` = group by colorway/type and recurse the
  // shoot-folder nesting. Thumbnail-only (no commitFiles) incl. a frame for every
  // video, so every file has a thumbnail; the site stays small (files come from
  // per-file Dropbox links).
  { name: "Connect", slug: "connect", deep: true, link: "https://www.dropbox.com/scl/fo/108b34jrd9bxryx34qil6/AHQA1sD2FzvZM4XjSUvv6E8?rlkey=rjxv6cytizy3d4ffk7i5f26dq&dl=0" },
  { name: "Dash", slug: "dash", deep: true, link: "https://www.dropbox.com/scl/fo/o9sllao2v19zj39rge8yt/ALWHLAjR4-DxIJ5TaRfYw4Q?rlkey=z82vipxgfln478zz40p9lwn1s&dl=0" },
  { name: "Elite II", slug: "elite-ii", deep: true, link: "https://www.dropbox.com/scl/fo/4i3r2lru6bt3xnnx0nhh2/APkJPwAV7QjeMGe6Rs-WSZg?rlkey=bn0ejx8ho4t0m8ea7jztlx7ni&dl=0" },
  { name: "Hyer", slug: "hyer", deep: true, link: "https://www.dropbox.com/scl/fo/a6lmzsjiawgjeiwklvho0/h?rlkey=vhqm2y94vgv2kvakwvbl39fvq&dl=0" },
  { name: "Micro+", slug: "micro-plus", deep: true, link: "https://www.dropbox.com/scl/fo/2428y3p4kiyvgm9bj55x8/AECLTfW3qJHVAAAdzDuI8p8?rlkey=y343whyn7o9kj7p8t5mfwo7sx&dl=0" },
  { name: "Roam", slug: "roam", deep: true, link: "https://www.dropbox.com/scl/fo/hhscck78va88q3vriroup/AMtRY-P0vRv-cS1tHGklYVo?rlkey=hvjp5u49etu2j078wvl2e91bg&dl=0" },
  {
    // Overall G Pen brand logos (black/white/various). Powers the homepage
    // "Logos and Brand Assets" section. `flat` = folder name to bucket files
    // under if the Dropbox folder has no subfolders.
    name: "G Pen Logos",
    slug: "gpen-logos",
    link: "https://www.dropbox.com/scl/fo/gjjl69xfmfxqdxg87vym9/h?rlkey=q17pigcl81qcvr7rzcv2xpne3&st=wok0w9o7&dl=0",
    flat: "Logos",
    pngThumbs: true,
  },
  {
    // Central library of retail POP display images — matched to each product's
    // "Retail POP display" packaging card by filename (see assets.js).
    name: "POP Displays",
    slug: "pop-displays",
    link: "https://www.dropbox.com/scl/fo/z31rov1tjw0rm2fy7qssw/ABSnVsz5hLjhid95WhqyajM?rlkey=jkld2f2m07jctowd5x1ao357b&st=lmrqshh4&dl=0",
    flat: "POP Displays",
  },
  {
    // Regional catalogs + general B2B brand documents (not product-specific).
    // commitFiles: the PDFs are served same-origin so the in-site page viewer can
    // render them — Dropbox blocks both iframe embedding (frame-ancestors) and
    // cross-origin fetch (no CORS), so a Dropbox link alone can't be viewed here.
    name: "Catalogs",
    slug: "catalogs",
    link: "https://www.dropbox.com/scl/fo/dih80hjue27zsimr49uc7/AMJvOe4GB3SMc_DtFaG_2KY?rlkey=veatg0r4e2nkze7dxkxwwdgnc&dl=0",
    flat: "Catalogs",
    commitFiles: true,
  },
];

const FOLDER_ORDER = ["Product Photos", "Lifestyle Photos", "Accessories", "Web Banners", "Logos", "Social Videos", "TV Screen Videos", "Packaging", "In-Store Marketing", "Documents"];
// Normalize inconsistent Dropbox folder names to the canonical tab names above,
// so a folder called "TV Screen" or "Video" still lands in the right section.
const FOLDER_ALIAS = {
  "TV Screen": "TV Screen Videos", "TV Screens": "TV Screen Videos", "TV Videos": "TV Screen Videos",
  "Video": "Social Videos", "Videos": "Social Videos", "Social Video": "Social Videos",
  "Lifestyle": "Lifestyle Photos", "Lifestyle Photo": "Lifestyle Photos",
  "Product Photo": "Product Photos", "Product Images": "Product Photos", "E-Comm": "Product Photos",
  "Misc": "Documents", "Docs": "Documents", "Logo": "Logos",
  "In Store Marketing": "In-Store Marketing", "Instore Marketing": "In-Store Marketing",
  "In-Store Materials": "In-Store Marketing", "In Store Materials": "In-Store Marketing",
  "POS": "In-Store Marketing", "POS Materials": "In-Store Marketing", "Point of Sale": "In-Store Marketing",
  "Retail Marketing": "In-Store Marketing", "In Store": "In-Store Marketing",
  "Web Banner": "Web Banners", "Banners": "Web Banners", "Banner": "Web Banners",
  "Website Banners": "Web Banners", "Website Banner": "Web Banners",
  "Web Banner Ads": "Web Banners", "Banner Ads": "Web Banners", "Digital Banners": "Web Banners",
};
const MAX_COMMIT = 50 * 1024 * 1024;   // commit originals up to 50 MB (bigger files → Dropbox)
const RASTER = /\.(jpe?g|png|gif|webp|bmp|tiff?)$/i;   // Dropbox can thumbnail these directly
const VIDEO = /\.(mp4|mov|m4v|webm|avi|mkv)$/i;

function dlLink(link) { return /[?&]dl=/.test(link) ? link.replace(/([?&]dl=)\d/, "$11") : link + (link.includes("?") ? "&dl=1" : "?dl=1"); }
function ext(name) { return (name.split(".").pop() || "").toLowerCase(); }
function typeOf(e) {
  if (e === "svg") return "vector";
  if (RASTER.test("." + e)) return "image";
  if (VIDEO.test("." + e)) return "video";
  if (e === "pdf") return "pdf";
  return "file";
}

// The token call gets the same retry as rpc() below: on 2026-10-12 the 06:40
// scheduled run died on a single 500 from the OAuth endpoint before syncing anything.
async function getToken() {
  let last;
  for (let attempt = 1; attempt <= RPC_TRIES; attempt++) {
    let r;
    try {
      r = await fetch("https://api.dropbox.com/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic " + Buffer.from(`${APP_KEY}:${APP_SECRET}`).toString("base64") },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: REFRESH }),
      });
    } catch (e) {
      last = new Error("token network error: " + e.message);
      if (attempt === RPC_TRIES) break;
      await sleep(backoffMs(attempt));
      continue;
    }
    if (r.ok) return (await r.json()).access_token;
    last = new Error("token " + r.status + " " + (await r.text()));
    if (!(r.status >= 500 || r.status === 429) || attempt === RPC_TRIES) break;
    console.warn(`  token ${r.status} — retry ${attempt}/${RPC_TRIES - 1}`);
    await sleep(backoffMs(attempt));
  }
  throw last;
}

// A full sync makes a few thousand RPC calls. Dropbox intermittently answers one
// of them with a 500 ("unexpected error occurred") or throttles with a 429, and
// because every call used to be fatal, a single blip threw away the entire run —
// that is what broke the 08:01, 12:38, 13:52 and 14:43 syncs on 2026-08-10.
// Retry the transient classes with backoff; genuine errors (401 bad token, 409
// path not found) still fail fast, because retrying those is pointless.
const RPC_TRIES = 5;
async function rpc(tok, endpoint, body) {
  let last;
  for (let attempt = 1; attempt <= RPC_TRIES; attempt++) {
    let r;
    try {
      r = await fetch("https://api.dropboxapi.com/2/" + endpoint, {
        method: "POST",
        headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (e) {
      // Network-level failure (DNS, socket reset) — also worth retrying.
      last = new Error(endpoint + " network error: " + e.message);
      if (attempt === RPC_TRIES) break;
      await sleep(backoffMs(attempt));
      continue;
    }
    if (r.ok) return r.json();

    const text = await r.text();
    last = new Error(endpoint + " " + r.status + " " + text);
    const retryable = r.status >= 500 || r.status === 429;
    if (!retryable || attempt === RPC_TRIES) break;

    // Dropbox sends Retry-After on 429; respect it when present.
    const ra = Number(r.headers.get("retry-after"));
    const wait = Number.isFinite(ra) && ra > 0 ? ra * 1000 : backoffMs(attempt);
    console.warn(`  ${endpoint} ${r.status} — retry ${attempt}/${RPC_TRIES - 1} in ${Math.round(wait / 1000)}s`);
    await sleep(wait);
  }
  throw last;
}
function backoffMs(attempt) { return Math.min(30000, 1000 * 2 ** (attempt - 1)); }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// Retry for the per-file calls (thumbnail, download, share link). `attemptFn` does
// one full attempt, body included, and returns the Response. 5xx, 429 and network
// errors are retried. The last failure is returned (or thrown) as is. These calls
// run once per file, so the retries share one time budget: during a Dropbox outage
// the waits would otherwise add up past the job's time limit and lose the whole run.
const FILE_TRIES = 3;
const RETRY_BUDGET_MS = 5 * 60 * 1000;
let retryMs = 0;
async function withRetry(what, attemptFn) {
  for (let attempt = 1; ; attempt++) {
    const started = Date.now();
    let r = null, err = null;
    try { r = await attemptFn(); } catch (e) { err = e; }
    if (r && !(r.status >= 500 || r.status === 429)) return r;
    if (attempt >= FILE_TRIES || retryMs >= RETRY_BUDGET_MS) {
      if (err) throw err;
      return r;
    }
    const ra = r ? Number(r.headers.get("retry-after")) : 0;
    const wait = ra > 0 ? Math.min(30000, ra * 1000) : backoffMs(attempt);
    if (r && r.body) await r.body.cancel().catch(() => {});
    console.warn(`  ${what} ${r ? r.status : err.message} — retry ${attempt}/${FILE_TRIES - 1} in ${Math.round(wait / 1000)}s`);
    await sleep(wait);
    retryMs += Date.now() - started;
    if (retryMs >= RETRY_BUDGET_MS) console.error("::warning::Too many failed Dropbox file calls — no more retries for single files in this run");
  }
}

// Create (or fetch the existing) direct download link for ONE file, so the portal
// downloads it straight from Dropbox — nothing large is hosted on GitHub. `id` is
// the file's Dropbox id ("id:..."). Returns null on failure (caller falls back to
// the folder link).
async function sharedFileLink(tok, id) {
  const post = (endpoint, body) => withRetry(endpoint, () => fetch("https://api.dropboxapi.com/2/" + endpoint, {
    method: "POST",
    headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
  const r = await post("sharing/create_shared_link_with_settings", { path: id });
  if (r.ok) return (await r.json()).url;
  const e = await r.json().catch(() => ({}));
  if (e && e.error && e.error[".tag"] === "shared_link_already_exists") {
    const meta = e.error.shared_link_already_exists && e.error.shared_link_already_exists.metadata;
    if (meta && meta.url) return meta.url;
    const r2 = await post("sharing/list_shared_links", { path: id, direct_only: true });
    if (r2.ok) { const j = await r2.json(); if (j.links && j.links[0]) return j.links[0].url; }
    return null;
  }
  warnOnce("link", "shared link failed " + r.status + ": " + JSON.stringify(e).slice(0, 160));
  return null;
}

async function listFolder(tok, link, path) {
  let res = await rpc(tok, "files/list_folder", { path, shared_link: { url: link } });
  let entries = res.entries;
  while (res.has_more) {
    res = await rpc(tok, "files/list_folder/continue", { cursor: res.cursor });
    entries = entries.concat(res.entries);
  }
  return entries;
}

// Recursively collect every file under `base`, labelling each with its path
// relative to `base` (e.g. "Renders / MJ Arsenal · 10mm_Female"). Used for `deep`
// products whose Dropbox folders nest several levels (colorway → type → shoot).
async function collectDeep(tok, link, base, label) {
  const entries = await listFolder(tok, link, base);
  let files = [];
  for (const e of entries) {
    if (e[".tag"] === "file") {
      e.relPath = base + "/" + e.name;
      e.displayName = (label ? label + " · " : "") + e.name.replace(/\.[^.]+$/, "");
      files.push(e);
    } else if (e[".tag"] === "folder") {
      files = files.concat(await collectDeep(tok, link, base + "/" + e.name, label ? label + " / " + e.name : e.name));
    }
  }
  return files;
}

// Prints the first failure of each kind; the totals are printed at the end.
let warned = {};
function warnOnce(key, msg) { if (!warned[key]) console.error(msg); warned[key] = (warned[key] || 0) + 1; }

// A yellow annotation on the run. This repository and its logs are public, so give
// counts here, never the names of files that are not published (they may be
// unannounced). Escaped the way workflow commands require.
function annotate(msg) { console.error("::warning::" + msg.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")); }

// Dropbox passes call parameters in the "Dropbox-API-Arg" HTTP header, which must
// be ASCII. Filenames often contain non-ASCII (e.g. macOS screenshots use U+202F,
// a narrow no-break space, before AM/PM), so escape every non-ASCII char to \uXXXX
// per Dropbox's HTTP-header-safe JSON requirement.
function apiArg(obj) {
  return JSON.stringify(obj).replace(/[\u0080-\uffff]/g, function (c) {
    return "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0");
  });
}

// Dropbox-rendered thumbnail (raster images only) → writes jpeg to outFile.
async function thumbV2(tok, link, path, outFile) {
  let jpeg;
  const r = await withRetry("thumbnail", async () => {
    const res = await fetch("https://content.dropboxapi.com/2/files/get_thumbnail_v2", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + tok,
        "Dropbox-API-Arg": apiArg({ resource: { ".tag": "link", url: link, path }, format: "jpeg", size: "w640h480", mode: "fitone_bestfit" }),
      },
    });
    if (res.ok) jpeg = Buffer.from(await res.arrayBuffer());
    return res;
  });
  if (!r.ok) { warnOnce("thumbV2", "thumbnail failed " + r.status + ": " + (await r.text()).slice(0, 200)); return false; }
  writeFileSync(outFile, jpeg);
  return true;
}

// Download a file from the shared link to disk (streamed — safe for big videos).
// It lands in a .part file and is renamed only once it has the size Dropbox listed,
// so a dropped connection can never leave a cut-off PDF under its final name.
async function downloadFile(tok, link, path, outFile, size) {
  const part = outFile + ".part";
  try {
    const r = await withRetry("download", async () => {
      const res = await fetch("https://content.dropboxapi.com/2/sharing/get_shared_link_file", {
        method: "POST",
        headers: { Authorization: "Bearer " + tok, "Dropbox-API-Arg": apiArg({ url: link, path }) },
      });
      if (!res.ok) return res;
      await pipeline(Readable.fromWeb(res.body), createWriteStream(part));
      const got = statSync(part).size;
      if (Number.isFinite(size) && got !== size) throw new Error(`incomplete download (${got} of ${size} bytes)`);
      return res;
    });
    if (!r.ok) { warnOnce("dl", "download failed " + r.status + ": " + (await r.text()).slice(0, 200)); return false; }
    renameSync(part, outFile);
    return true;
  } finally { rmSync(part, { force: true }); }
}

function videoFrame(src, out) {
  for (const args of [["-y", "-ss", "1", "-i", src, "-frames:v", "1", "-vf", "scale=640:-1", out],
                      ["-y", "-i", src, "-frames:v", "1", "-vf", "scale=640:-1", out]]) {
    try { execFileSync("ffmpeg", args, { stdio: "ignore" }); if (existsSync(out)) return true; } catch { /* try next */ }
  }
  return false;
}

function pdfFirstPage(src, outBase) {
  try { execFileSync("pdftoppm", ["-jpeg", "-singlefile", "-scale-to", "640", src, outBase], { stdio: "ignore" }); return existsSync(outBase + ".jpg"); }
  catch (e) { warnOnce("pdf", "pdftoppm failed: " + e.message); return false; }
}

// White/light logos are invisible on the default white thumbnail — composite
// the (usually transparent) art onto a dark neutral gray so it shows. ImageMagick
// reads PNG/SVG/AI/PDF; `[0]` takes the first page/layer.
const LIGHT = /white/i;
function grayThumb(src, out, e) {
  try {
    if (e === "ai" || e === "pdf" || e === "eps") {
      // Illustrator/PDF render onto an opaque white artboard via Ghostscript's
      // default device, hiding the gray. Render with pngalpha (transparent) first,
      // then composite the art onto gray.
      const png = out + ".src.png";
      execFileSync("gs", ["-q", "-dNOPAUSE", "-dBATCH", "-dSAFER", "-sDEVICE=pngalpha", "-r150", "-dFirstPage=1", "-dLastPage=1", "-o", png, src], { stdio: "ignore" });
      execFileSync("convert", ["-background", "#3f3f46", png, "-flatten", "-resize", "640x480>", out], { stdio: "ignore" });
      try { unlinkSync(png); } catch {}
    } else {
      execFileSync("convert", ["-background", "#3f3f46", src + "[0]", "-flatten", "-resize", "640x480>", out], { stdio: "ignore" });
    }
    return existsSync(out);
  } catch (err) { warnOnce("gray", "gray thumb failed: " + err.message); return false; }
}

// Sidecar / OS files that are never assets (Lightroom .xmp, macOS ._ forks…).
const JUNK = /(\.xmp|\.ds_store|^thumbs\.db|^desktop\.ini)$|^\._/i;

// A thumbnail that came out one flat color (white art on a white artboard, an
// empty Illustrator render, a black first video frame) reads as a broken tile.
// Measured once per thumbnail and cached in _links.json under "blank:<name>".
function isBlank(file, cache) {
  const k = "blank:" + file.split("/").pop();
  if (k in cache) return cache[k];
  let flat = false;
  try {
    const out = execFileSync("convert", [file, "-colorspace", "gray", "-format", "%[fx:maxima-minima]", "info:"], { encoding: "utf8" });
    flat = parseFloat(out) < 0.04;
  } catch { flat = false; }
  cache[k] = flat; return flat;
}

// A 360px copy of each JPEG thumbnail for the folder file grid (cells are
// ~150px; the 640px thumb stays for covers and the lightbox). ~14 KB vs ~70 KB.
function smallThumb(dir, tn) {
  const sn = tn.replace(/\.jpg$/, "-s.jpg");
  if (sn === tn) return null;
  if (!existsSync(join(dir, sn))) {
    try { execFileSync("convert", [join(dir, tn), "-resize", "360x360>", "-strip", "-quality", "78", "-interlace", "Plane", join(dir, sn)], { stdio: "ignore" }); }
    catch (err) { warnOnce("small", "small thumb failed: " + err.message); }
  }
  return existsSync(join(dir, sn)) ? sn : null;
}

const tok = await getToken();
const synced = {};

// The last published data, so a product whose sync FAILS keeps what it had
// instead of dropping out of the portal (and so one revoked link can't stop
// the other 18 products updating).
let previous = {};
try {
  const src = readFileSync("assets/data/synced.js", "utf8");
  previous = JSON.parse(src.slice(src.indexOf("=") + 1).trim().replace(/;\s*$/, ""));
} catch { previous = {}; }
const skipped = [];

// Everything is committed after the last product, and the job is stopped at 45
// minutes, so one huge upload would save nothing, every day. Stop starting products
// at 30: the ones that are done get published, and the next run does the rest.
const STARTED = Date.now(), BUDGET_MS = Number(process.env.SYNC_BUDGET_MS || 30 * 60 * 1000);

for (const p of PRODUCTS) {
 try {
  if (Date.now() - STARTED >= BUDGET_MS) throw new Error("time budget reached, the next run continues");
  const dir = join("assets", "synced", p.slug);
  mkdirSync(dir, { recursive: true });
  const keep = new Set();   // thumbnail filenames referenced this run (for pruning)
  const tmp = join(dir, "_tmp");

  const top = await listFolder(tok, p.link, "");
  // A `flat` product (Logos, POP Displays, Catalogs) is ONE bucket of the files
  // at its root. Treating a stray subfolder ("Archive 2025") as the product's
  // folder list would hide every root file — all 8 catalogs — and prune their
  // committed PDFs. Ignore subfolders there instead.
  const subs = p.flat ? [] : top.filter((e) => e[".tag"] === "folder").map((e) => e.name);
  if (p.flat && top.some((e) => e[".tag"] === "folder")) {
    const ignored = top.filter((e) => e[".tag"] === "folder").map((e) => e.name);
    annotate(`${p.name}: ${ignored.length} subfolder(s) not read, only files at the top level are published`);
  }
  // Files the walk below does not reach. They are only reported, never published
  // automatically: a deeper folder may hold working files.
  const looseFiles = (list) => list.filter((e) => e[".tag"] === "file" && !JUNK.test(e.name)).map((e) => e.name);
  const loose = subs.length ? looseFiles(top) : [];
  const unread = [];
  // Dropbox id per top-level subfolder — used to mint a per-folder shared link so
  // "Download folder" pulls that whole folder as a .zip (not just the first file).
  const folderId = {};
  top.filter((e) => e[".tag"] === "folder").forEach((e) => { folderId[e.name] = e.id; });

  // Folders with subfolders use them as asset groups (like Dash II); a flat
  // folder buckets its files under `flat` (e.g. the logo set).
  const folderSpecs = [];
  if (subs.length) {
    // Map each Dropbox subfolder to its canonical display name, then order by
    // the canonical tab order (aliased/unknown names fall to the end).
    const specs = subs.map((raw) => ({ raw, disp: FOLDER_ALIAS[raw] || raw }));
    specs.sort((a, b) => {
      var ia = FOLDER_ORDER.indexOf(a.disp), ib = FOLDER_ORDER.indexOf(b.disp);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    for (const { raw, disp } of specs) {
      if (p.deep) {
        // Depth-2 grouping: one folder per "Colorway / Type" so a big product isn't
        // one giant mixed folder. Files nested deeper (shoot folders) flatten into
        // their type, labelled by sub-path.
        // Use the raw Dropbox folder names here (not the canonical alias) so an
        // aliased parent + same-named child don't collapse to "X / X".
        const entries = await listFolder(tok, p.link, "/" + raw);
        const direct = entries.filter((e) => e[".tag"] === "file");
        if (direct.length) {
          direct.forEach((f) => { f.relPath = "/" + raw + "/" + f.name; f.displayName = f.name.replace(/\.[^.]+$/, ""); });
          // Carry the folder id: without it folderLinks falls back to the whole-
          // product link, and "Download folder" degrades to one hidden iframe per
          // file (335 on Hyer's biggest folder) instead of a single zip.
          folderSpecs.push({ name: raw, prefix: "/" + raw, files: direct, id: folderId[raw] });
        }
        for (const ss of entries.filter((e) => e[".tag"] === "folder")) {
          const sub = await collectDeep(tok, p.link, "/" + raw + "/" + ss.name, "");
          if (sub.length) folderSpecs.push({ name: raw + " / " + ss.name, prefix: "/" + raw + "/" + ss.name, files: sub, id: ss.id });
        }
        continue;
      }
      const entries = await listFolder(tok, p.link, "/" + raw);
      const files = [];
      for (const e of entries) if (e[".tag"] === "file") { e.relPath = "/" + raw + "/" + e.name; files.push(e); }
      // Walk one nested level (e.g. per-color variant folders under Product Photos)
      // and flatten those files into the parent group, labelled by their folder.
      for (const ss of entries.filter((e) => e[".tag"] === "folder")) {
        const inner = await listFolder(tok, p.link, "/" + raw + "/" + ss.name);
        for (const d of inner) if (d[".tag"] === "folder") unread.push(raw + "/" + ss.name + "/" + d.name);
        const nested = inner.filter((e) => e[".tag"] === "file");
        for (const nf of nested) {
          nf.relPath = "/" + raw + "/" + ss.name + "/" + nf.name;
          nf.displayName = ss.name + " · " + nf.name.replace(/\.[^.]+$/, "");
          files.push(nf);
        }
      }
      folderSpecs.push({ name: disp, prefix: "/" + raw, files, id: folderId[raw] });
    }
  } else {
    folderSpecs.push({ name: p.flat || "Files", prefix: "", files: top.filter((e) => e[".tag"] === "file") });
  }

  // Colorway variants: walk the variant's own product folder the same way (one
  // nested level flattened), each folder named "<variant> / <canonical name>".
  for (const v of p.variants || []) {
    const vtop = await listFolder(tok, v.link, "");
    for (const n of looseFiles(vtop)) loose.push(v.name + "/" + n);
    const vsubs = vtop.filter((e) => e[".tag"] === "folder").map((e) => ({ raw: e.name, disp: FOLDER_ALIAS[e.name] || e.name, id: e.id }));
    vsubs.sort((a, b) => {
      var ia = FOLDER_ORDER.indexOf(a.disp), ib = FOLDER_ORDER.indexOf(b.disp);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    for (const { raw, disp, id } of vsubs) {
      const files = await collectDeep(tok, v.link, "/" + raw, "");
      // collectDeep labels nothing at depth 1; keep plain names there like the main walk.
      files.forEach((f) => { if (f.relPath.split("/").length === 3) delete f.displayName; });
      folderSpecs.push({ name: v.name + " / " + disp, prefix: "/" + raw, files, id, link: v.link });
    }
  }

  // Extra folders on their own share link: every file under it (any depth) is
  // one folder on the page; downloads, thumbnails and the folder zip use that link.
  for (const x of p.extra || []) {
    const files = await collectDeep(tok, x.link, "", "");
    folderSpecs.push({ name: x.folder, prefix: "", files, link: x.link, folderLink: x.link });
  }
  if (loose.length) annotate(`${p.name}: ${loose.length} file(s) not published because they sit outside the subfolders`);
  if (unread.length) annotate(`${p.name}: ${unread.length} folder(s) nested too deep, not read`);

  // Newest file date in the product, so the portal's "updated …" line tracks
  // Dropbox instead of a hand-set date that never moves.
  const newest = folderSpecs.flatMap((sp) => sp.files).map((f) => f.server_modified || "").sort().pop() || "";

  // "Product Photos/Accessories" often holds the same files as the product's own
  // Accessories link. List them once, under Accessories. A file that is only in the
  // nested folder stays. (An extra link that fails throws above, so nothing is lost.)
  const extraHashes = new Set(folderSpecs.filter((sp) => sp.folderLink && sp.name === "Accessories")
    .flatMap((sp) => sp.files).filter((f) => f.content_hash && !JUNK.test(f.name)).map((f) => f.content_hash));
  if (extraHashes.size) for (const sp of folderSpecs) {
    if (sp.link) continue;   // only folders inside the product's main link
    sp.files = sp.files.filter((f) => !(/^\/[^/]+\/accessories\/[^/]+$/i.test(f.relPath || "") && extraHashes.has(f.content_hash)));
  }

  // A folder that suddenly lists (almost) empty is far more often a moved folder or
  // a bad listing than a real deletion, and publishing it would blank the product.
  // Checked before any download, so a refused product leaves no stray files behind.
  const was = Object.values((previous[p.name] || {}).folders || {}).reduce((n, a) => n + a.length, 0);
  const now = folderSpecs.reduce((n, sp) => n + sp.files.filter((f) => !JUNK.test(f.name)).length, 0);
  if ((was > 0 && now === 0) || (was >= 5 && now < was / 2)) {
    const msg = `file count dropped from ${was} to ${now}`;
    if (!ALLOW_SHRINK) throw new Error(msg + '. If that is a real deletion, run the "Dropbox sync" workflow by hand with allow_shrink ticked');
    annotate(`${p.name}: ${msg}, published because allow_shrink is on`);
  }
  // Below that cutoff a whole colorway can still go missing. Say so. These names were
  // already public, so the log gives nothing away.
  const full = new Set(folderSpecs.filter((sp) => sp.files.some((f) => !JUNK.test(f.name))).map((sp) => sp.name));
  for (const [name, list] of Object.entries((previous[p.name] || {}).folders || {}))
    if (list.length && !full.has(name)) annotate(`${p.name}: folder "${name}" (${list.length} files) is no longer published: emptied, renamed or moved in Dropbox`);

  const filesDir = join(dir, "files");
  mkdirSync(filesDir, { recursive: true });
  const keepFiles = new Set();   // committed original filenames (under files/)

  // Per-file Dropbox download links, cached by file id so we only hit the sharing
  // API for new/changed files (not every file every run). Committed as _links.json.
  const linkCacheFile = join(dir, "_links.json");
  const linkCache = existsSync(linkCacheFile) ? JSON.parse(readFileSync(linkCacheFile, "utf8")) : {};
  keep.add("_links.json");

  const folders = {};
  for (const spec of folderSpecs) {
    const files = spec.files;
    const L = spec.link || p.link;   // the share link these paths are relative to
    files.sort((a, b) => (a.displayName || a.name).localeCompare(b.displayName || b.name, undefined, { numeric: true }));
    const out = [];
    // "Front (1).png" byte-identical to another file in the folder is an accidental
    // second upload ("Front.png" can sort either side of it, so collect first).
    const COPY = /\s\(\d+\)\.[^.]+$/;
    const originals = new Set(files.filter((f) => !COPY.test(f.name)).map((f) => f.content_hash));
    for (const f of files) {
      if (JUNK.test(f.name)) continue;
      if (COPY.test(f.name) && f.content_hash && originals.has(f.content_hash)) continue;
      const e = ext(f.name), type = typeOf(e), path = f.relPath || (spec.prefix + "/" + f.name);
      const hash = f.content_hash, size = f.size || 0;
      let thumb = null, fileRel = null;
      try {
        // Commit the real original (so the browser can download/zip it in
        // portal) for commitFiles products; always commit tiny SVGs since the
        // vector itself is the preview. Everything else is thumbnail-only.
        if (size <= MAX_COMMIT && type !== "video" && (p.commitFiles || type === "vector")) {
          const cf = `${hash}.${e}`;
          if (!existsSync(join(filesDir, cf))) await downloadFile(tok, L, path, join(filesDir, cf), f.size);
          if (existsSync(join(filesDir, cf))) { fileRel = `assets/synced/${p.slug}/files/${cf}`; keepFiles.add(cf); }
        }
        const localOrig = fileRel ? join(filesDir, `${hash}.${e}`) : null;

        // White/light logos → composite onto gray (baked into the thumbnail) so
        // they're visible. Distinct `-lt.jpg` name so old white thumbs get pruned.
        if (LIGHT.test(f.name) && type !== "video") {
          const tn = hash + "-lt2.jpg";
          if (!existsSync(join(dir, tn))) {
            const src = localOrig || (await downloadFile(tok, L, path, tmp + "." + e, f.size) ? tmp + "." + e : null);
            if (src) { grayThumb(src, join(dir, tn), e); if (src === tmp + "." + e) unlinkSync(src); }
          }
          if (existsSync(join(dir, tn))) { thumb = `assets/synced/${p.slug}/${tn}`; keep.add(tn); }
        }

        // Thumbnail (reuses the committed original when we have it). Skipped when
        // the gray light-logo composite above already produced one.
        if (thumb) {
          /* light composite done */
        } else if (type === "vector") {
          thumb = fileRel;  // the SVG itself renders as the preview
        } else if (type === "image" && p.pngThumbs) {
          // Logos: transparent PNG thumbnails. Dropbox's thumbnail service flattens
          // alpha to white, so resize the original with ImageMagick to keep it.
          const tn = hash + "-tr.png";
          if (!existsSync(join(dir, tn))) {
            const src = (await downloadFile(tok, L, path, tmp + "." + e, f.size)) ? tmp + "." + e : null;
            if (src) {
              try { execFileSync("convert", [src + "[0]", "-resize", "640x480>", join(dir, tn)], { stdio: "ignore" }); }
              catch (e2) { warnOnce("pngthumb", "png thumb failed: " + e2.message); }
              try { unlinkSync(src); } catch {}
            }
          }
          if (existsSync(join(dir, tn))) { thumb = `assets/synced/${p.slug}/${tn}`; keep.add(tn); }
        } else if (type === "image") {
          const tn = hash + ".jpg";
          if (!existsSync(join(dir, tn))) await thumbV2(tok, L, path, join(dir, tn));
          if (existsSync(join(dir, tn))) { thumb = `assets/synced/${p.slug}/${tn}`; keep.add(tn); }
        } else if (type === "pdf" || e === "ai") {
          const tn = hash + ".jpg";
          if (!existsSync(join(dir, tn))) {
            const src = localOrig || (await downloadFile(tok, L, path, tmp + ".pdf", f.size) ? tmp + ".pdf" : null);
            if (src) { pdfFirstPage(src, join(dir, hash)); if (src === tmp + ".pdf") unlinkSync(src); }
          }
          if (existsSync(join(dir, tn))) { thumb = `assets/synced/${p.slug}/${tn}`; keep.add(tn); }
        } else if (type === "video") {
          const tn = hash + ".jpg";
          if (!existsSync(join(dir, tn))) {
            const src = localOrig || (await downloadFile(tok, L, path, tmp + "." + e, f.size) ? tmp + "." + e : null);
            if (src) { videoFrame(src, join(dir, tn)); if (src === tmp + "." + e) unlinkSync(src); }
          }
          if (existsSync(join(dir, tn))) { thumb = `assets/synced/${p.slug}/${tn}`; keep.add(tn); }
        }
        // Blank thumbnail: retry once on gray (white art in a file not named
        // "white"), else drop it so the tile shows its file-type icon.
        if (thumb && /\.jpg$/.test(thumb) && isBlank(thumb, linkCache)) {
          let fixed = false;
          if (!/-lt2\.jpg$/.test(thumb) && type !== "video") {
            const tn = hash + "-lt2.jpg";
            if (!existsSync(join(dir, tn))) {
              const src = localOrig || (await downloadFile(tok, L, path, tmp + "." + e, f.size) ? tmp + "." + e : null);
              if (src) { grayThumb(src, join(dir, tn), e); if (src === tmp + "." + e) unlinkSync(src); }
            }
            if (existsSync(join(dir, tn)) && !isBlank(join(dir, tn), linkCache)) { thumb = `assets/synced/${p.slug}/${tn}`; keep.add(tn); fixed = true; }
          }
          if (!fixed) thumb = null;
        }
      } catch (err) { warnOnce("gen-" + type, "asset error (" + f.name + "): " + err.message); }
      // The in-site viewer needs this copy. Outside the try above on purpose: it must
      // reach the product's catch, which keeps the previous data (nothing pruned yet).
      if (p.commitFiles && size <= MAX_COMMIT && type !== "video" && !fileRel) throw new Error(`could not download "${f.name}"`);
      let thumbS = null;
      if (thumb && /\.jpg$/.test(thumb)) {
        const sn = smallThumb(dir, thumb.split("/").pop());
        if (sn) { thumbS = `assets/synced/${p.slug}/${sn}`; keep.add(sn); }
      }

      // Per-file download link (cached). Every file downloads straight from
      // Dropbox; if the link can't be made, fall back to the folder link.
      let dlUrl = linkCache[f.id];
      if (!dlUrl && f.id) {
        try { dlUrl = await sharedFileLink(tok, f.id); } catch { dlUrl = null; }
        if (dlUrl) linkCache[f.id] = dlUrl;
      }

      out.push({ name: f.displayName || f.name.replace(/\.[^.]+$/, ""), type, format: e.toUpperCase(), url: dlUrl || L, thumb, ...(thumbS ? { thumbS } : {}), file: fileRel });
    }
    if (out.length) folders[spec.name] = (folders[spec.name] || []).concat(out);  // concat so aliased names merge
  }

  // Per-folder Dropbox share link (cached by folder id) so "Download folder"
  // zips exactly that folder. Falls back to the whole-product link when a folder
  // has no id (deep/nested groupings) or the link can't be created.
  const folderLinks = {};
  for (const spec of folderSpecs) {
    if (!folders[spec.name] || folderLinks[spec.name]) continue;
    if (spec.folderLink) { folderLinks[spec.name] = dlLink(spec.folderLink); continue; }
    let fl = spec.id ? linkCache[spec.id] : null;
    if (!fl && spec.id) {
      try { fl = await sharedFileLink(tok, spec.id); } catch { fl = null; }
      if (fl) linkCache[spec.id] = fl;
    }
    folderLinks[spec.name] = dlLink(fl || spec.link || p.link);
  }

  // Prune thumbnails / originals for files that no longer exist.
  for (const fn of readdirSync(dir)) if (fn !== "files" && !keep.has(fn)) { try { unlinkSync(join(dir, fn)); } catch {} }
  for (const fn of readdirSync(filesDir)) if (!keepFiles.has(fn)) { try { unlinkSync(join(filesDir, fn)); } catch {} }

  writeFileSync(linkCacheFile, JSON.stringify(linkCache));

  // Whole-folder link per colorway variant, whose folder is outside p.link.
  const variantLinks = Object.fromEntries((p.variants || []).map((v) => [v.name, dlLink(v.link)]));
  synced[p.name] = { folders, dropbox: dlLink(p.link), folderLinks, ...(p.variants ? { variantLinks } : {}), ...(newest ? { updated: newest.slice(0, 10) } : {}) };
  const total = Object.values(folders).reduce((n, a) => n + a.length, 0);
  const withThumb = Object.values(folders).reduce((n, a) => n + a.filter((x) => x.thumb).length, 0);
  const withLink = Object.values(folders).reduce((n, a) => n + a.filter((x) => /scl\/fi\//.test(x.url)).length, 0);
  console.log(`${p.name}: ${folderSpecs.length} folders, ${total} files, ${withThumb} thumbnails, ${withLink} per-file links`);
 } catch (e) {
  // Nothing was pruned for this product (pruning runs only after a full walk),
  // so its committed thumbnails still match the data carried forward here.
  console.error(`::error::${p.name} skipped — ${e.message}`);
  if (previous[p.name]) synced[p.name] = previous[p.name];
  skipped.push(p.name);
 }
}

writeFileSync("assets/data/synced.js", "window.PORTAL_SYNCED = " + JSON.stringify(synced, null, 2) + ";\n");
console.log("Wrote assets/data/synced.js");
const failures = Object.entries(warned).map(([k, n]) => `${k} ${n}`).join(", ");
if (failures) console.error(`Failures by kind (only the first of each is shown above): ${failures}`);
// Publish what did sync, then let the workflow fail AFTER committing so a broken
// link still surfaces as a red run (and an email) instead of silently aging.
if (skipped.length) {
  console.error(`\n! ${skipped.length} product(s) kept their previous data: ${skipped.join(", ")}`);
  if (process.env.RUNNER_TEMP) writeFileSync(join(process.env.RUNNER_TEMP, "sync-skipped.txt"), skipped.join("\n") + "\n");
}

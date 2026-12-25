/* Runs the real sync script, and the workflow's own push and check steps, against a
   fake Dropbox and a throwaway git remote. Never contacts Dropbox or GitHub.
     node --test scripts/test/dropbox-sync.test.mjs
   To try another version, set SYNC_SCRIPT and SYNC_WORKFLOW to its files. */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url)), ROOT = resolve(HERE, "../..");
const SCRIPT = process.env.SYNC_SCRIPT || join(ROOT, "scripts/dropbox-sync.mjs");
const WORKFLOW = process.env.SYNC_WORKFLOW || join(ROOT, ".github/workflows/dropbox-sync.yml");
const src = readFileSync(SCRIPT, "utf8"), yml = readFileSync(WORKFLOW, "utf8");

// Share links straight from the script's PRODUCTS list.
const productBlock = (slug) => src.slice(src.indexOf(`slug: "${slug}"`)).split(/slug: "/)[1];
const linksOf = (slug) => [...productBlock(slug).matchAll(/link: "([^"]+)"/g)].map((m) => m[1]);
const ALL = [...src.matchAll(/slug: "([^"]+)"/g)].map((m) => m[1]);
const [DASH, DASH_ACC] = linksOf("dash-ii"), [HYDOUT, KK] = linksOf("hydout"), [CATALOGS] = linksOf("catalogs"), [CONNECT] = linksOf("connect");
const FLAT = ["gpen-logos", "pop-displays", "catalogs"];

// A step's shell script, exactly as the workflow has it.
function step(name) {
  const text = yml.slice(yml.indexOf(`- name: ${name}`)).split("run: |\n")[1];
  const lines = [];
  for (const l of text.split("\n")) { if (l && !l.startsWith("          ")) break; lines.push(l.slice(10)); }
  return lines.join("\n");
}

let serial = 0;
const file = (dir, name, o = {}) => ({ dir, name, id: "id:f" + name + dir, hash: "h" + (++serial), size: 5, modified: "2026-01-02T00:00:00Z", ...o });
const files = (dir, n, ext = "jpg", tag = "p") => Array.from({ length: n }, (_, i) => file(dir, `${tag}_${i}.${ext}`, { hash: `h${tag}${dir.replace(/\W/g, "")}${i}${ext}` }));

function base() {
  const links = {};
  for (const slug of ALL) links[linksOf(slug)[0]] = FLAT.includes(slug)
    ? { folders: [], files: files("", slug === "catalogs" ? 8 : 3, slug === "catalogs" ? "pdf" : "png", slug) }
    : { folders: ["/Product Photos"], files: files("/Product Photos", 6, "jpg", slug) };
  for (const slug of ALL) for (const l of linksOf(slug).slice(1)) links[l] = { folders: ["/Product Photos"], files: files("/Product Photos", 3, "jpg", slug + "x") };
  links[DASH_ACC] = { folders: [], files: files("", 2, "jpg", "acc") };
  return { links };
}

const parse = (text) => JSON.parse(text.replace(/^window\.PORTAL_SYNCED = /, "").replace(/;\n$/, ""));
const INDEX = readFileSync(join(ROOT, "index.html"), "utf8").replace(/((?:app|assets|synced)\.js\?v=)[0-9a-z]+/g, "$1100");

function sandbox(t) {
  const dir = mkdtempSync(join(process.env.TEST_TMP || tmpdir(), "sync-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const remote = join(dir, "remote.git"), repo = join(dir, "repo"), stateFile = join(dir, "state.json"), bin = join(dir, "bin"), runner = join(dir, "runner");
  const env = { PATH: bin + ":" + process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
  const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { stdio: "pipe", env }).toString().trim();
  // Stand-ins, so results do not depend on which image tools this machine has.
  mkdirSync(bin); mkdirSync(runner);
  const stub = (name, sh) => writeFileSync(join(bin, name), "#!/bin/bash\n" + sh + "\n", { mode: 0o755 });
  stub("sleep", "exit 0");
  stub("convert", 'out="${@: -1}"; if [ "$out" = info: ]; then echo 1; else echo img > "$out"; fi');
  stub("pdftoppm", 'echo img > "${@: -1}.jpg"');
  stub("ffmpeg", 'echo img > "${@: -1}"');
  stub("gs", "exit 1");
  const seed = join(dir, "seed");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote], { env });
  execFileSync("git", ["init", "-q", "-b", "main", seed], { env });
  mkdirSync(join(seed, "scripts")); mkdirSync(join(seed, "assets/data"), { recursive: true }); mkdirSync(join(seed, "assets/synced"));
  copyFileSync(SCRIPT, join(seed, "scripts/dropbox-sync.mjs"));
  writeFileSync(join(seed, "assets/data/synced.js"), "window.PORTAL_SYNCED = {};\n");
  writeFileSync(join(seed, "assets/synced/.keep"), "");
  writeFileSync(join(seed, "index.html"), INDEX);
  git(seed, "add", "-A"); git(seed, "commit", "-qm", "seed"); git(seed, "push", "-q", remote, "main");

  // One whole job: fresh depth-1 checkout like Actions, sync, push step, check step.
  // `mid` runs between the sync and the push step.
  function job(state, { mid, extraEnv = {}, omit = [] } = {}) {
    rmSync(repo, { recursive: true, force: true });
    execFileSync("git", ["clone", "-q", "--depth", "1", "file://" + remote, repo], { env, stdio: "pipe" });
    rmSync(join(runner, "sync-skipped.txt"), { force: true });
    writeFileSync(stateFile, JSON.stringify(state));
    writeFileSync(stateFile + ".log", "");
    const e = { ...env, MOCK_STATE: stateFile, RUNNER_TEMP: runner, GITHUB_ACTIONS: "true", GITHUB_REF_NAME: "main", ALLOW_SHRINK: "false",
      DROPBOX_APP_KEY: "k", DROPBOX_APP_SECRET: "s", DROPBOX_REFRESH_TOKEN: "r", ...extraEnv };
    for (const k of omit) delete e[k];
    const opts = { cwd: repo, env: e, encoding: "utf8", maxBuffer: 1e9 };
    const sync = spawnSync(process.execPath, ["--import", join(HERE, "mock-dropbox.mjs"), "scripts/dropbox-sync.mjs"], opts);
    if (mid) mid();
    const push = sync.status ? null : spawnSync("bash", ["-e", "-c", step("Commit & push if changed")], opts);
    const check = spawnSync("bash", ["-e", "-c", step("Fail if a product was skipped")], opts);
    const log = [sync, push, check].map((r) => (r ? r.stdout + r.stderr : "")).join("");
    return { sync: sync.status, push: push && push.status, green: !sync.status && !(push && push.status) && !check.status, log, calls: readFileSync(stateFile + ".log", "utf8") };
  }
  const show = (p) => git(remote, "show", "main:" + p) + "\n";
  const live = () => parse(show("assets/data/synced.js"));
  const tree = (p) => git(remote, "ls-tree", "-r", "--name-only", "main", "--", p).split("\n").filter(Boolean);
  const head = () => git(remote, "rev-parse", "main");
  // Someone else's commit, pushed from their own clone.
  const human = (edit) => {
    const other = mkdtempSync(join(dir, "human-"));
    execFileSync("git", ["clone", "-q", "file://" + remote, other], { env, stdio: "pipe" });
    edit(other); git(other, "commit", "-qam", "human"); git(other, "push", "-q");
  };
  const bump = (token) => human((d) => writeFileSync(join(d, "index.html"), readFileSync(join(d, "index.html"), "utf8").replace(new RegExp(`${token}\\.js\\?v=\\d+`), `${token}.js?v=777`)));
  return { dir, remote, repo, bin, env, git, job, live, tree, head, show, bump, stub };
}
function seeded(t, state = base()) {
  const s = sandbox(t), r = s.job(state);
  assert.ok(r.green, r.log);
  return s;
}
const total = (p) => Object.values(p.folders).reduce((n, a) => n + a.length, 0);
const names = (list) => list.map((f) => f.name);
const D = "Dash II";

test("a normal run writes today's format", (t) => {
  const st = base();
  st.links[DASH] = { folders: ["/Video", "/Product Photos", "/Product Photos/Black"], files: [
    file("/Product Photos", "a.jpg", { hash: "aa", modified: "2026-03-04T05:06:07Z" }), file("/Product Photos/Black", "b.png", { hash: "bb" }), file("/Product Photos", "mark.svg", { hash: "cc" }), file("/Video", "v.mp4", { hash: "dd" })] };
  st.links[DASH_ACC] = { folders: [], files: [file("", "case.jpg", { hash: "ee" })] };
  const s = seeded(t, st), out = s.live(), fi = (n, dir) => `https://www.dropbox.com/scl/fi/${encodeURIComponent("f" + n + dir)}?rlkey=x&dl=0`;
  const img = (name, format, url, hash) => ({ name, type: "image", format, url, thumb: `assets/synced/dash-ii/${hash}.jpg`, thumbS: `assets/synced/dash-ii/${hash}-s.jpg`, file: null });
  const svg = "assets/synced/dash-ii/files/cc.svg", dl = (l) => l.replace("dl=0", "dl=1");
  const expected = {
    folders: {
      "Product Photos": [img("a", "JPG", fi("a.jpg", "/Product Photos"), "aa"), img("Black · b", "PNG", fi("b.png", "/Product Photos/Black"), "bb"),
        { name: "mark", type: "vector", format: "SVG", url: fi("mark.svg", "/Product Photos"), thumb: svg, file: svg }],
      "Social Videos": [{ ...img("v", "MP4", fi("v.mp4", "/Video"), "dd"), type: "video" }],
      "Accessories": [img("case", "JPG", fi("case.jpg", ""), "ee")],
    },
    dropbox: dl(DASH),
    folderLinks: { "Product Photos": "https://www.dropbox.com/scl/fo/dir%2FProduct%20Photos?rlkey=x&dl=1", "Social Videos": "https://www.dropbox.com/scl/fo/dir%2FVideo?rlkey=x&dl=1", "Accessories": dl(DASH_ACC) },
    updated: "2026-03-04",
  };
  assert.equal(JSON.stringify(out[D]), JSON.stringify(expected));   // key order too
  assert.equal(Object.keys(out).length, ALL.length);
  assert.equal(s.tree("assets/synced/catalogs/files").length, 8);
  assert.equal(out.Catalogs.folders.Catalogs[0].file, "assets/synced/catalogs/files/hcatalogs0pdf.pdf");
  assert.ok(s.show("assets/data/synced.js").startsWith("window.PORTAL_SYNCED = {\n  \"Dash II\": {"));
  assert.match(s.show("index.html"), /synced\.js\?v=\d{13}"/);
  assert.match(s.show("index.html"), /assets\.js\?v=100"/);
  assert.equal(s.git(s.remote, "log", "--format=%s", "main").split("\n").filter((l) => /\[skip ci\]$/.test(l)).length, 2);
});

test("variantLinks only where a product has variants", (t) => {
  const out = seeded(t).live();
  assert.deepEqual(out.Hydout.variantLinks, { "Khalifa Kush": KK.replace("dl=0", "dl=1") });
  assert.deepEqual(Object.keys(out).filter((k) => "variantLinks" in out[k]), ["Hydout"]);
});

test("no change in Dropbox means no commit", (t) => {
  const s = seeded(t), before = s.head(), r = s.job(base());
  assert.ok(r.green, r.log);
  assert.match(r.log, /No changes from Dropbox/);
  assert.equal(s.head(), before);
});

/* ---- sync0: sudden drops ---- */
test("catalogs moved into a subfolder: old data and PDFs stay, run is red", (t) => {
  const s = seeded(t), before = s.head(), st = base();
  st.links[CATALOGS] = { folders: ["/2027"], files: files("/2027", 8, "pdf", "catalogs") };
  const r = s.job(st);
  assert.ok(!r.green);
  assert.match(r.log, /::error::Catalogs skipped — file count dropped from 8 to 0/);
  assert.equal(s.head(), before);
  assert.equal(s.tree("assets/synced/catalogs/files").length, 8);
});

test("main link lists empty while Accessories still works: kept, and nothing is downloaded", (t) => {
  const s = seeded(t), st = base(), before = s.live()[D];
  st.links[DASH] = { folders: [], files: [] };
  st.links[DASH_ACC].files.push(file("", "new.jpg"));
  const r = s.job(st);
  assert.ok(!r.green);
  assert.match(r.log, /Dash II skipped — file count dropped from 8 to 3/);
  assert.deepEqual(s.live()[D], before);
  assert.doesNotMatch(r.calls, /new\.jpg/);
});

test("the drop threshold: exactly half passes, small products only fail at zero", (t) => {
  const s = seeded(t), st = base();
  st.links[DASH].files.length = 2;                              // 8 → 4
  st.links[linksOf("gpen-logos")[0]].files.length = 1;          // 3 → 1
  const r = s.job(st);
  assert.ok(r.green, r.log);
  assert.equal(total(s.live()[D]), 4);
  st.links[linksOf("gpen-logos")[0]].files.length = 0;          // 1 → 0
  assert.match(s.job(st).log, /G Pen Logos skipped — file count dropped from 1 to 0/);
});

test("allow_shrink publishes a real large removal", (t) => {
  const s = seeded(t), st = base();
  st.links[CATALOGS].files.length = 2;
  assert.ok(!s.job(st).green);
  const r = s.job(st, { extraEnv: { ALLOW_SHRINK: "true" } });
  assert.ok(r.green, r.log);
  assert.equal(total(s.live().Catalogs), 2);
  assert.equal(s.tree("assets/synced/catalogs/files").length, 2);
  assert.match(yml, /allow_shrink:[\s\S]*?type: boolean/);
  assert.match(yml, /ALLOW_SHRINK: \$\{\{ inputs\.allow_shrink \}\}/);
});

/* ---- one unreadable folder ---- */
test("one unreadable subfolder keeps that product, updates the rest, ends red", (t) => {
  const s = seeded(t), st = base(), before = s.live()[D];
  st.links[DASH].files.push(file("/Product Photos", "new.jpg"));
  st.links[HYDOUT].files.push(file("/Product Photos", "new.jpg"));
  st.fail = [{ match: `files/list_folder ${DASH}|/Product Photos`, status: 409 }];
  const r = s.job(st);
  assert.ok(!r.green); assert.equal(r.push, 0);
  assert.deepEqual(s.live()[D], before);
  assert.equal(s.live().Hydout.folders["Product Photos"].length, 7);
});

/* ---- sync2: pushes ---- */
for (const token of ["assets", "app"]) test(`someone bumps ${token}.js during the sync: both survive`, (t) => {
  const s = seeded(t), st = base();
  st.links[DASH].files.push(file("/Product Photos", "new.jpg"));
  const old = /synced\.js\?v=(\d+)/.exec(s.show("index.html"))[1];
  const r = s.job(st, { mid: () => s.bump(token) });
  assert.ok(r.green, r.log);
  assert.match(s.show("index.html"), new RegExp(`${token}\\.js\\?v=777`));
  assert.notEqual(/synced\.js\?v=(\d+)/.exec(s.show("index.html"))[1], old);
  assert.equal(s.live()[D].folders["Product Photos"].length, 7);
});

test("a second bump lands between the token commit and the push: all three survive", (t) => {
  const s = seeded(t), st = base();
  st.links[DASH].files.push(file("/Product Photos", "new.jpg"));
  // A git wrapper that lets someone else push just before our first push.
  const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  const r = s.job(st, { mid: () => {
    s.bump("app");
    s.stub("race", `rm -rf "${s.dir}/r"; "${real}" clone -q "file://${s.remote}" "${s.dir}/r"; cd "${s.dir}/r"; sed -i.bak 's/assets\\.js?v=[0-9]*/assets.js?v=888/' index.html; "${real}" commit -qam human2; "${real}" push -q`);
    s.stub("git", `if [ "$1" = push ] && [ ! -e "${s.dir}/raced" ]; then touch "${s.dir}/raced"; "${s.bin}/race"; fi\nexec "${real}" "$@"`);
  } });
  rmSync(join(s.bin, "git"));
  assert.ok(r.green, r.log);
  assert.match(r.log, /push rejected \(attempt 1\)/);
  const html = s.show("index.html");
  assert.match(html, /app\.js\?v=777/); assert.match(html, /assets\.js\?v=888/); assert.match(html, /synced\.js\?v=\d{13}/);
  assert.equal(s.live()[D].folders["Product Photos"].length, 7);
  assert.equal(s.git(s.remote, "log", "--format=%s", "main").match(/bump synced\.js/g).length, 2);   // one per job, the rejected one is gone
});

test("a push that never gets through ends red, and the next run publishes it", (t) => {
  const s = seeded(t), st = base(), before = s.head(), hook = join(s.remote, "hooks/pre-receive");
  st.links[DASH].files.push(file("/Product Photos", "new.jpg"));
  writeFileSync(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const r = s.job(st);
  assert.equal(r.push, 1); assert.match(r.log, /::error::The synced data was never pushed/);
  assert.equal(s.head(), before);
  rmSync(hook);
  assert.ok(s.job(st).green);
  assert.equal(s.live()[D].folders["Product Photos"].length, 7);
});

test("a real conflict in synced.js ends red and never overwrites the other side", (t) => {
  const s = seeded(t), st = base();
  st.links[DASH].files = files("/Product Photos", 6, "jpg", "zz");
  const r = s.job(st, { mid: () => clash(s) });
  assert.equal(r.push, 1, r.log);
  assert.match(s.show("assets/data/synced.js"), /CLASH/);
  assert.equal(s.git(s.repo, "status", "--porcelain"), "");
});
function clash(s) {
  const d = join(s.dir, "clash");
  execFileSync("git", ["clone", "-q", "file://" + s.remote, d], { env: s.env, stdio: "pipe" });
  const p = join(d, "assets/data/synced.js");
  writeFileSync(p, readFileSync(p, "utf8").replaceAll('"dash-ii_', '"CLASH_'));
  s.git(d, "commit", "-qam", "clash"); s.git(d, "push", "-q");
}

/* ---- sync4: warnings ---- */
test("files and folders the walk does not reach are named, not published", (t) => {
  const st = base();
  st.links[DASH].folders.push("/Product Photos/Black", "/Product Photos/Black/Hi-Res");
  st.links[DASH].files.push(file("", "loose 100%.png"), file("", ".DS_Store"), file("/Product Photos/Black/Hi-Res", "deep.png"));
  st.links[CONNECT].files.push(file("", "deep-loose.png"));
  st.links[KK].files.push(file("", "kk-loose.png"));
  st.links[CATALOGS].folders.push("/Archive");
  const s = sandbox(t), r = s.job(st);
  assert.ok(r.green, r.log);
  assert.match(r.log, /^::warning::Dash II: 1 file\(s\) not published /m);
  assert.match(r.log, /^::warning::Dash II: 1 folder\(s\) nested too deep, not read$/m);
  assert.match(r.log, /^::warning::Connect: 1 file\(s\)/m);
  assert.match(r.log, /^::warning::Hydout: 1 file\(s\)/m);
  assert.match(r.log, /^::warning::Catalogs: 1 subfolder\(s\) not read/m);
  assert.doesNotMatch(s.show("assets/data/synced.js"), /loose|deep\b/);
  assert.doesNotMatch(r.log, /loose|deep\.png|Hi-Res|Archive/);   // public log: no unpublished names
  assert.doesNotMatch(s.job(base()).log, /::warning::/);
});

test("a folder that empties below the cutoff is named, and the rest publishes", (t) => {
  const s = seeded(t), st = base();
  st.links[KK] = { folders: [], files: [] };
  const gone = Object.keys(s.live().Hydout.folders).filter((n) => n.startsWith("Khalifa Kush")), r = s.job(st);
  assert.ok(r.green && gone.length, r.log);
  for (const n of gone) assert.ok(r.log.includes(`::warning::Hydout: folder "${n}" (`), r.log);
  assert.equal(r.log.match(/no longer published/g).length, gone.length);
  assert.doesNotMatch(s.job(st).log, /no longer published/);
});

test("past the time budget: old data stays, nothing is read, the run is red", (t) => {
  const s = seeded(t), before = s.live(), r = s.job(base(), { extraEnv: { SYNC_BUDGET_MS: "0" } });
  assert.ok(!r.green);
  assert.match(r.log, /time budget reached/);
  assert.doesNotMatch(r.calls, /list_folder/);
  assert.deepEqual(s.live(), before);
});

/* ---- sync5: retries ---- */
for (const [what, how] of [["a 503", { status: 503 }], ["a 429", { status: 429 }], ["a dropped connection", { cut: true }], ["a short download", { short: true }]])
  test(`${what} on a new catalog is retried`, (t) => {
    const st = base();
    st.fail = [{ match: `get_shared_link_file ${CATALOGS}|/catalogs_0.pdf`, times: 2, ...how }];
    const s = sandbox(t), r = s.job(st);
    assert.ok(r.green, r.log);
    const c = s.live().Catalogs.folders.Catalogs[0];
    assert.ok(c.file && c.thumb);
    assert.equal(s.show(c.file), "xxxxx\n");
  });

for (const [what, how, calls] of [["503s", { status: 503 }, 6], ["cut-off downloads", { short: true }, 3]])
  test(`a new catalog that keeps failing (${what}) keeps the old catalogs and ends red`, (t) => {
    const s = seeded(t), st = base(), before = s.live().Catalogs, pdfs = s.tree("assets/synced/catalogs/files");
    st.links[CATALOGS].files[0].hash = "newhash";
    st.fail = [{ match: "get_shared_link_file", ...how }];
    const r = s.job(st);
    assert.ok(!r.green);
    assert.match(r.log, /Catalogs skipped — could not download "catalogs_0\.pdf"/);
    assert.equal(r.calls.match(/get_shared_link_file/g).length, calls);   // 3 tries; after a 503 the cover is tried too
    assert.deepEqual(s.live().Catalogs, before);
    assert.deepEqual(s.tree("assets/synced/catalogs/files"), pdfs);
    assert.ok(!readdirSync(join(s.repo, "assets/synced/catalogs/files")).some((f) => f.endsWith(".part")));
  });

test("a video or an over-50 MB file in Catalogs does not block it", (t) => {
  const s = seeded(t), st = base();
  st.links[CATALOGS].files.push(file("", "tour.mp4"), file("", "huge.zip", { size: 60 * 1024 * 1024 }));
  const r = s.job(st);
  assert.ok(r.green, r.log);
  assert.equal(total(s.live().Catalogs), 10);
});

test("thumbnails and share links are retried", (t) => {
  const st = base();
  st.fail = [{ match: "get_thumbnail_v2", status: 500, times: 2 }, { match: "create_shared_link", cut: true, times: 2 }];
  const s = sandbox(t), r = s.job(st), f = r.green && s.live()[D].folders["Product Photos"][0];
  assert.ok(f, r.log);
  assert.match(f.thumb, /\.jpg$/); assert.match(f.url, /scl\/fi\//);
});

test("a permanent error is not retried", (t) => {
  const st = base();
  st.fail = [{ match: "/dash-ii_0.jpg", status: 409 }];
  const r = sandbox(t).job(st);
  assert.ok(r.green, r.log);
  assert.equal(r.calls.match(/get_thumbnail_v2 .*\/dash-ii_0\.jpg/g).length, 1);
});

test("in a long outage the retries stop at the time budget", (t) => {
  const st = base();
  st.links[DASH].files.push(...files("/Product Photos", 400, "jpg", "many"));
  st.fail = [{ match: "get_thumbnail_v2", status: 503 }];
  const s = sandbox(t), r = s.job(st), calls = r.calls.match(/get_thumbnail_v2/g).length, all = Object.values(s.live()).reduce((n, p) => n + total(p), 0);
  assert.equal(r.log.match(/no more retries/g).length, 1);
  assert.ok(calls < all + 250, `${calls} calls for ${all} files`);   // 3 per file would be over 1200
  assert.match(r.log, /Failures by kind.*thumbV2 \d{3}/);
});

/* ---- sync6: secrets ---- */
test("missing secrets are red in Actions, harmless elsewhere", (t) => {
  const s = seeded(t);
  const r = s.job(base(), { extraEnv: { DROPBOX_APP_SECRET: "" } });
  assert.equal(r.sync, 1);
  assert.match(r.log, /::error::Missing DROPBOX_APP_SECRET — nothing to sync/);
  assert.equal(s.job(base(), { extraEnv: { DROPBOX_APP_SECRET: "" }, omit: ["GITHUB_ACTIONS"] }).sync, 0);
});

/* ---- data12: accessories listed once ---- */
function withNested() {
  const st = base();
  st.links[DASH].folders.push("/Product Photos/Accessories", "/Product Photos/Black");
  st.links[DASH].files.push(
    file("/Product Photos/Accessories", "same.jpg", { hash: "haccs0", modified: "2026-05-05T00:00:00Z" }),
    file("/Product Photos/Accessories", "only-here.jpg", { hash: "only" }),
    file("/Product Photos/Black", "same-in-black.jpg", { hash: "haccs0" }));
  st.links[DASH_ACC].files[0].hash = "haccs0";
  return st;
}
test("nested accessories already in the Accessories folder are listed once", (t) => {
  const p = seeded(t, withNested()).live()[D], photos = names(p.folders["Product Photos"]);
  assert.ok(!photos.includes("Accessories · same"));
  assert.ok(photos.includes("Accessories · only-here"));
  assert.ok(photos.includes("Black · same-in-black"));
  assert.equal(p.folders.Accessories.length, 2);
  assert.equal(p.updated, "2026-05-05");
});

test("a failed or empty Accessories link removes nothing", (t) => {
  const s = seeded(t, withNested()), before = s.live()[D], st = withNested();
  st.fail = [{ match: `files/list_folder ${DASH_ACC}|`, status: 409 }];
  assert.ok(!s.job(st).green);
  assert.deepEqual(s.live()[D], before);
  const empty = withNested();
  empty.links[DASH_ACC].files = [];
  assert.ok(s.job(empty).green);
  assert.ok(names(s.live()[D].folders["Product Photos"]).includes("Accessories · same"));
});

test("the sync still runs once a day, off the hour", () => {
  assert.deepEqual([...yml.matchAll(/cron: "([^"]+)"/g)].map((m) => m[1]), ["23 3 * * *"]);
});

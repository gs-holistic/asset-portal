/* Fake Dropbox for dropbox-sync.test.mjs. Loaded with `node --import`, so the real
   sync script runs unmodified. State is the JSON file named in MOCK_STATE:
     links: { "<shared link>": { folders: ["/Path"], files: [{ dir, name, id, hash, size, modified }] } }
     fail:  [ { match: "<substring of 'endpoint key'>", status | cut | short, times } ]
            key = "<link>|<path>" for listings, thumbnails and downloads, the id for share links.
            status: answer with that code. cut: drop the connection. short: end one byte early.
            times: how often it fails before it works (default: always).
   Every call is appended to MOCK_STATE + ".log". Waits are skipped, but Date.now()
   moves on by the time they would have taken. */
import { readFileSync, appendFileSync } from "node:fs";

const state = JSON.parse(readFileSync(process.env.MOCK_STATE, "utf8"));
const realTimeout = globalThis.setTimeout, realNow = Date.now;
let skippedMs = 0;
Date.now = () => realNow() + skippedMs;
globalThis.setTimeout = (fn, ms, ...a) => { if (ms >= 500) { skippedMs += ms; ms = 0; } return realTimeout(fn, ms, ...a); };

const json = (o, status = 200) => new Response(JSON.stringify(o), { status });
function failure(call) {
  const f = (state.fail || []).find((x) => call.includes(x.match) && (x.times === undefined || x.times > 0));
  if (f && f.times !== undefined) f.times--;
  return f;
}

globalThis.fetch = async (url, opts) => {
  url = String(url);
  if (url.includes("oauth2/token")) return json({ access_token: "mock" });
  const endpoint = url.split("/2/").pop();
  const body = typeof opts.body === "string" ? JSON.parse(opts.body) : {};
  const arg = JSON.parse((opts.headers || {})["Dropbox-API-Arg"] || "{}");
  const link = (body.shared_link || {}).url || arg.url || (arg.resource || {}).url;
  const path = body.path ?? arg.path ?? (arg.resource || {}).path;
  const call = `${endpoint} ${link ? link + "|" : ""}${path}`;
  appendFileSync(process.env.MOCK_STATE + ".log", call + "\n");
  const f = failure(call);
  if (f && f.status) return json({ error_summary: "mock failure" }, f.status);
  if (f && f.cut && endpoint !== "sharing/get_shared_link_file") throw new Error("ECONNRESET");

  const folder = state.links[link] || { folders: [], files: [] };
  const parent = (x) => x.slice(0, x.lastIndexOf("/"));
  if (endpoint === "files/list_folder") return json({ has_more: false, entries: [
    ...folder.folders.filter((d) => parent(d) === path).map((d) => ({ ".tag": "folder", name: d.split("/").pop(), id: "id:dir" + d })),
    ...folder.files.filter((x) => x.dir === path).map((x) => ({ ".tag": "file", name: x.name, id: x.id, content_hash: x.hash, size: x.size, server_modified: x.modified })),
  ] });
  if (endpoint === "sharing/create_shared_link_with_settings") {
    const kind = path.startsWith("id:dir") ? "fo" : "fi";
    return json({ url: `https://www.dropbox.com/scl/${kind}/${encodeURIComponent(path.slice(3))}?rlkey=x&dl=0` });
  }
  if (endpoint === "files/get_thumbnail_v2") return new Response("jpeg");
  if (endpoint === "sharing/get_shared_link_file") {
    const file = folder.files.find((x) => x.dir + "/" + x.name === path);
    if (!file) return json({ error_summary: "shared_link_not_found/.." }, 409);
    if (f && f.short) return new Response("x".repeat(file.size - 1));
    if (f && f.cut) return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("%PDF")); realTimeout(() => c.error(new Error("ECONNRESET")), 5); } }));
    return new Response("x".repeat(file.size));
  }
  throw new Error("unmocked " + url);
};

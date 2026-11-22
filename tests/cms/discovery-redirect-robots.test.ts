// Discovery's portal reading: every address that is actually requested, the configured one and each redirect's
// destination, is checked against that site's robots.txt for its exact path BEFORE the request (owner fix 1,
// 22 Nov 2026). Local servers on 127.0.0.1 stand in for the sites, reached only through a stub resolver and a
// test-only rule that lets 127.0.0.1 through; the real safe fetch follows the redirects. No outside network.

import http from "node:http";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { suite, test, assert } from "../intelligence/suite";
import { fetchSource, isNonPublicAddress, type FetchOptions, type FetchedSource, type Resolver } from "@/lib/cms/importer/fetch-source";
import type { FetchOne } from "@/lib/cms/discovery/collector";

// The database module wants an address at import; this one points nowhere and is never used (fetchListing reads no table).
process.env.DATABASE_URL ??= "postgresql://none:none@127.0.0.1:9/none";
let fetchListing: typeof import("@/lib/cms/discovery/collector").fetchListing;

type Route = { status: number; headers?: Record<string, string>; body?: string };
/** Requests as "host path", in order. */
const hits: string[] = [];
const sites: Record<string, Record<string, Route>> = {};
const html = (body: string): Route => ({ status: 200, headers: { "content-type": "text/html" }, body });
const text = (body: string): Route => ({ status: 200, headers: { "content-type": "text/plain" }, body });
const moved = (location: string, status = 301): Route => ({ status, headers: { location } });

const handler: http.RequestListener = (req, res) => {
  const host = String(req.headers.host ?? "").replace(/:\d+$/, "");
  const path = req.url ?? "/";
  hits.push(`${host} ${path}`);
  // A site can answer differently on another port (another origin): "host:port" is looked up first.
  const r = sites[`${host}:${req.socket.localPort}`]?.[path] ?? sites[host]?.[path] ?? { status: 404 };
  res.writeHead(r.status, r.headers ?? {});
  res.end(r.body ?? "");
};
const listen = (s: http.Server | https.Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));

// A certificate no one trusts (made here, deleted at the end), so a TLS site fails verification as a real one would.
const certDir = mkdtempSync(join(tmpdir(), "d-redirect-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-keyout", join(certDir, "k.pem"), "-out", join(certDir, "c.pem"), "-subj", "/CN=localhost"], { stdio: "ignore" });
const servers = { a: http.createServer(handler), alt: http.createServer(handler), tls: https.createServer({ key: readFileSync(join(certDir, "k.pem")), cert: readFileSync(join(certDir, "c.pem")) }, handler) };
const ports = { a: 0, alt: 0, tls: 0 };
const ready = (async () => { ({ fetchListing } = await import("@/lib/cms/discovery/collector")); ports.a = await listen(servers.a); ports.alt = await listen(servers.alt); ports.tls = await listen(servers.tls); })();

const testBlocked = (ip: string) => ip !== "127.0.0.1" && isNonPublicAddress(ip);
const resolve: Resolver = async (h) => { if (["a.test", "b.test", "c.test", "d.test"].includes(h)) return ["127.0.0.1"]; throw new Error("ENOTFOUND"); };
/** The real safe fetch, as the collector calls it, reaching only the local servers. */
const realFetch: FetchOne = (u, o) => fetchSource(u, { ...o, resolve, isBlocked: testBlocked });
const A = () => `http://a.test:${ports.a}`;
const listingOf = (url: string, f: FetchOne = realFetch) => fetchListing({ url }, f);

let chain: Promise<void> = Promise.resolve();
const serial = (fn: () => Promise<void>) => () => (chain = chain.then(async () => { await ready; hits.length = 0; for (const k of Object.keys(sites)) delete sites[k]; await fn(); }));

suite("Discovery: robots rules are checked for every address before it is requested");

test("RR01 a same-site redirect allowed by robots.txt is followed (the configured address moved, as SarkariResult's did)", serial(async () => {
  sites["a.test"] = { "/robots.txt": text("User-agent: *\nDisallow: /admin/\n"), "/latestjob.php": moved("/latestjob/"), "/latestjob/": html("<a href='/x'>Job</a>") };
  const r = await listingOf(`${A()}/latestjob.php`);
  assert.equal(r.ok, true, JSON.stringify(r));
  if (r.ok) assert.equal(r.got.finalUrl, `${A()}/latestjob/`);
  assert.deepEqual(hits, ["a.test /robots.txt", "a.test /latestjob.php", "a.test /latestjob/"]);
}));

test("RR02 a redirect to a path robots.txt disallows is refused, and the destination is never requested", serial(async () => {
  sites["a.test"] = { "/robots.txt": text("User-agent: *\nDisallow: /latestjob/\n"), "/latestjob.php": moved("/latestjob/"), "/latestjob/": html("secret") };
  const r = await listingOf(`${A()}/latestjob.php`);
  assert.equal(!r.ok && r.status, "REFUSED");
  if (!r.ok) assert.match(r.error, /robots\.txt asks crawlers not to read/);
  assert.equal(hits.includes("a.test /latestjob/"), false, hits.join());
  // Query strings count as part of the exact path.
  sites["a.test"] = { "/robots.txt": text("User-agent: *\nDisallow: /list?page=\n"), "/list": moved("/list?page=2", 302) };
  hits.length = 0;
  const q = await listingOf(`${A()}/list`);
  assert.equal(!q.ok && q.status, "REFUSED");
  assert.equal(hits.some((h) => h.includes("page=2")), false, hits.join());
}));

test("RR03 the configured address itself is still checked first (a disallowed page is not requested at all)", serial(async () => {
  sites["a.test"] = { "/robots.txt": text("User-agent: *\nDisallow: /jobs\n"), "/jobs": html("x") };
  const r = await listingOf(`${A()}/jobs`);
  assert.equal(!r.ok && r.status, "REFUSED");
  assert.deepEqual(hits, ["a.test /robots.txt"]);
}));

test("RR04 a redirect to another host is refused before that host is contacted (also a metadata address)", serial(async () => {
  sites["a.test"] = { "/robots.txt": text(""), "/go": moved(`http://b.test:${ports.a}/jobs`), "/meta": moved("http://169.254.169.254/latest/meta-data/"), "/sub": moved(`http://www.a.test:${ports.a}/jobs`) };
  sites["b.test"] = { "/robots.txt": text(""), "/jobs": html("other site") };
  for (const path of ["/go", "/meta", "/sub"]) {
    hits.length = 0;
    const r = await listingOf(`${A()}${path}`);
    assert.equal(!r.ok && r.status, "REFUSED", path);
    if (!r.ok) assert.match(r.error, /another site/, path);
    assert.deepEqual(hits, ["a.test /robots.txt", `a.test ${path}`], path);
  }
}));

test("RR05 redirect loops are refused at the first repeat, before any repeat request", serial(async () => {
  sites["a.test"] = { "/robots.txt": text(""), "/l1": moved("/l2"), "/l2": moved("/l1"), "/self": moved("/self") };
  const r = await listingOf(`${A()}/l1`);
  assert.equal(!r.ok && r.status, "REFUSED");
  if (!r.ok) assert.match(r.error, /loop/);
  assert.deepEqual(hits, ["a.test /robots.txt", "a.test /l1", "a.test /l2"]);
  hits.length = 0;
  const s = await listingOf(`${A()}/self`);
  assert.equal(!s.ok && /loop/.test(s.error), true);
  assert.deepEqual(hits, ["a.test /robots.txt", "a.test /self"]);
}));

test("RR06 a robots.txt that cannot be read means no fetch; only 'none there' (404/410) allows", serial(async () => {
  sites["a.test"] = { "/robots.txt": { status: 500 }, "/jobs": html("x") };
  const broken = await listingOf(`${A()}/jobs`);
  assert.equal(!broken.ok && broken.status, "UNAVAILABLE");
  if (!broken.ok) assert.match(broken.error, /robots\.txt could not be read/);
  assert.deepEqual(hits, ["a.test /robots.txt"]);
  // A robots.txt on a host that cannot be found (nothing else is tried).
  const lost = await listingOf("http://nowhere.test/jobs");
  assert.equal(!lost.ok && lost.status, "UNAVAILABLE");
  // None there: the page is read.
  sites["a.test"] = { "/jobs": html("x") };
  hits.length = 0;
  const none = await listingOf(`${A()}/jobs`);
  assert.equal(none.ok, true, JSON.stringify(none));
  // A redirect to the same host on another port is another origin: its own robots.txt is read first, and an
  // unreadable one there refuses the destination before it is requested.
  sites["a.test"] = { "/robots.txt": text(""), "/move": moved(`http://a.test:${ports.alt}/jobs`), "/jobs": html("x") };
  sites[`a.test:${ports.alt}`] = { "/robots.txt": { status: 503 } };
  hits.length = 0;
  const alt = await listingOf(`${A()}/move`);
  assert.equal(!alt.ok && alt.status, "UNAVAILABLE", JSON.stringify(alt));
  assert.deepEqual(hits, ["a.test /robots.txt", "a.test /move", "a.test /robots.txt"]);
  sites[`a.test:${ports.alt}`] = { "/robots.txt": text("User-agent: *\nAllow: /\n") };
  hits.length = 0;
  const altOk = await listingOf(`${A()}/move`);
  assert.equal(altOk.ok && altOk.got.finalUrl, `http://a.test:${ports.alt}/jobs`, JSON.stringify(altOk));
  assert.deepEqual(hits, ["a.test /robots.txt", "a.test /move", "a.test /robots.txt", "a.test /jobs"]);
}));

test("RR07 certificate failures: never bypassed, for robots.txt or for a redirect's destination", serial(async () => {
  const tls = `https://c.test:${ports.tls}`;
  sites["c.test"] = { "/robots.txt": text(""), "/jobs": html("x") };
  const direct = await listingOf(`${tls}/jobs`);
  assert.equal(!direct.ok && direct.status, "UNAVAILABLE");
  if (!direct.ok) assert.match(direct.error, /certificate could not be verified/);
  assert.equal(hits.includes("c.test /jobs"), false, hits.join());
  // http to https on the same host: the https site's robots.txt is checked first, and its certificate fails there.
  sites["d.test"] = { "/robots.txt": text(""), "/jobs": moved(`https://d.test:${ports.tls}/jobs`) };
  hits.length = 0;
  const up = await listingOf(`http://d.test:${ports.a}/jobs`);
  assert.equal(up.ok, false);
  if (!up.ok) assert.match(up.error, /certificate could not be verified/);
  assert.deepEqual(hits.filter((h) => h.startsWith("d.test")), ["d.test /robots.txt", "d.test /jobs"]);
}));

suite("Discovery: redirects with stand-in answers (no server)");

/** A stand-in fetch that answers a chain of redirects the way the safe fetch does, asking beforeRedirect. */
const chainFetch = (chain: Record<string, string>, pages: Record<string, string>, robots: Record<string, string | null>, seen: string[]): FetchOne => async (u, o?: Pick<FetchOptions, "beforeRedirect">): Promise<FetchedSource> => {
  seen.push(u);
  const url = new URL(u);
  if (url.pathname === "/robots.txt") {
    const r = robots[url.origin];
    return r === undefined ? { ok: false, error: "The site answered HTTP 404" } : r === null ? { ok: false, error: "The site took too long to answer" } : { ok: true, finalUrl: u, contentType: "text/plain", bytes: Buffer.from(r) };
  }
  let current = new URL(u);
  for (let hop = 0; hop < 5; hop++) {
    const to = chain[current.toString()];
    if (!to) break;
    const next = new URL(to, current);
    const why = await o?.beforeRedirect?.(next, current);
    if (why) return { ok: false, refused: true, error: why };
    seen.push(next.toString());
    current = next;
  }
  const page = pages[current.toString()];
  return page ? { ok: true, finalUrl: current.toString(), contentType: "text/html", bytes: Buffer.from(page) } : { ok: false, error: "The site answered HTTP 404" };
};

test("RR08 https to http on the same site is refused before the http address is requested", serial(async () => {
  const seen: string[] = [];
  const f = chainFetch({ "https://p.example/jobs": "http://p.example/jobs" }, { "http://p.example/jobs": "x" }, { "https://p.example": "", "http://p.example": "" }, seen);
  const r = await listingOf("https://p.example/jobs", f);
  assert.equal(!r.ok && r.status, "REFUSED");
  if (!r.ok) assert.match(r.error, /https to http/);
  assert.equal(seen.includes("http://p.example/jobs"), false, seen.join());
}));

test("RR09 a robots.txt that times out at a redirect's new origin stops the redirect", serial(async () => {
  const seen: string[] = [];
  const f = chainFetch({ "http://p.example/jobs": "https://p.example/jobs" }, { "https://p.example/jobs": "x" }, { "http://p.example": "", "https://p.example": null }, seen);
  const r = await listingOf("http://p.example/jobs", f);
  assert.equal(!r.ok && r.status, "UNAVAILABLE");
  if (!r.ok) assert.match(r.error, /robots\.txt could not be read/);
  assert.equal(seen.includes("https://p.example/jobs"), false, seen.join());
  // The same with robots.txt answering: followed, and each origin's robots.txt read once.
  const seen2: string[] = [];
  const g = chainFetch({ "http://p.example/jobs": "https://p.example/jobs" }, { "https://p.example/jobs": "x" }, { "http://p.example": "", "https://p.example": "User-agent: *\nAllow: /\n" }, seen2);
  const ok = await listingOf("http://p.example/jobs", g);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.deepEqual(seen2, ["http://p.example/robots.txt", "http://p.example/jobs", "https://p.example/robots.txt", "https://p.example/jobs"]);
}));

test("RR10 fail closed: a fetch that ends at an address it did not ask about first is not used", serial(async () => {
  const sneaky: FetchOne = async (u) => u.endsWith("/robots.txt") ? { ok: false, error: "The site answered HTTP 404" } : { ok: true, finalUrl: "https://p.example/elsewhere", contentType: "text/html", bytes: Buffer.from("x") };
  const r = await listingOf("https://p.example/jobs", sneaky);
  assert.equal(!r.ok && r.status, "REFUSED");
  if (!r.ok) assert.match(r.error, /not checked before it was requested/);
  const bad: FetchOne = async (u) => u.endsWith("/robots.txt") ? { ok: false, error: "The site answered HTTP 404" } : { ok: true, finalUrl: "not a url", contentType: "text/html", bytes: Buffer.from("x") };
  assert.equal((await listingOf("https://p.example/jobs", bad)).ok, false);
}));

test("RR11 the safe fetch: a redirect is not requested when beforeRedirect refuses it; an invalid Location is refused", serial(async () => {
  sites["a.test"] = { "/go": moved("/there"), "/there": html("x"), "/bad": moved("http://[::1") };
  const asked: string[] = [];
  const r = await fetchSource(`${A()}/go`, { resolve, isBlocked: testBlocked, beforeRedirect: async (to) => { asked.push(to.pathname); return "not wanted"; } });
  assert.equal(!r.ok && r.refused && r.error, "not wanted");
  assert.deepEqual(asked, ["/there"]);
  assert.deepEqual(hits, ["a.test /go"]);
  const bad = await fetchSource(`${A()}/bad`, { resolve, isBlocked: testBlocked });
  assert.equal(!bad.ok && bad.refused, true);
  // Without the hook nothing changes for the importer's other callers.
  hits.length = 0;
  const plain = await fetchSource(`${A()}/go`, { resolve, isBlocked: testBlocked });
  assert.equal(plain.ok && plain.finalUrl, `${A()}/there`);
}));

test("RR99 clean up", serial(async () => {
  for (const s of Object.values(servers)) s.close();
  rmSync(certDir, { recursive: true, force: true });
}));

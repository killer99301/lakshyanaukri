// D1 (21 Nov 2026): a portal check starts only with a lock every instance shares, reads only the approved portals,
// and says plainly when a site's certificate does not verify (never read past it). Offline: nothing is fetched.
// Run: npx tsx --tsconfig tsconfig.json tests/cms/discovery-d1-run-lock.test.ts

import { suite, test, assert } from "../intelligence/suite";
import { certificateFault } from "@/lib/cms/importer/fetch-source";

// The database module wants an address at import; this one points nowhere and is never used (no run gets a lock).
process.env.DATABASE_URL ??= "postgresql://none:none@127.0.0.1:9/none";

let fetched = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
  const url = String(args[0] instanceof Request ? args[0].url : args[0]);
  if (!url.startsWith("http://127.0.0.1:9/")) fetched++;
  return realFetch(...args);
}) as typeof fetch;

void (async () => {
  const { checkPortalsNow, liveSources, LIVE_PORTALS, RunError } = await import("@/lib/cms/discovery/run");

  suite("D1 — the run lock fails closed");
  test("on Vercel with no Redis, a live run is refused before anything is fetched", async () => {
    const err = await checkPortalsNow({ DISCOVERY_LIVE_SCAN: "on", VERCEL: "1" } as unknown as NodeJS.ProcessEnv).then(() => null, (e) => e);
    assert.ok(err instanceof RunError && err.status === 503 && /No shared run lock/.test(err.message) && /Nothing was fetched/.test(err.message), String(err));
    assert.equal(fetched, 0);
  });
  test("when Redis cannot be asked, the run is refused (not started without a lock)", async () => {
    const env = { DISCOVERY_LIVE_SCAN: "on", UPSTASH_REDIS_REST_URL: "http://127.0.0.1:9/", UPSTASH_REDIS_REST_TOKEN: "test-only" } as unknown as NodeJS.ProcessEnv;
    const err = await checkPortalsNow(env).then(() => null, (e) => e);
    assert.ok(err instanceof RunError && err.status === 503 && /could not be checked/.test(err.message), String(err));
    assert.equal(fetched, 0, "no portal was fetched");
  });
  test("scans off: refused as before, nothing fetched", async () => {
    const err = await checkPortalsNow({} as NodeJS.ProcessEnv).then(() => null, (e) => e);
    assert.ok(err instanceof RunError && err.status === 409, String(err));
    assert.equal(fetched, 0);
  });

  suite("D1 — the approved portals only");
  test("a live run reads FreeJobAlert, SarkariResult and GovtJobGuru, and not IBPS", () => {
    assert.deepEqual([...LIVE_PORTALS], ["freejobalert-rss", "sarkariresult-latest", "govtjobguru-latest"]);
    const ids = liveSources().map((s) => s.id).sort();
    assert.deepEqual(ids, [...LIVE_PORTALS].sort());
    assert.ok(!ids.includes("ibps-notifications-html"));
  });

  suite("D1 — a certificate that does not verify");
  test("its error code is found, also when wrapped; other errors are not certificate faults", () => {
    assert.equal(certificateFault(Object.assign(new Error("x"), { code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" })), "UNABLE_TO_VERIFY_LEAF_SIGNATURE");
    assert.equal(certificateFault(Object.assign(new Error("fetch failed"), { cause: Object.assign(new Error("y"), { code: "CERT_HAS_EXPIRED" }) })), "CERT_HAS_EXPIRED");
    assert.equal(certificateFault(Object.assign(new Error("z"), { code: "ERR_TLS_CERT_ALTNAME_INVALID" })), "ERR_TLS_CERT_ALTNAME_INVALID");
    assert.equal(certificateFault(Object.assign(new Error("w"), { code: "ECONNRESET" })), null);
    assert.equal(certificateFault(new Error("plain")), null);
  });
  setTimeout(() => { globalThis.fetch = realFetch; }, 3000);
})();

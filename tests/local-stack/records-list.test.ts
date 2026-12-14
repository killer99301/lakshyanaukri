// ═══════════════════════════════════════════════════════════
// The CMS jobs list: every record can be reached, by page, filter and search,
// at 115 records and at 640. Real route, in-memory test database.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/records-list.test.ts [rows.json]
//
// rows.json (optional) is a private list of records kept OUTSIDE this public
// repository; it is loaded into the in-memory database only.
// ═══════════════════════════════════════════════════════════

import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { boot, check, section, summary, ORIGIN } from "./boot";

interface Row { id: string; slug: string; draft_state: string; title_text: string; organization_name: string | null; organization_id: string; updated_at: string; taken_down: boolean }
interface Answer { records: Row[]; total: number; counts: Record<string, number>; page: number; pageSize: number }
type Seed = Omit<Row, "id">;

const STATES = ["DRAFT", "APPROVED", "PUBLISHED", "PUBLISHED", "ARCHIVED"];
const synthetic = (n: number): Seed[] => Array.from({ length: n }, (_, i) => ({
  slug: `test-job-${String(i).padStart(4, "0")}`,
  draft_state: STATES[i % STATES.length],
  title_text: i === 0 ? "Oldest 100% Ünique_Job" : `Test Job ${i}`,
  organization_id: `org-${i % 7}`,
  organization_name: i % 11 === 0 ? null : `Test Organisation ${i % 7}`,
  // Ten records share each moment, as after a bulk change.
  updated_at: new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 10) * 60_000).toISOString(),
  taken_down: i % 5 === 2 && i % 4 === 0,
}));

(async () => {
  const { pg, token } = await boot();
  const route = await import("@/app/api/admin/cms/records/route");
  const get = (qs = "", signedIn = true) =>
    route.GET(new NextRequest(`${ORIGIN}/api/admin/cms/records${qs}`, { headers: signedIn ? { cookie: `admin_sid=${token}` } : {} }));
  const list = async (o: Record<string, string | number> = {}): Promise<Answer> =>
    (await get(`?${new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)]))}`)).json();
  const walk = async (o: Record<string, string | number> = {}) => {
    const first = await list(o);
    const rows = [...first.records];
    for (let p = 2; p <= Math.ceil(first.total / first.pageSize); p++) rows.push(...(await list({ ...o, page: p })).records);
    return { total: first.total, rows };
  };
  const load = async (rows: Seed[]) => {
    await pg.query("DELETE FROM recruitments");
    for (const r of rows) {
      await pg.query(
        `INSERT INTO recruitments (slug, draft_state, title_text, organization_id, organization_name, updated_at, taken_down, how_to_apply)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)`,
        [r.slug, r.draft_state, r.title_text, r.organization_id, r.organization_name, r.updated_at, r.taken_down ? '{"reason":"test"}' : null, JSON.stringify(["x".repeat(20_000)])],
      );
    }
  };

  section("Who may read it");
  check("not signed in → 401", (await get("", false)).status === 401);
  const none = await list();
  check("an empty CMS: no records, page 1", none.total === 0 && none.page === 1 && none.records.length === 0 && none.counts.ALL === 0, none);

  const sets: Array<[string, Seed[]]> = [["115 records", synthetic(115)], ["640 records", synthetic(640)]];
  if (process.argv[2]) sets.push(["the private list", JSON.parse(readFileSync(process.argv[2], "utf8")) as Seed[]]);

  for (const [name, rows] of sets) {
    await load(rows);
    section(name);
    const n = rows.length;
    const same = (found: Row[], expected: Seed[]) =>
      found.length === expected.length && new Set(found.map((r) => r.slug)).size === found.length &&
      expected.every((e) => found.some((f) => f.slug === e.slug));

    const all = await walk();
    check(`all ${n} are reached, each exactly once`, all.total === n && same(all.rows, rows), { total: all.total, found: all.rows.length });
    check("newest first across pages", all.rows.every((r, i) => i === 0 || +new Date(all.rows[i - 1].updated_at) >= +new Date(r.updated_at)));
    check("a second walk gives the same order", JSON.stringify((await walk()).rows.map((r) => r.id)) === JSON.stringify(all.rows.map((r) => r.id)));
    check("taken-down records are there and marked", all.rows.filter((r) => r.taken_down).length === rows.filter((r) => r.taken_down).length);

    const wanted: Record<string, string[]> = { DRAFT: ["DRAFT", "APPROVED"], PUBLISHED: ["PUBLISHED"], ARCHIVED: ["ARCHIVED"] };
    const { counts } = await list();
    for (const [status, states] of Object.entries(wanted)) {
      const expected = rows.filter((r) => states.includes(r.draft_state));
      const found = await walk({ status });
      check(`${status}: all ${expected.length}, none twice, count right`, same(found.rows, expected) && counts[status] === expected.length && found.total === expected.length);
    }

    // The rule the page used before, applied to every record.
    const old = (q: string, r: Seed) => [r.title_text, r.organization_name, r.organization_id, r.slug].some((v) => (v ?? "").toLowerCase().includes(q.trim().toLowerCase()));
    const oldest = all.rows[n - 1];
    let wrong: string[] = [];
    for (const q of [oldest.title_text, oldest.slug.toUpperCase(), oldest.organization_id, "  test ", "recruitment 2026", "%", "_", "\\", "'", "zzz-none"]) {
      const expected = rows.filter((r) => old(q, r));
      if (!same((await walk({ q })).rows, expected)) wrong.push(q);
    }
    check("search covers every record, with % _ \\ ' as ordinary characters", wrong.length === 0, wrong);
    wrong = [];
    for (const r of rows) if (!(await walk({ q: r.slug })).rows.some((f) => f.slug === r.slug)) wrong.push(r.slug);
    check(`each of the ${n} is found by searching its address`, wrong.length === 0, wrong.slice(0, 5));
    const both = await walk({ q: "test", status: "ARCHIVED" });
    check("search and filter together", same(both.rows, rows.filter((r) => r.draft_state === "ARCHIVED" && old("test", r))));
    check("counts on the filters do not change while searching", JSON.stringify((await list({ q: oldest.slug })).counts) === JSON.stringify(counts));

    const started = performance.now();
    for (let i = 0; i < 20; i++) await list({ q: "test", page: 2 });
    const bytes = (await (await get()).text()).length;
    console.log(`    one page: ${bytes} bytes, ${((performance.now() - started) / 20).toFixed(1)} ms`);
    check("one page is at most 25 records and under 20 KB", (await list()).records.length <= 25 && bytes < 20_000, bytes);
  }

  section("Odd requests");
  await load(synthetic(115));
  const beyond = await list({ page: 99 });
  check("a page past the end shows the last page", beyond.page === 5 && beyond.records.length === 15, { page: beyond.page, n: beyond.records.length });
  for (const qs of ["?page=0", "?page=-3", "?page=abc", "?page=1e9", "?page=99999999999", "?status=NOPE", "?pageSize=0", "?q=%00"]) {
    const r = await get(qs);
    check(`${qs} → first page`, r.status === 200 && ((await r.json()) as Answer).page === 1);
  }
  check("no request can ask for more than 100", (await list({ pageSize: 5000 })).records.length === 100);
  check("a very long search is safe", (await get(`?q=${"a".repeat(5000)}`)).status === 200);

  summary();
})();

// "Needs attention" from the real database reader (R-0001): the driver returns a timestamp as a Date, and the two
// rules that count days since the last save must still work. In-memory test database only; invented jobs.
//   npx tsx --tsconfig tsconfig.json tests/local-stack/attention-dates.test.ts
import { neon, neonConfig } from "@neondatabase/serverless";
import { NextRequest } from "next/server";
import { boot, check, section, summary, LOCAL_DATABASE_URL, ORIGIN } from "./boot";

type J = Record<string, unknown>;

(async () => {
  const { pg, token } = await boot();
  const records = await import("@/app/api/admin/cms/records/route");
  const { getRecruitmentById, listLiveRecruitments } = await import("@/lib/cms/repository");
  const { attentionFor, todayInIndia } = await import("@/lib/cms/attention");
  const attentionRoute = await import("@/app/api/admin/cms/attention/route");
  const req = (path: string, method: string, body?: unknown) =>
    new NextRequest(`${ORIGIN}${path}`, { method, headers: { "content-type": "application/json", origin: ORIGIN, cookie: `admin_sid=${token}` }, body: body === undefined ? undefined : JSON.stringify(body) });

  const today = todayInIndia();
  /** Noon UTC, so many calendar days before today in India. */
  const daysAgo = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86_400_000).toISOString();
  const job = async (title: string, state: "PUBLISHED" | "DRAFT", updatedDaysAgo: number): Promise<string> => {
    const r = await records.POST(req("/api/admin/cms/records", "POST", { organizationId: `test-att-${updatedDaysAgo}`, organizationName: `Test ATT Board ${updatedDaysAgo}`, govType: "State Govt", title, recruitmentYear: 2027 }));
    const made = await r.json();
    if (!made.record) throw new Error(JSON.stringify(made).slice(0, 300));
    const id: string = made.record.id;
    // Open for a year more, so only the age of the last save can be flagged.
    await pg.query("UPDATE recruitments SET draft_state = $2, published_at = $3, updated_at = $4, dates = $5::jsonb WHERE id = $1",
      [id, state, daysAgo(60), daysAgo(updatedDaysAgo), JSON.stringify({ applicationCloseDate: { value: daysAgo(-365).slice(0, 10), status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true } })]);
    return id;
  };
  const edited0 = await job("TEST ATT edited today", "DRAFT", 0), edited1 = await job("TEST ATT edited yesterday", "DRAFT", 1);
  const quiet20 = await job("TEST ATT quiet 20 days", "PUBLISHED", 20), quiet21 = await job("TEST ATT quiet 21 days", "PUBLISHED", 21);

  section("What the driver returns, and what the record holds");
  const raw = (await neon(LOCAL_DATABASE_URL)`SELECT updated_at, published_at FROM recruitments WHERE id = ${edited1}`)[0];
  check("the driver returns real Date objects", raw.updated_at instanceof Date && raw.published_at instanceof Date, typeof raw.updated_at);
  const rec = (await getRecruitmentById(edited1))!;
  check("the record holds the same moments as ISO text", rec.updatedAt === (raw.updated_at as Date).toISOString() && rec.publishedAt === (raw.published_at as Date).toISOString() && /^\d{4}-\d\d-\d\dT/.test(rec.createdAt), { updatedAt: rec.updatedAt, createdAt: rec.createdAt });
  await pg.query("UPDATE recruitments SET published_at = NULL WHERE id = $1", [edited1]);
  check("never published stays absent, not a date", (await getRecruitmentById(edited1))!.publishedAt === undefined);
  await pg.query("UPDATE recruitments SET published_at = $2 WHERE id = $1", [edited1, daysAgo(60)]);

  const codesFrom = async () => new Map((await listLiveRecruitments()).map((r) => [r.id, attentionFor(r, today).map((i) => i.code).join()]));
  const verify = (got: Map<string, string>) => {
    check("changes saved yesterday are said to be not live; changes saved today are not", got.get(edited1) === "EDITS_NOT_LIVE" && got.get(edited0) === "", [got.get(edited0), got.get(edited1)]);
    check("not updated: said at 21 days, not at 20", got.get(quiet21) === "NOT_LOOKED_AT" && got.get(quiet20) === "", [got.get(quiet20), got.get(quiet21)]);
  };
  section("The two warnings, with the driver's Date objects");
  verify(await codesFrom());
  const list = (await (await attentionRoute.GET(req("/api/admin/cms/attention", "GET"))).json()) as { jobs: Array<{ id: string; items: J[] }> };
  check("the dashboard's list has exactly these two jobs", list.jobs.map((j) => j.id).sort().join() === [edited1, quiet21].sort().join(), list.jobs.length);

  section("The same, when timestamps come as text");
  const usual = neonConfig.fetchFunction as typeof fetch;
  neonConfig.fetchFunction = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await usual(input, init);
    const data = (await res.json()) as { fields?: Array<{ dataTypeID: number }>; rows?: unknown[][]; results?: unknown };
    // 1184 is timestamptz: called text here, the driver leaves it as the text it received.
    for (const f of data.fields ?? []) if (f.dataTypeID === 1184) f.dataTypeID = 25;
    return new Response(JSON.stringify(data), { status: res.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  check("the driver returns text", typeof (await neon(LOCAL_DATABASE_URL)`SELECT updated_at FROM recruitments WHERE id = ${edited1}`)[0].updated_at === "string");
  verify(await codesFrom());
  summary();
})().catch((e) => { console.error(e); process.exit(1); });

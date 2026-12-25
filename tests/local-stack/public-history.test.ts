// ═══════════════════════════════════════════════════════════
// "Earlier notices, since corrected" lists only notices that were public (owner, 25 Dec 2026), through the REAL
// queries public pages read, against the in-memory test database. Never touches production; made-up jobs only.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/public-history.test.ts
//
// An announcement replaced before it was ever published is a draft: not on the job page, not in the archive, not in
// what is sent to the browser. A real correction stays. The record and every published version keep all of it.
// ═══════════════════════════════════════════════════════════

import { boot, check, section, summary } from "./boot";
import type { UpdateRecord } from "@/types";
import type { RecruitmentRecord } from "@/types/recruitment-record";

type U = Pick<UpdateRecord, "id" | "title"> & { superseded?: UpdateRecord["superseded"] };
const u = (id: string, title: string, replacedBy?: string, sourceUrl?: string): U =>
  ({ id, title, date: "2097-02-20", type: "CORRIGENDUM", description: `${title}.`, ...(replacedBy ? { superseded: { on: "2097-02-21T05:00:00Z", by: "admin", reason: "SECRET REASON", replacedBy, ...(sourceUrl ? { sourceUrl } : {}) } } : {}) }) as unknown as U;

(async () => {
  const { pg, adminId } = await boot();
  const { getPublishedBySlug, getAllPublishedSnapshots } = await import("@/lib/cms/public-repository");
  const { publicHistoryOnly } = await import("@/lib/cms/public-history");
  const { projectForPreview } = await import("@/lib/cms/projector");
  const publicRepo = await import("@/lib/repository");

  /** A job with its published versions, oldest first. The record holds the last version's list. */
  const job = async (slug: string, versions: Array<U[] | undefined>, over: { takenDown?: boolean } = {}) => {
    const title = `TEST ${slug}`;
    const id = (await pg.query<{ id: string }>(
      "INSERT INTO recruitments (slug, organization_id, organization_name, title_text, identity, updates, draft_state, last_published_revision) VALUES ($1, 'ssc', 'SSC', $2, $3, $4, 'PUBLISHED', 'r') RETURNING id",
      [slug, title, JSON.stringify({ title: { value: title }, recruitmentYear: 2097 }), JSON.stringify(versions.at(-1) ?? [])])).rows[0].id;
    for (const [i, updates] of versions.entries()) {
      const snapshot = { ...projectForPreview({
        id, slug, draftState: "DRAFT", recordRevision: "r", identity: { organizationId: "ssc", organizationName: "SSC", recruitmentYear: 2097, title: { value: title, status: "VERIFIED", evidenceIds: [], conflict: false, manuallyEdited: true } },
        dates: {}, vacancies: {}, financial: {}, links: [], documents: [], ...(updates ? { updates } : {}), lifecycle: { status: "UPCOMING", conflicts: [], events: [] }, provenance: { status: "NOT_VERIFIED", lastVerifiedAt: "2097-01-01", primarySourceType: "NOT_VERIFIED" }, createdAt: "2097-01-01T00:00:00Z", updatedAt: "2097-01-01T00:00:00Z",
      } as unknown as RecruitmentRecord), publishedAt: `2097-02-2${i}T00:00:00Z` };
      if (!updates) delete (snapshot as { updates?: unknown }).updates;
      await pg.query("INSERT INTO published_recruitments (recruitment_id, source_record_revision, snapshot, published_at, published_by) VALUES ($1, 'r', $2, $3, $4)",
        [id, JSON.stringify(snapshot), `2097-02-2${i}T00:00:00Z`, adminId]);
    }
    if (over.takenDown) await pg.query("UPDATE recruitments SET taken_down = '{}'::jsonb WHERE id = $1", [id]);
    return id;
  };
  const one = async (slug: string) => ((await getPublishedBySlug(slug))?.updates ?? null) as UpdateRecord[] | null;
  const listed = async (slug: string) => ((await getAllPublishedSnapshots()).find((s) => s.slug === slug)?.updates ?? null) as UpdateRecord[] | null;
  const ids = (l: Array<{ id: string }> | null) => l?.map((x) => x.id).join(",") ?? null;
  /** Both reads give the same list, and it is this one. */
  const reads = async (name: string, slug: string, want: string | null) => {
    const got = [ids(await one(slug)), ids(await listed(slug))];
    check(name, got.every((g) => g === want), got);
  };

  // The draft: rewritten in the CMS before the publish, so the only version that has it has it replaced already.
  const draftJob = await job("ph-draft", [[u("start", "Applications open")], [u("start", "Applications open"), u("d1", "Posts up from 10 to 20", "n1"), u("n1", "Posts revised to 20")]]);
  // The real correction: public in version 1, replaced in version 2, still replaced in version 3.
  await job("ph-real", [[u("e1", "Last date extended to 1 March")], [u("e1", "Last date extended to 1 March", "e2"), u("e2", "Last date extended to 5 March")], [u("e1", "Last date extended to 1 March", "e2"), u("e2", "Last date extended to 5 March")]]);
  await job("ph-both", [[u("e1", "Exam on 1 March")], [u("e1", "Exam on 1 March", "d1"), u("d1", "Exam on 2 March", "e2", "https://board.example.gov.in/n.pdf"), u("e2", "Exam on 3 March")]]);
  await job("ph-first", [[u("d1", "Draft words", "n1"), u("n1", "Final words")]]);
  await job("ph-plain", [[u("a", "One"), u("b", "Two")]]);
  await job("ph-none", [undefined]);
  await job("ph-down", [[u("a", "One")]], { takenDown: true });

  section("A replaced draft that was never public");
  await reads("not on the job page nor in the archive; the published ones stay, in order", "ph-draft", "start,n1");
  await reads("the same when it is in the job's very first version", "ph-first", "n1");
  const page = await publicRepo.getBySlug("ph-draft");
  check("its words are nowhere in the page's data", !!page && !JSON.stringify(page).includes("from 10 to 20"));
  check("the record and the published version keep it, word for word",
    (await pg.query<{ n: number }>("SELECT count(*)::int AS n FROM published_recruitments WHERE recruitment_id = $1 AND snapshot::text LIKE '%from 10 to 20%'", [draftJob])).rows[0].n === 1
    && (await pg.query<{ n: number }>("SELECT count(*)::int AS n FROM recruitments WHERE id = $1 AND updates::text LIKE '%from 10 to 20%'", [draftJob])).rows[0].n === 1);

  section("A real public correction");
  await reads("stays, after later publishes too", "ph-real", "e1,e2");
  check("it still points to its replacement", (await one("ph-real"))?.[0].superseded?.replacedBy === "e2");
  await reads("a public notice replaced by a draft stays; the draft goes", "ph-both", "e1,e2");
  const over = (await one("ph-both"))?.[0].superseded;
  check("and it points past the draft to the notice that is public, keeping the correction's source", over?.replacedBy === "e2" && over?.sourceUrl === "https://board.example.gov.in/n.pdf", over);

  section("Jobs with nothing replaced, and jobs that are not public");
  await reads("a job with only current announcements is unchanged", "ph-plain", "a,b");
  await reads("an old version without an announcement list is unchanged", "ph-none", null);
  check("a taken-down job stays off the site", (await getPublishedBySlug("ph-down")) === null && (await listed("ph-down")) === null);
  check("an unknown job is still not found", (await getPublishedBySlug("ph-nothing")) === null);
  const all = await getAllPublishedSnapshots();
  check("the list still has each public job once, newest version, with its first publish date",
    all.length === 6 && all.find((s) => s.slug === "ph-real")?.firstPublishedAt?.startsWith("2097-02-20") === true, all.map((s) => [s.slug, s.firstPublishedAt]));

  section("The rule alone");
  const cur = u("a", "One") as unknown as UpdateRecord;
  const loop = [u("x", "X", "y"), u("y", "Y", "z"), u("z", "Z", "y")] as unknown as UpdateRecord[];
  check("no list → an empty one", publicHistoryOnly(undefined, new Set()).length === 0 && publicHistoryOnly(null, new Set()).length === 0);
  check("a current announcement is never dropped", publicHistoryOnly([cur], new Set())[0] === cur);
  const looped = publicHistoryOnly(loop, new Set(["x"]));
  check("drafts that name each other end the search: the public one is kept without a replacement", ids(looped) === "x" && looped[0].superseded !== undefined && looped[0].superseded.replacedBy === undefined, looped);

  summary();
})();

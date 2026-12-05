// ═══════════════════════════════════════════════════════════
// Fast import C1–C7: one prepared package → one complete draft; updates that keep the public version
// ═══════════════════════════════════════════════════════════
//
// Real-world shaped packages from the first batch (SBI /31 Data Scientist, SBI /28 Security, RCF 81 posts, SSC CHSL,
// SBI Fire), moved to 2096 and named TEST RECORD so nothing here reads as a real job. Through the real preview route
// (as the Smart intake form sends it, "Use prepared text without AI"), the real save, publish and publication review,
// on the in-memory test database. No AI request is made (counted).
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/fast-import.test.ts
// ═══════════════════════════════════════════════════════════

import { NextRequest } from "next/server";
import { boot, check, expectChecks, section, summary, ORIGIN } from "./boot";
import { approved } from "./owner-approval";

const S = {
  A: "A: SBI /31 (3 posts) — one paste, one save, every post-wise detail",
  B: "B: RCF (5 posts, fees for women and ex-servicemen)",
  C: "C: SBI /28 (one post) — table and total together",
  D: "D: contradictions and doubts stay for the admin",
  E: "E: evidence-only sources and trusted sites",
  F: "F: updates to a live job keep the public version (C6)",
  G: "G: D1 — post-wise ages that print only the upper age (NTPC), and an age the text gives but code cannot read",
  H: "H: D2 — Apply links run by another body: a listed partner, a page checked for one notification, nothing broader",
};
expectChecks(S.A, [
  "A1 the preview is made by code only: no AI request",
  "A2 vacancy table with the 3 posts and their category split",
  "A3 age post by post for the 3 posts",
  "A4 eligibility post by post: the common qualification and each post's own experience and pay",
  "A5 pay post by post in the pay field",
  "A6 listing details: qualification, category, location, short description",
  "A7 fees, dates, selection, how to apply and the Apply link are offered; the IBPS-run page is never called official",
  "A8 the checks tick the table, eligibility, age, listing and SBI's own link; the separate total and the unchecked registration page are left",
  "A9 saved in ONE save with the default ticks: a DRAFT holding every post-wise detail, without the unchecked page; nothing published",
  "A10 no other job changed",
]);
expectChecks(S.B, [
  "B1 5 posts' eligibility and the 5-row table, saved in one save",
  "B2 fees by category keep women and ex-servicemen exempt",
  "B3 the RCF site is trusted for RCF: its links start ticked",
]);
expectChecks(S.C, [
  "C1 a table and a total that agree: the total is left (the table is the figures) and the save succeeds",
  "C2 the saved job's total is the table's 60",
]);
expectChecks(S.D, [
  "D1 a table that adds up to 81 against a total of 80: neither is ticked, and the reason is said",
  "D2 an application date whose line is about the exam is not ticked",
  "D3 eligibility for a post the table does not have is not ticked",
  "D4 a package with no age offers no age, and the publication review says it is missing",
  "D5 a last date before the opening date: neither is ticked",
]);
expectChecks(S.E, [
  "E1 an official notice kept as evidence only: kept (text, fingerprint), no value read from it",
  "E2 its misleading lines (8 ex-servicemen posts, exam dates) produce nothing",
  "E3 its own address is still offered as the notification link",
  "E4 D2: ibpsreg.ibps.in is not SBI's at any path (no \"/sbi\" trust)",
  "E5 a job-news portal Apply link is never ticked",
]);
expectChecks(S.F, [
  "F1 an LN Update with a 150-character Source line still offers its exam stages",
  "F2 the stage's date source is shortened to 120 characters, and the save succeeds",
  "F3 an LN Update that removes one link and adds another saves in one go",
  "F4 the live job's public snapshot is unchanged by both saves",
]);
expectChecks(S.G, [
  "G1 NTPC: the age is offered post by post, each post's maximum (45, 42, 40) and no minimum",
  "G2 the missing date the age is counted on is said on the age item",
  "G3 saved in one save with the default ticks: the draft holds the three upper ages, no minimum",
  "G4 an age table code cannot read: the top of the review warns, and the count of what is left is not zero",
  "G5 the publication review of that draft says the age limit is missing",
  "G6 a range table (SBI /31) still reads 27-37, 26-36, 24-32, and its review has no age warning",
  "G7 the publication review of the saved NTPC draft says the date the age is counted on is missing",
]);
expectChecks(S.H, [
  "H1 SBI /31 with an IBPS registration page not checked for it: offered, never official, not ticked, the reason said",
  "H2 SBI Fire's checked page on a package of SBI Fire's notification: ticked, worded as run by another body, not official",
  "H3 the same checked page on another SBI notification: not ticked",
  "H4 UPSC's listed application site (upsconline.nic.in): ticked as a partner, not official; the no-apply-link warning is answered",
  "H5 every link offered as official is on the organisation's own (AUTHORITY) host",
]);

const Y = 2096;
const sbi31 = (opts: { total?: string } = {}) => `TEST RECORD SBI Specialist Cadre Officer Recruitment ${Y} – Data Scientist (Advt. No. CRPD/SCO/${Y}-97/31)

Basic Information
Organisation: State Bank of India
Advertisement No.: CRPD/SCO/${Y}-97/31
${opts.total ?? ""}

Important Dates
Online Application Starts: 20 Nov ${Y}
Last Date to Apply: 10 Dec ${Y}
Last Date for Fee Payment: 10 Dec ${Y}

Vacancy table:
| Post | SC | ST | OBC | EWS | UR | Total |
| Chief Manager (Data Scientist) | 0 | 0 | 0 | 0 | 2 | 2 |
| Manager (Data Scientist) | 2 | 1 | 1 | 1 | 9 | 14 |
| Deputy Manager (Data Scientist) | 1 | 0 | 1 | 0 | 2 | 4 |
| Total | 3 | 1 | 2 | 1 | 13 | 20 |

Post-wise age limit
Name of Post | Age Limit
1. Chief Manager (Data Scientist) 27-37 years
2. Manager (Data Scientist) 26-36 years
3. Deputy Manager (Data Scientist) 24-32 years

Eligibility
Qualification (All posts): B.E./B.Tech/M.Tech in CS/IT/Electronics/Data Science/AI & ML, or M.Sc. Data Science/Statistics/CS, MA Statistics, M.Stat or MCA; minimum 60% marks in graduation and post-graduation
Experience (Chief Manager (Data Scientist)): minimum 6 years post-qualification in AI/ML, 2+ years in Python-based LLM/GenAI/Agentic AI
Experience (Manager (Data Scientist)): 4+ years in AI/ML, 2+ years in Python-based LLM/GenAI/Agentic AI at scale
Experience (Deputy Manager (Data Scientist)): 3 years overall, 2+ years full-time in Analytics/AI/ML/GenAI

Fees and Pay
Application Fee: General/EWS/OBC Rs. 750, SC/ST/PwBD Nil
Pay Scale (Chief Manager (Data Scientist)): SMGS-IV Basic 102300-2980/4-114220-3360/2-120940
Pay Scale (Manager (Data Scientist)): MMGS-III Basic 85920-2680/5-99320-2980/2-105280
Pay Scale (Deputy Manager (Data Scientist)): MMGS-II Basic 64820-2340/1-67160-2680/10-93960

Selection Process
Shortlisting:
Online Written Test:
Interview:

How to Apply
1. Read the advertisement on SBI's careers page.
2. Apply online through the link on SBI's careers page; only one post may be applied for.

Listing Qualification: Graduate
Listing Category: Banking
Listing Location: Mumbai / All India
Short Description: SBI is recruiting 20 Data Scientists (Chief Manager, Manager, Deputy Manager). Engineering or M.Sc./MCA with 60% and AI/ML experience. Apply online by 10 Dec ${Y}.

Important Links
Official Website: https://sbi.bank.in/web/careers/current-openings
Apply Online: SBI online registration | https://ibpsreg.ibps.in/sbifteoct96/`;

const RCF = `TEST RECORD RCF Recruitment ${Y} – Technician Trainee, Equipment Attendant and Junior Fireman (81 Posts, Advt. No. 1507${Y})

Basic Information
Organisation: Rashtriya Chemicals and Fertilizers Limited
Advertisement No.: 1507${Y}

Important Dates
Online Application Starts: 5 Dec ${Y}
Last Date to Apply: 19 Dec ${Y}
Last Date for Fee Payment: 19 Dec ${Y}

Vacancy table:
| Post | UR | SC | ST | OBC | EWS | Total |
| Technician (Mechanical) Trainee | 5 | 1 | 1 | 3 | 1 | 11 |
| Technician (Electrical) Trainee | 10 | 2 | 1 | 5 | 2 | 20 |
| Technician (Instrumentation) Trainee | 4 | 1 | 2 | 2 | 0 | 9 |
| Equipment Attendant Grade II | 8 | 1 | 1 | 5 | 1 | 16 |
| Junior Fireman Grade II | 11 | 2 | 3 | 7 | 2 | 25 |
| Total | 38 | 7 | 8 | 22 | 6 | 81 |

Eligibility
| Post | Qualification | Experience |
| Technician (Mechanical) Trainee | 3-year Diploma in Mechanical Engineering with one-year BOAT training; minimum 55% (50% SC/ST) | - |
| Technician (Electrical) Trainee | 3-year Diploma in Electrical Engineering with one-year BOAT training; minimum 55% (50% SC/ST) | - |
| Technician (Instrumentation) Trainee | B.Sc. (Physics) with Chemistry and NCVT IM(CP), or Diploma in Instrumentation with BOAT training | - |
| Equipment Attendant Grade II | SSC passed; valid Heavy Motor Vehicle licence | 2 years driving heavy motor vehicles |
| Junior Fireman Grade II | SSC with 6-month Fireman course from a State Fire Training Centre; valid HMV licence | 1 year industrial fire-fighting |

Age Limit: Maximum 30 years
Application Fee: General/EWS/OBC (NCL) Rs. 700, SC/ST/Female/PwBD/Ex-Serviceman Exempted
Pay Scale (Technician Trainees): stipend Rs 22,000 during training, then Grade II (A6) Rs 22000-60000
Pay Scale (Equipment Attendant and Junior Fireman): Grade II (A3) Rs 18000-42000

Selection Process
Online Test:
Skill Test:

Listing Qualification: 10th Pass
Listing Category: PSU
Listing Location: Maharashtra

Important Links
Official Website: https://www.rcfltd.com/hrrecruitment/recruitment-1`;

const sbi28 = (total: string) => `TEST RECORD SBI Manager (Security) Recruitment ${Y} (Advt. No. CRPD/SCO/${Y}-97/28)
Advertisement No.: CRPD/SCO/${Y}-97/28
${total}
Online Application Starts: 4 Nov ${Y}
Last Date to Apply: 2 Dec ${Y}

Vacancy table:
| Post | SC | ST | OBC | EWS | UR | Total |
| Manager (Security) / Deputy Manager (Security) | 9 | 4 | 16 | 6 | 25 | 60 |

Qualification: Graduate (any discipline) from a recognised University
Post Name: Manager (Security) / Deputy Manager (Security)
Age Limit: Minimum 25 years, Maximum 40 years as on 31 Oct ${Y}
Application Fee: General/EWS/OBC Rs. 750, SC/ST Nil`;

const NTPC = `TEST RECORD NTPC Recruitment ${Y} – Experienced Professionals in Finance and HR (Advt. No. 21/96)

Basic Information
Organisation: NTPC Limited
Advertisement No.: 21/96

Important Dates
Online Application Starts: 10 Jan ${Y}
Last Date to Apply: 24 Jan ${Y}

Vacancy table:
| Post | UR | OBC | SC | ST | EWS | Total |
| Senior Manager (Finance) | 4 | 2 | 1 | 0 | 1 | 8 |
| Manager (Finance) | 6 | 3 | 2 | 1 | 1 | 13 |
| Deputy Manager (HR) | 3 | 2 | 1 | 1 | 0 | 7 |
| Total | 13 | 7 | 4 | 2 | 2 | 28 |

Post-wise age limit
Name of Post | Age Limit
1. Senior Manager (Finance) 45 years
2. Manager (Finance) 42 years
3. Deputy Manager (HR) 40 years

Eligibility
| Post | Qualification | Experience |
| Senior Manager (Finance) | CA or CMA from ICAI | 12 years post-qualification in finance and accounts |
| Manager (Finance) | CA or CMA from ICAI | 9 years post-qualification in finance and accounts |
| Deputy Manager (HR) | Graduate with a 2-year MBA in HR; minimum 60% | 7 years post-qualification in HR |

Application Fee: General/EWS/OBC Rs. 300, SC/ST/PwBD/Ex-Servicemen Nil

Important Links
Official Website: https://ntpc.co.in/careers`;

(async () => {
  const { pg, token, adminId } = await boot();
  const service = await import("@/lib/cms/importer/service");
  const { getRecruitmentById } = await import("@/lib/cms/repository");
  const { buildPublicationReview } = await import("@/lib/cms/publication-review");
  const { originForUrl } = await import("@/lib/cms/importer/trusted-domains");
  const switchRoute = await import("@/app/api/admin/cms/import/switch/route");
  const previewRoute = await import("@/app/api/admin/cms/import/preview/route");
  const records = await import("@/app/api/admin/cms/records/route");
  const fields = await import("@/app/api/admin/cms/records/[id]/fields/route");
  const approve = await import("@/app/api/admin/cms/records/[id]/approve/route");
  const publish = await import("@/app/api/admin/cms/records/[id]/publish/route");
  await switchRoute.POST(new NextRequest(`${ORIGIN}/api/admin/cms/import/switch`, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, cookie: `admin_sid=${token}` }, body: JSON.stringify({ on: true, confirm: true }) }));

  process.env.GEMINI_API_KEY = "fast-import-test-key-not-real";
  let aiCalls = 0;
  const outside = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (/generativelanguage\.googleapis\.com/.test(String(input instanceof Request ? input.url : input))) { aiCalls++; return new Response("{}", { status: 400 }); }
    return outside(input, init);
  }) as typeof fetch;

  type Item = { id: string; kind: string; fieldPath: string; value: unknown; action: string; defaultTicked: boolean; flags: string[]; claims: Array<{ retrievalId: string; quote?: string }> };
  type Prop = { items: Item[]; warnings: string[]; meta: { readBy?: string; packageCheck?: { ticked: number }; sources: Array<{ id: string; declaredKind: string; evidenceOnly?: boolean; label: string }> } };
  let year = 2600;
  const preview = async (sources: unknown[], job: { org: string; name: string; title: string }, opts: { recordId?: string } = {}) => {
    const f = new FormData();
    if (opts.recordId) { f.set("mode", "EXISTING"); f.set("recruitmentId", opts.recordId); }
    else { f.set("mode", "NEW"); f.set("newJob", JSON.stringify({ organizationId: job.org, organizationName: job.name, recruitmentYear: year++, title: job.title, govType: "PSU" })); }
    f.set("sources", JSON.stringify(sources));
    f.set("readMode", "CODE_ONLY");
    const r = await previewRoute.POST(new NextRequest(`${ORIGIN}/api/admin/cms/import/preview`, { method: "POST", headers: { origin: ORIGIN, cookie: `admin_sid=${token}` }, body: f }));
    const body = (await r.json()) as Record<string, unknown>;
    return { status: r.status, importId: String(body.importId), prop: body.proposal as Prop | undefined, error: body.error };
  };
  const pkg = (text: string) => ({ declaredKind: "RESEARCH", method: "paste", text, prepared: true });
  const saveTicked = async (importId: string, prop: Prop) =>
    service.applyImportFlow({ importId, adminId, selected: prop.items.filter((i) => i.defaultTicked).map((i) => i.id), confirmReplaceVerified: false, override: null });
  const item = (p: Prop | undefined, path: string) => p?.items.find((i) => i.fieldPath === path);
  const jobs = async () => (await pg.query("SELECT id, record_revision FROM recruitments ORDER BY id")).rows as Array<{ id: string; record_revision: string }>;

  // ── A ──
  section(S.A);
  const before = await jobs();
  const notice = { declaredKind: "OFFICIAL_NOTIFICATION", method: "paste", evidenceOnly: true,
    url: "https://sbi.bank.in/documents/77530/57941334/TEST_ADV_CRPD_SCO_31.pdf",
    attestation: "Copied from the official SBI advertisement PDF for this test (synthetic).",
    text: `GRADE / VACANCY/ AGE
Total 03 01 02 01 13 20
08 posts of Ex- Servicemen is clubbed for all the above mentioned posts.
Online written test tentatively in December ${Y}
Last date for online registration: 25.11.${Y}` };
  const a = await preview([pkg(sbi31()), notice], { org: "sbi", name: "State Bank of India", title: `TEST RECORD SBI Data Scientist ${Y}` });
  const p = a.prop;
  check("A1 the preview is made by code only: no AI request", a.status === 201 && !!p && aiCalls === 0 && p.meta.readBy === "CODE", { status: a.status, aiCalls, error: a.error });
  const table = item(p, "vacancies.table")?.value as { rows: Array<{ at: { post: string }; cells: Record<string, number> }> } | undefined;
  check("A2 vacancy table with the 3 posts and their category split",
    table?.rows.length === 3 && table.rows[1].at.post === "Manager (Data Scientist)" && table.rows[1].cells.ur === 9 && table.rows[1].cells.sc === 2, table?.rows.map((r) => [r.at.post, r.cells]));
  const age = item(p, "age")?.value as { postWise?: Array<{ post: string; min: number; max: number }> } | undefined;
  check("A3 age post by post for the 3 posts", age?.postWise?.length === 3 && age.postWise[2].max === 32 && age.postWise[0].min === 27, age);
  const elig = item(p, "eligibility")?.value as Array<{ post: string; qualification?: string[]; experience?: string[]; payScale?: string }> | undefined;
  check("A4 eligibility post by post: the common qualification and each post's own experience and pay",
    elig?.length === 3 && elig.every((e) => e.qualification?.[0]?.startsWith("B.E./B.Tech") && e.qualification.some((q) => /60% marks/.test(q)))
      && /6 years/.test(elig[0].experience?.[0] ?? "") && /4\+ years/.test(elig[1].experience?.[0] ?? "") && /^MMGS-II\b/.test(elig[2].payScale ?? ""), elig);
  const pay = item(p, "financial.payScale")?.value as string | undefined;
  check("A5 pay post by post in the pay field", !!pay && /Chief Manager \(Data Scientist\): SMGS-IV/.test(pay) && /Deputy Manager \(Data Scientist\): MMGS-II/.test(pay), pay);
  const listing = item(p, "classification")?.value as Record<string, string> | undefined;
  check("A6 listing details: qualification, category, location, short description",
    listing?.qualification === "Graduate" && listing.category === "banking" && listing.state === "Mumbai / All India" && /20 Data Scientists/.test(listing.shortDescription ?? ""), listing);
  const apply = p?.items.find((i) => i.fieldPath === "links#APPLY_ONLINE");
  check("A7 fees, dates, selection, how to apply and the Apply link are offered; the IBPS-run page is never called official",
    item(p, "financial.feeGeneral")?.value === 750 && item(p, "dates.applicationCloseDate")?.value === `${Y}-12-10` && item(p, "dates.feePaymentCloseDate")?.value === `${Y}-12-10`
      && !!item(p, "selection") && (item(p, "howToApply")?.value as string[] | undefined)?.length === 2 && !!apply && (apply.value as { official?: boolean }).official === false, p?.items.map((i) => [i.fieldPath, i.defaultTicked]));
  const ticked = (path: string) => p?.items.filter((i) => i.fieldPath === path).every((i) => i.defaultTicked) ?? false;
  check("A8 the checks tick the table, eligibility, age, listing and SBI's own link; the separate total and the unchecked registration page are left",
    ["vacancies.table", "eligibility", "age", "classification", "financial.payScale", "links#OFFICIAL_WEBSITE", "dates.applicationCloseDate"].every(ticked)
      && !p!.items.some((i) => (i.fieldPath === "vacancies.total" || i.fieldPath === "vacancies.breakdown" || i.fieldPath === "links#APPLY_ONLINE") && i.defaultTicked), p?.items.map((i) => [i.fieldPath, i.defaultTicked, i.flags.slice(-1)[0]]));
  let savedA: { recruitmentId: string } | null = null;
  try { savedA = await saveTicked(a.importId, p!); } catch (e) { savedA = null; console.log("   save error:", (e as Error).message); }
  const jobA = savedA ? await getRecruitmentById(savedA.recruitmentId) : null;
  const pubA = savedA ? (await pg.query("SELECT count(*)::int AS n FROM published_recruitments WHERE recruitment_id = $1", [savedA.recruitmentId])).rows[0].n : -1;
  check("A9 saved in ONE save with the default ticks: a DRAFT holding every post-wise detail, without the unchecked page; nothing published",
    !!jobA && jobA.draftState === "DRAFT" && pubA === 0 && (jobA.eligibility.value as unknown[]).length === 3 && (jobA.age.value?.postWise?.length ?? 0) === 3
      && (jobA.vacancies.table?.value?.rows.length ?? 0) === 3 && jobA.vacancies.total?.value === 20 && jobA.classification?.category === "banking"
      && !jobA.links.some((l) => /ibpsreg/.test(l.url)) && jobA.dates.feePaymentCloseDate?.value === `${Y}-12-10`,
    jobA && { elig: (jobA.eligibility.value as unknown[])?.length, age: jobA.age.value?.postWise?.length, rows: jobA.vacancies.table?.value?.rows.length, total: jobA.vacancies.total?.value, cat: jobA.classification?.category, links: jobA.links.map((l) => [l.type, l.url]), fee: jobA.financial.feePaymentCloseDate?.value, feeDates: (jobA as unknown as { dates: Record<string, { value?: unknown }> }).dates?.feePaymentCloseDate?.value, feeItem: p?.items.filter((i) => i.fieldPath === "dates.feePaymentCloseDate").map((i) => [i.value, i.defaultTicked, i.flags]), pub: pubA });
  const after = await jobs();
  check("A10 no other job changed", after.length === before.length + 1 && before.every((b) => after.find((x) => x.id === b.id)?.record_revision === b.record_revision), { before: before.length, after: after.length });

  // ── B ──
  section(S.B);
  const b = await preview([pkg(RCF)], { org: "rcfl", name: "Rashtriya Chemicals and Fertilizers Limited", title: `TEST RECORD RCF ${Y}` });
  let savedB: { recruitmentId: string } | null = null;
  try { savedB = b.prop ? await saveTicked(b.importId, b.prop) : null; } catch (e) { console.log("   save error:", (e as Error).message); }
  const jobB = savedB ? await getRecruitmentById(savedB.recruitmentId) : null;
  const eligB = jobB?.eligibility.value as Array<{ post: string; qualification?: string[]; experience?: string[] }> | undefined;
  check("B1 5 posts' eligibility and the 5-row table, saved in one save",
    eligB?.length === 5 && (jobB?.vacancies.table?.value?.rows.length ?? 0) === 5 && jobB?.vacancies.total?.value === 81 && /2 years driving/.test(eligB[3].experience?.[0] ?? "") && !eligB[0].experience,
    { elig: eligB?.map((e) => [e.post, e.qualification?.length, e.experience]), total: jobB?.vacancies.total, items: b.prop?.items.map((i) => [i.fieldPath, i.defaultTicked]) });
  const feeTable = item(b.prop, "financial.feeTable")?.value as Array<{ groups?: string[]; exempt?: boolean; label?: string }> | undefined;
  check("B2 fees by category keep women and ex-servicemen exempt", JSON.stringify(feeTable ?? []).match(/Female|women/i) !== null && JSON.stringify(feeTable ?? []).match(/Ex-Serviceman|ex-?servicemen/i) !== null && JSON.stringify(feeTable).includes("exempt"),
    { feeTable, fees: b.prop?.items.filter((i) => /financial/.test(i.fieldPath)).map((i) => [i.fieldPath, i.value]) });
  check("B3 the RCF site is trusted for RCF: its links start ticked", !!b.prop?.items.find((i) => i.fieldPath === "links#OFFICIAL_WEBSITE" && i.defaultTicked && (i.value as { official?: boolean }).official), b.prop?.items.filter((i) => i.kind === "LINK").map((i) => [i.fieldPath, i.defaultTicked, i.value]));

  // ── C ──
  section(S.C);
  const c = await preview([pkg(sbi28("Total Vacancies: 60"))], { org: "sbi", name: "State Bank of India", title: `TEST RECORD SBI Security ${Y}` });
  const tot = item(c.prop, "vacancies.total");
  let savedC: { recruitmentId: string } | null = null;
  let errC = "";
  try { savedC = c.prop ? await saveTicked(c.importId, c.prop) : null; } catch (e) { errC = (e as Error).message; }
  check("C1 a table and a total that agree: the total is left (the table is the figures) and the save succeeds",
    !!tot && !tot.defaultTicked && tot.flags.some((f) => /vacancy table above is the job's figures/.test(f)) && !!savedC, { tot: tot && [tot.defaultTicked, tot.flags], errC });
  const jobC = savedC ? await getRecruitmentById(savedC.recruitmentId) : null;
  check("C2 the saved job's total is the table's 60", jobC?.vacancies.total?.value === 60 && (jobC?.vacancies.table?.value?.rows.length ?? 0) === 1, jobC?.vacancies.total);

  // ── D ──
  section(S.D);
  const d1 = await preview([pkg(sbi28("Total Vacancies: 80").replace("| 25 | 60 |", "| 25 | 81 |").replace("| 9 | 4 | 16 | 6 | 25 |", "| 9 | 4 | 16 | 6 | 46 |"))], { org: "sbi", name: "State Bank of India", title: `TEST RECORD SBI Mismatch ${Y}` });
  const t1 = item(d1.prop, "vacancies.table"), n1 = item(d1.prop, "vacancies.total");
  check("D1 a table that adds up to 81 against a total of 80: neither is ticked, and the reason is said",
    !!t1 && !!n1 && !t1.defaultTicked && !n1.defaultTicked && t1.flags.some((f) => /adds up to 81, the text's total is 80/.test(f)), { t1: t1 && [t1.defaultTicked, t1.flags], n1: n1 && [n1.defaultTicked, n1.value] });
  const examLine = `TEST RECORD SSC Exam ${Y}\nLast Date to Apply: 7 Oct ${Y}\nOnline Application Starts: 7 Sep ${Y}\nApplication Fee: General Rs. 100, SC/ST Nil\n`;
  const d2 = await preview([pkg(examLine.replace(`Last Date to Apply: 7 Oct ${Y}`, `Last Date: 31 Dec ${Y} (Tier-I examination ends)`))], { org: "ssc", name: "Staff Selection Commission", title: `TEST RECORD SSC Exam ${Y}` });
  const close2 = item(d2.prop, "dates.applicationCloseDate");
  check("D2 an application date whose line is about the exam is not ticked",
    !close2 || (!close2.defaultTicked && close2.flags.some((f) => /about an exam/.test(f))), close2 && [close2.value, close2.defaultTicked, close2.flags]);
  const d3 = await preview([pkg(sbi31().replace("Experience (Deputy Manager (Data Scientist))", "Experience (Assistant Manager (Data Scientist))"))], { org: "sbi", name: "State Bank of India", title: `TEST RECORD SBI Posts ${Y}` });
  const e3 = item(d3.prop, "eligibility");
  check("D3 eligibility for a post the table does not have is not ticked", !!e3 && !e3.defaultTicked && e3.flags.some((f) => /Assistant Manager \(Data Scientist\).*not a post of the vacancy table/.test(f)), e3 && e3.flags.slice(-2));
  const noAge = sbi31().replace(/Post-wise age limit[\s\S]*?Eligibility\n/, "Eligibility\n").replace(/\/31\b/g, "/41");
  const d4 = await preview([pkg(noAge)], { org: "sbi", name: "State Bank of India", title: `TEST RECORD SBI No Age ${Y}` });
  let jobD4 = null;
  try { const s4 = d4.prop ? await saveTicked(d4.importId, d4.prop) : null; jobD4 = s4 ? await getRecruitmentById(s4.recruitmentId) : null; } catch (e) { console.log("   save error:", (e as Error).message); }
  const review4 = jobD4 ? await buildPublicationReview(jobD4, `${Y}-01-15`) : null;
  check("D4 a package with no age offers no age, and the publication review says it is missing",
    !item(d4.prop, "age") && !!review4 && JSON.stringify(review4).includes("Age limit"), review4 && Object.keys(review4));
  const d5 = await preview([pkg(examLine.replace(`Online Application Starts: 7 Sep ${Y}`, `Online Application Starts: 9 Oct ${Y}`))], { org: "ssc", name: "Staff Selection Commission", title: `TEST RECORD SSC Order ${Y}` });
  const o5 = item(d5.prop, "dates.applicationOpenDate"), c5 = item(d5.prop, "dates.applicationCloseDate");
  check("D5 a last date before the opening date: neither is ticked", !!o5 && !!c5 && !o5.defaultTicked && !c5.defaultTicked && c5.flags.some((f) => /before the opening date/.test(f)), [o5?.value, c5?.value, o5?.defaultTicked, c5?.defaultTicked]);

  // ── E ──
  section(S.E);
  const src = p?.meta.sources.find((x) => x.declaredKind === "OFFICIAL_NOTIFICATION");
  const kept = src ? (await pg.query("SELECT r.id, s.sha256, length(s.text) AS n FROM source_retrievals r JOIN source_documents s ON s.sha256 = r.source_sha256 WHERE r.id = $1", [src.id]).catch(() => ({ rows: [] as Array<Record<string, unknown>> }))).rows[0] : null;
  check("E1 an official notice kept as evidence only: kept (text, fingerprint), no value read from it",
    !!src?.evidenceOnly && /kept as evidence, not read/.test(src.label) && !p!.items.some((i) => i.kind === "FIELD" && i.claims.some((c) => c.retrievalId === src.id)), { src, kept });
  check("E2 its misleading lines (8 ex-servicemen posts, exam dates) produce nothing",
    !p!.items.some((i) => (i.fieldPath === "vacancies.total" && i.value === 8) || (i.fieldPath === "dates.applicationCloseDate" && i.value === `${Y}-11-25`)), p?.items.filter((i) => /vacancies|dates/.test(i.fieldPath)).map((i) => [i.fieldPath, i.value]));
  const own = p?.items.find((i) => i.fieldPath === "links#OFFICIAL_NOTIFICATION");
  check("E3 its own address is still offered as the notification link", !!own && /TEST_ADV_CRPD_SCO_31/.test((own.value as { url: string }).url) && (own.value as { official?: boolean }).official === true, own?.value);
  check("E4 D2: ibpsreg.ibps.in is not SBI's at any path (no \"/sbi\" trust)",
    ["https://ibpsreg.ibps.in/sbifteoct26/", "https://ibpsreg.ibps.in/sbiameoct26/", "https://ibpsreg.ibps.in/bobsoaug26/", "https://ibpsreg.ibps.in/"].every((u) => originForUrl("sbi", u).role === "UNLISTED")
      && originForUrl("bank-of-baroda", "https://ibpsreg.ibps.in/sbifteoct26/").role === "UNLISTED");
  const e5 = await preview([pkg(sbi31().replace("https://ibpsreg.ibps.in/sbifteoct96/", "https://www.freejobalert.com/sbi-data-scientist/"))], { org: "sbi", name: "State Bank of India", title: `TEST RECORD SBI Portal ${Y}` });
  const portal = e5.prop?.items.find((i) => i.kind === "LINK" && /freejobalert/.test((i.value as { url: string }).url));
  check("E5 a job-news portal Apply link is never ticked", !portal || !portal.defaultTicked, portal && [portal.fieldPath, portal.defaultTicked, portal.flags]);

  // ── F ──
  section(S.F);
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const req = (path: string, method: string, body?: unknown) =>
    new NextRequest(`${ORIGIN}${path}`, { method, headers: { "content-type": "application/json", origin: ORIGIN, cookie: `admin_sid=${token}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  const created = await (await records.POST(req("/api/admin/cms/records", "POST", {
    organizationId: "ssc", organizationName: "Staff Selection Commission", govType: "Central Govt", title: `TEST RECORD SSC CHSL ${Y}`, recruitmentYear: Y,
  }))).json();
  const id: string = created.record.id;
  let rev: string = created.record.recordRevision;
  const patch = async (fieldPath: string, value: unknown) => {
    const res = await fields.PATCH(req(`/api/admin/cms/records/${id}/fields`, "PATCH", { fieldPath, field: { value, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true }, clientRevision: rev, reason: "setup" }), ctx(id));
    const body = await res.json();
    if (res.status === 200) rev = body.record.recordRevision;
    return res.status;
  };
  await patch("links", [{ type: "OFFICIAL_WEBSITE", label: "SSC", url: "https://ssc.gov.in/portal1", official: true }, { type: "OFFICIAL_NOTIFICATION", label: "Notice", url: "https://ssc.gov.in/notice.pdf", official: true }]);
  await patch("dates.applicationCloseDate", `${Y}-10-07`);
  await patch("examStages", [{ name: "Tier 1", order: 1, status: "SCHEDULED", dateIso: `${Y}-11-30`, certainty: "TENTATIVE", dateDisplay: `30 Nov – 31 Dec ${Y}` }]);
  await approve.POST(req(`/api/admin/cms/records/${id}/approve`, "POST"), ctx(id));
  const pubStatus = (await publish.POST(req(`/api/admin/cms/records/${id}/publish`, "POST", await approved(id)), ctx(id))).status;
  const snap = async () => (await pg.query("SELECT count(*)::int AS n, max(md5(snapshot::text)) FILTER (WHERE published_at = (SELECT max(published_at) FROM published_recruitments WHERE recruitment_id = $1)) AS h FROM published_recruitments WHERE recruitment_id = $1", [id])).rows[0] as { n: number; h: string };
  const snap0 = await snap();
  const longSource = `SSC notice on the city of examination and the Admission Certificate for Combined Higher Secondary (10+2) Level Examination ${Y} (CBE) (Tier-I), dated 23 Nov ${Y}`;
  const upd = `LN Update v1
Job: TEST RECORD SSC CHSL ${Y}
Notice number: None
Organisation: Staff Selection Commission
Update type: Schedule
Source: ${longSource}
Source link: https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/notice_test.pdf

Exam Stages:
Stage: Tier 1 | Status: Scheduled | From: 3 Dec ${Y} | Until: 31 Dec ${Y} | As written: 3 – 31 Dec ${Y} | Confirmed`;
  const f1 = await preview([pkg(upd)], { org: "ssc", name: "", title: "" }, { recordId: id });
  const st = f1.prop?.items.find((i) => i.fieldPath === "examStages");
  check("F1 an LN Update with a 150-character Source line still offers its exam stages", pubStatus === 200 && longSource.length > 140 && !!st, { pubStatus, len: longSource.length, items: f1.prop?.items.map((i) => i.fieldPath), err: f1.error });
  let jobF1 = null;
  try { if (f1.prop && st) { await service.applyImportFlow({ importId: f1.importId, adminId, selected: [st.id], confirmReplaceVerified: false, override: null }); jobF1 = await getRecruitmentById(id); } } catch (e) { console.log("   save error:", (e as Error).message); }
  const prov = (jobF1?.examStages?.[0] as { dateProvenance?: string } | undefined)?.dateProvenance ?? "";
  check("F2 the stage's date source is shortened to 120 characters, and the save succeeds", !!jobF1 && prov.length > 0 && prov.length <= 120 && prov.endsWith("…") && jobF1.examStages[0].dateIso === `${Y}-12-03`, { prov, len: prov.length });
  const swap = `LN Update v1
Job: TEST RECORD SSC CHSL ${Y}
Notice number: None
Organisation: Staff Selection Commission
Update type: Correction
Source: SSC website, dated 24 Nov ${Y}
Source link: https://ssc.gov.in/

Important Links:
Official Website: SSC | https://ssc.gov.in/
Remove: Link: https://ssc.gov.in/portal1`;
  const f3 = await preview([pkg(swap)], { org: "ssc", name: "", title: "" }, { recordId: id });
  let jobF3 = null; let errF3 = "";
  try {
    const sel = (f3.prop?.items ?? []).filter((i) => i.fieldPath === "links" || (i.kind === "LINK" && /ssc\.gov\.in\/$/.test((i.value as { url: string }).url))).map((i) => i.id);
    await service.applyImportFlow({ importId: f3.importId, adminId, selected: sel, confirmReplaceVerified: false, override: null });
    jobF3 = await getRecruitmentById(id);
  } catch (e) { errF3 = (e as Error).message; }
  check("F3 an LN Update that removes one link and adds another saves in one go",
    !!jobF3 && !jobF3.links.some((l) => l.url === "https://ssc.gov.in/portal1") && jobF3.links.some((l) => l.url === "https://ssc.gov.in/") && jobF3.links.some((l) => l.url === "https://ssc.gov.in/notice.pdf"),
    { errF3, links: jobF3?.links.map((l) => l.url), items: f3.prop?.items.map((i) => [i.fieldPath, i.kind]) });
  const snap1 = await snap();
  check("F4 the live job's public snapshot is unchanged by both saves", snap1.n === snap0.n && snap1.h === snap0.h && snap0.n === 1, { snap0, snap1 });

  // ── G ──
  section(S.G);
  const g1 = await preview([pkg(NTPC)], { org: "ntpc", name: "NTPC Limited", title: `TEST RECORD NTPC Experienced ${Y}` });
  const ageG = item(g1.prop, "age");
  const pw = (ageG?.value as { postWise?: Array<{ post: string; min?: number; max?: number }> } | undefined)?.postWise ?? [];
  check("G1 NTPC: the age is offered post by post, each post's maximum (45, 42, 40) and no minimum",
    JSON.stringify(pw.map((p) => [p.post, p.min ?? null, p.max])) === JSON.stringify([["Senior Manager (Finance)", null, 45], ["Manager (Finance)", null, 42], ["Deputy Manager (HR)", null, 40]]) && pw.every((p) => !("min" in p)), { status: g1.status, pw, error: g1.error });
  check("G2 the missing date the age is counted on is said on the age item", !!ageG && ageG.flags.some((f) => /no date the age is counted on/.test(f)), ageG?.flags);
  let jobG = null;
  try { const sg = g1.prop ? await saveTicked(g1.importId, g1.prop) : null; jobG = sg ? await getRecruitmentById(sg.recruitmentId) : null; } catch (e) { console.log("   save error:", (e as Error).message); }
  const savedPw = (jobG?.age?.value as { postWise?: Array<{ post: string; min?: number; max?: number }> } | undefined)?.postWise ?? [];
  check("G3 saved in one save with the default ticks: the draft holds the three upper ages, no minimum",
    !!jobG && jobG.draftState === "DRAFT" && savedPw.map((p) => p.max).join(",") === "45,42,40" && savedPw.every((p) => p.min === undefined), { state: jobG?.draftState, savedPw, ticked: ageG?.defaultTicked });
  const unreadable = NTPC.replace(/ (45|42|40) years$/gm, " as per the notice").replace("Advt. No. 21/96", "Advt. No. 22/96").replace("Advertisement No.: 21/96", "Advertisement No.: 22/96");
  const g4 = await preview([pkg(unreadable)], { org: "ntpc", name: "NTPC Limited", title: `TEST RECORD NTPC Unreadable Age ${Y}` });
  const top = g4.prop?.warnings ?? [];
  const countNote = top.find((w) => /^Prepared package checked/.test(w)) ?? "";
  check("G4 an age table code cannot read: the top of the review warns, and the count of what is left is not zero",
    !item(g4.prop, "age") && top.some((w) => /^Age limit not read: .*Post-wise age limit/.test(w)) && !/; 0 left for you to decide/.test(countNote) && /Not read, so not in the draft: the age limit/.test(countNote), { top, error: g4.error });
  let jobG4 = null;
  try { const s4 = g4.prop ? await saveTicked(g4.importId, g4.prop) : null; jobG4 = s4 ? await getRecruitmentById(s4.recruitmentId) : null; } catch (e) { console.log("   save error:", (e as Error).message); }
  const reviewG4 = jobG4 ? await buildPublicationReview(jobG4, `${Y}-01-05`) : null;
  check("G5 the publication review of that draft says the age limit is missing", !!reviewG4 && JSON.stringify(reviewG4).includes("Age limit"), reviewG4 && Object.keys(reviewG4));
  const g6 = await preview([pkg(sbi31().replace(/\/31/g, "/61"))], { org: "sbi", name: "State Bank of India", title: `TEST RECORD SBI Ranges ${Y}` });
  const r6 = ((item(g6.prop, "age")?.value as { postWise?: Array<{ min?: number; max?: number }> } | undefined)?.postWise ?? []).map((p) => `${p.min}-${p.max}`).join(",");
  check("G6 a range table (SBI /31) still reads 27-37, 26-36, 24-32, and its review has no age warning",
    r6 === "27-37,26-36,24-32" && !(g6.prop?.warnings ?? []).some((w) => /^Age limit not read/.test(w)), { r6, warnings: g6.prop?.warnings });

  const reviewG = jobG ? await buildPublicationReview(jobG, `${Y}-01-05`) : null;
  check("G7 the publication review of the saved NTPC draft says the date the age is counted on is missing",
    !!reviewG && JSON.stringify(reviewG).includes("AGE_DATE_MISSING"), reviewG && JSON.stringify(reviewG).slice(0, 400));

  // ── H ──
  section(S.H);
  const h1 = await preview([pkg(sbi31().replace(/\/31\b/g, "/71"))], { org: "sbi", name: "State Bank of India", title: `TEST RECORD SBI Unchecked Page ${Y}` });
  const a1 = h1.prop?.items.find((i) => i.fieldPath === "links#APPLY_ONLINE" && /ibpsreg/.test((i.value as { url: string }).url));
  check("H1 SBI /31 with an IBPS registration page not checked for it: offered, never official, not ticked, the reason said",
    !!a1 && !a1.defaultTicked && (a1.value as { official?: boolean }).official === false && a1.flags.some((f) => /not a registration page checked for this notification/.test(f)), a1 && [a1.defaultTicked, a1.value, a1.flags]);
  const fire = sbi31().replace(/CRPD\/SCO\/\d+-97\/31/g, "CRPD/SCO/2026-27/29").replace("https://ibpsreg.ibps.in/sbifteoct96/", "https://ibpsreg.ibps.in/sbiameoct26/");
  const h2 = await preview([pkg(fire)], { org: "sbi", name: "State Bank of India", title: `TEST RECORD SBI Checked Page ${Y}` });
  const a2 = h2.prop?.items.find((i) => i.fieldPath === "links#APPLY_ONLINE" && /sbiameoct26/.test((i.value as { url: string }).url));
  check("H2 SBI Fire's checked page on a package of SBI Fire's notification: ticked, worded as run by another body, not official",
    !!a2 && a2.defaultTicked && (a2.value as { official?: boolean }).official === false && a2.flags.some((f) => /registration page checked for this notification \(CRPD\/SCO\/2026-27\/29\) — run by another body/.test(f)),
    { a2: a2 && [a2.defaultTicked, a2.value, a2.flags], num: h2.prop?.items.filter((i) => i.fieldPath === "identity.notificationNumber").map((i) => [i.value, i.defaultTicked]), error: h2.error });
  const other = fire.replace(/CRPD\/SCO\/2026-27\/29/g, "CRPD/SCO/2026-27/72");
  const h3 = await preview([pkg(other)], { org: "sbi", name: "State Bank of India", title: `TEST RECORD SBI Other Notice ${Y}` });
  const a3 = h3.prop?.items.find((i) => i.fieldPath === "links#APPLY_ONLINE" && /sbiameoct26/.test((i.value as { url: string }).url));
  check("H3 the same checked page on another SBI notification: not ticked", !!a3 && !a3.defaultTicked, a3 && [a3.defaultTicked, a3.flags]);
  const upscPkg = sbi31().replace(/\/31\b/g, "/81").replace("https://ibpsreg.ibps.in/sbifteoct96/", "https://upsconline.nic.in/ora/VacancyNoticePub.php").replace("https://sbi.bank.in/web/careers/current-openings", "https://upsc.gov.in/recruitment");
  const h4 = await preview([pkg(upscPkg)], { org: "upsc", name: "Union Public Service Commission", title: `TEST RECORD UPSC Partner Apply ${Y}` });
  const a4 = h4.prop?.items.find((i) => i.fieldPath === "links#APPLY_ONLINE" && /upsconline\.nic\.in/.test((i.value as { url: string }).url));
  check("H4 UPSC's listed application site (upsconline.nic.in): ticked as a partner, not official; the no-apply-link warning is answered",
    !!a4 && a4.defaultTicked && (a4.value as { official?: boolean }).official === false && a4.flags.some((f) => /^ticked: the application site listed for this organisation \(run by another body/.test(f))
      && !(h4.prop?.warnings ?? []).some((w) => /^No Apply Online link from the recruiting body/.test(w)), { a4: a4 && [a4.defaultTicked, a4.value, a4.flags], warnings: h4.prop?.warnings, error: h4.error });
  const offered = [[h1, "sbi"], [h2, "sbi"], [h3, "sbi"], [h4, "upsc"], [a, "sbi"]] as const;
  const bad = offered.flatMap(([x, org]) => (x.prop?.items ?? []).filter((i) => i.kind === "LINK" && (i.value as { official?: boolean }).official === true && originForUrl(org, (i.value as { url: string }).url).role !== "AUTHORITY").map((i) => (i.value as { url: string }).url));
  check("H5 every link offered as official is on the organisation's own (AUTHORITY) host", bad.length === 0, bad);

  globalThis.fetch = outside;
  summary();
})().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(1); });

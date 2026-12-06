// Organisation badge fix (6 Dec 2026): a body's badge only when the name IS that body (full name or official
// abbreviation). Before, any name containing "Uttar Pradesh", "Bihar", "Madhya Pradesh" or "Railway" took the state
// PSC's (or RRB's) badge, so UPSSSC and the UP Police board showed UPPSC, BTSC showed BPSC, MP ESB showed MPPSC.
// Organisation names below are public bodies' official names; jobs are SYNTHETIC (invented titles, dates, addresses)
// and built the way public pages get them: record → snapshot (projectForPreview) → page data (the adapter).
//   npx tsx --tsconfig tsconfig.json tests/cms/org-badge.test.tsx
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { suite, test, assert } from "../intelligence/suite";
import { getOrgIdentity, normalizeOrgName, ORG_REGISTRY } from "@/lib/orgRegistry";
import { OrganizationLogo } from "@/components/common/OrganizationLogo";
import { JobCard } from "@/components/jobs/JobCard";
import { MarketplaceJobCard } from "@/components/jobs/MarketplaceJobCard";
import { JobDetailHeader } from "@/components/jobs/JobDetailHeader";
import { LifecycleLinkCard } from "@/components/lifecycle/LifecycleLinkList";
import { TodayProvider } from "@/lib/india-today";
import { projectForPreview } from "@/lib/cms/projector";
import { snapshotToGovernmentRecruitment } from "@/lib/cms/adapter";
import type { RecruitmentRecord, ProvenanceField } from "@/types/recruitment-record";
import type { GovernmentRecruitment } from "@/types";

const id = (name: string | null | undefined) => getOrgIdentity(name).id;
const short = (name: string | null | undefined) => getOrgIdentity(name).shortName;
const PSC_IDS = ["uppsc", "bpsc", "mppsc", "rpsc", "mpsc", "upsc"];

suite("Organisation badges: exact names and abbreviations, never a state name");

// ── The seven bodies ────────────────────────────────────────────────

test("OB01 UPPSC keeps its badge: full name, abbreviation, case, spacing and punctuation", () => {
  for (const n of ["Uttar Pradesh Public Service Commission", "UPPSC", "uppsc", "  Uttar  Pradesh Public Service Commission ",
    "Uttar Pradesh Public Service Commission (UPPSC)", "UTTAR PRADESH PUBLIC SERVICE COMMISSION", "U.P. P.S.C.", "U.P.P.S.C.", "u. p. p. s. c.", "UP PSC"])
    assert.equal(id(n), "uppsc", n);
  assert.equal(short("Uttar Pradesh Public Service Commission"), "UPPSC");
});

test("OB02 UPSSSC never resolves to UPPSC (nor to SSC, whose abbreviation it contains)", () => {
  for (const n of ["Uttar Pradesh Subordinate Services Selection Commission", "UPSSSC", "upsssc", "UP SSSC",
    "Uttar Pradesh Subordinate Services Selection Commission (UPSSSC)", "uttar pradesh subordinate services selection commission."]) {
    assert.equal(id(n), "upsssc", n);
    assert.notEqual(id(n), "uppsc", n);
    assert.notEqual(id(n), "ssc", n);
  }
  assert.equal(short("Uttar Pradesh Subordinate Services Selection Commission"), "UPSSSC");
});

test("OB03 UPPRPB (UP Police Recruitment and Promotion Board) never resolves to UPPSC", () => {
  for (const n of ["Uttar Pradesh Police Recruitment and Promotion Board", "Uttar Pradesh Police Recruitment & Promotion Board",
    "UP Police Recruitment and Promotion Board", "UPPRPB", "UPPBPB", "Uttar Pradesh Police Recruitment and Promotion Board (UPPRPB)"]) {
    assert.equal(id(n), "upprpb", n);
    assert.notEqual(id(n), "uppsc", n);
  }
  assert.equal(short("Uttar Pradesh Police Recruitment and Promotion Board"), "UPPRPB");
});

test("OB04 BPSC keeps its badge, with and without the abbreviation in brackets", () => {
  for (const n of ["Bihar Public Service Commission", "Bihar Public Service Commission (BPSC)", "BPSC", "bihar public service commission"])
    assert.equal(id(n), "bpsc", n);
});

test("OB05 BTSC never resolves to BPSC", () => {
  for (const n of ["Bihar Technical Service Commission", "Bihar Technical Service Commission (BTSC)", "BTSC", "btsc"]) {
    assert.equal(id(n), "btsc", n);
    assert.notEqual(id(n), "bpsc", n);
  }
  assert.equal(short("Bihar Technical Service Commission (BTSC)"), "BTSC");
});

test("OB06 MPPSC keeps its badge", () => {
  for (const n of ["Madhya Pradesh Public Service Commission", "MPPSC", "MP PSC", "Madhya Pradesh Public Service Commission (MPPSC)"])
    assert.equal(id(n), "mppsc", n);
});

test("OB07 MP ESB never resolves to MPPSC", () => {
  for (const n of ["Madhya Pradesh Employees Selection Board", "MP Employees Selection Board", "MPESB", "MP ESB", "MP-ESB",
    "Madhya Pradesh Employees Selection Board (MPESB)"]) {
    assert.equal(id(n), "mpesb", n);
    assert.notEqual(id(n), "mppsc", n);
  }
});

test("OB08 the four new bodies use the neutral slate style, never another body's colours", () => {
  for (const k of ["upsssc", "upprpb", "btsc", "mpesb"] as const) {
    const o = ORG_REGISTRY[k];
    assert.equal(o.bgLight, "bg-slate-100 border-slate-200", k);
    assert.equal(o.textColor, "text-slate-700", k);
    assert.equal(o.officialLogoSvg, undefined, `${k}: no logo`);
  }
});

// ── Collisions and fallback ────────────────────────────────────────

test("OB09 a state name inside another body's name never borrows a PSC badge", () => {
  for (const n of ["Uttar Pradesh Basic Education Board", "Bihar Police Subordinate Services Commission", "Bihar Staff Selection Commission",
    "Madhya Pradesh High Court", "Rajasthan Staff Selection Board", "Maharashtra State Electricity Board", "Bihar", "Uttar Pradesh",
    "Andhra Pradesh Public Service Commission", "Tamil Nadu Public Service Commission", "SAIL Bhilai Steel Plant"]) {
    assert.ok(id(n).startsWith("custom-"), `${n} -> ${id(n)}`);
    assert.ok(!PSC_IDS.includes(id(n)), n);
  }
});

test("OB10 similar abbreviations do not match: containing a known abbreviation is not enough", () => {
  const cases: Array<[string, string]> = [["HSSC", "ssc"], ["OSSC", "ssc"], ["DSSSB", "ssc"], ["UPSSC", "upsc"], ["BPSSC", "bpsc"],
    ["MPPSC Board of Revenue", "mppsc"], ["SBI Life Insurance", "sbi"], ["RRB Bank", "rrb"], ["High Court of Punjab and Haryana (S.S.S.C.)", "ssc"]];
  for (const [n, not] of cases) assert.notEqual(id(n), not, n);
});

test("OB11 railway bodies other than the RRBs no longer show the RRB badge", () => {
  for (const n of ["Railway Recruitment Cell, North Western Railway", "Indian Railways", "North Western Railway"]) assert.notEqual(id(n), "rrb", n);
  for (const n of ["Railway Recruitment Boards", "Railway Recruitment Boards (RRB)", "Railway Recruitment Board", "RRB"]) assert.equal(id(n), "rrb", n);
});

test("OB12 a name whose parts point to two different bodies gets the neutral fallback", () => {
  assert.ok(id("Bihar Public Service Commission (BTSC)").startsWith("custom-"));
  assert.ok(id("Uttar Pradesh Public Service Commission (UPSSSC)").startsWith("custom-"));
});

test("OB19 a bracketed abbreviation never lends its badge to an unknown main name (owner review, 6 Dec)", () => {
  for (const n of ["Bihar Forest Board (BPSC)", "Uttar Pradesh Jal Nigam (UPPSC)", "Madhya Pradesh Vidhan Sabha (MPPSC)",
    "Some Railway Cell (RRB)", "Unknown Board (SSC)", "Bihar Technical Service Commission (BPSC)"])
    assert.ok(id(n).startsWith("custom-"), `${n} -> ${id(n)}`);
  // A bracket still confirms a main name that is the same body, and unknown bracket text is ignored.
  assert.equal(id("Bihar Public Service Commission (BPSC)"), "bpsc");
  assert.equal(id("State Bank of India (SBI Careers)"), "sbi");
  assert.equal(id("U.P. Police Recruitment and Promotion Board (UPPRPB)"), "upprpb");
  assert.equal(id("S.S.C."), "ssc");
  // A name that is only a bracketed abbreviation is that abbreviation: it has no other main name to borrow for.
  assert.equal(id("(BPSC)"), "bpsc");
});

test("OB13 unknown, empty, blank, null and undefined names: neutral fallback, no PSC badge, no crash", () => {
  const unknown = getOrgIdentity("Agricultural Scientists Recruitment Board");
  assert.equal(unknown.id, "custom-as");
  assert.equal(unknown.shortName, "AS");
  assert.equal(unknown.name, "Agricultural Scientists Recruitment Board");
  assert.equal(unknown.bgLight, "bg-slate-100 border-slate-200");
  for (const n of ["", "   ", null, undefined]) {
    const o = getOrgIdentity(n);
    assert.ok(o.id.startsWith("custom-"), String(n));
    assert.equal(o.shortName, "", String(n));
    assert.ok(!PSC_IDS.includes(o.id));
  }
});

test("OB14 other registered bodies still resolve: the names the site uses today", () => {
  const cases: Array<[string, string]> = [
    ["Staff Selection Commission", "ssc"], ["Staff Selection Commission (SSC)", "ssc"],
    ["Union Public Service Commission", "upsc"], ["Union Public Service Commission (UPSC)", "upsc"],
    ["Institute of Banking Personnel Selection", "ibps"], ["Institute of Banking Personnel Selection (IBPS)", "ibps"],
    ["State Bank of India", "sbi"], ["State Bank of India (SBI Careers)", "sbi"],
    ["Railway Recruitment Boards", "rrb"], ["Indian Space Research Organisation", "isro"], ["ISRO", "isro"],
    ["Rajasthan Public Service Commission", "rpsc"], ["Maharashtra Public Service Commission", "mpsc"],
    ["Indian Air Force", "iaf"], ["Indian Navy", "navy"], ["Defence Research & Dev. Org.", "drdo"], ["DRDO", "drdo"],
    ["Tata Consultancy Services", "tcs"], ["Google India", "google"],
  ];
  for (const [n, want] of cases) assert.equal(id(n), want, n);
});

test("OB15 every registry entry resolves from its own name, and normalising is consistent", () => {
  for (const [k, o] of Object.entries(ORG_REGISTRY)) assert.equal(id(o.name), k, o.name);
  assert.equal(normalizeOrgName("  Defence Research & Dev. Org. "), "defence research and dev org");
  assert.equal(normalizeOrgName("MP-ESB"), "mp esb");
  // Dotted abbreviations read as the abbreviation; words of two or more letters are never joined.
  assert.equal(normalizeOrgName("U.P. P.S.C."), "uppsc");
  assert.equal(normalizeOrgName("S.S.C."), "ssc");
  assert.equal(normalizeOrgName("UP PSC"), "up psc");
  assert.equal(normalizeOrgName("U.P. Police Recruitment and Promotion Board"), "up police recruitment and promotion board");
  assert.equal(normalizeOrgName("High Court of Punjab and Haryana (S.S.S.C.)"), "high court of punjab and haryana sssc");
});

// ── Rendered badges ─────────────────────────────────────────────────

const badge = (html: string) => {
  // OrganizationLogo: <div class="… shrink-0 flex …" title="NAME"><span …>SHORT</span></div>
  const m = html.match(/<div class="[^"]*shrink-0 flex items-center justify-center[^"]*" title="([^"]*)"><span[^>]*>([^<]*)<\/span><\/div>/);
  return m ? { title: m[1].replace(/&amp;/g, "&"), text: m[2] } : null;
};

test("OB16 OrganizationLogo draws the right short name and tooltip for all seven bodies", () => {
  const cases: Array<[string, string, string]> = [
    ["Uttar Pradesh Public Service Commission", "UPPSC", "Uttar Pradesh Public Service Commission"],
    ["Uttar Pradesh Subordinate Services Selection Commission", "UPSSSC", "Uttar Pradesh Subordinate Services Selection Commission"],
    ["Uttar Pradesh Police Recruitment and Promotion Board", "UPPRPB", "Uttar Pradesh Police Recruitment and Promotion Board"],
    ["Bihar Public Service Commission (BPSC)", "BPSC", "Bihar Public Service Commission"],
    ["Bihar Technical Service Commission (BTSC)", "BTSC", "Bihar Technical Service Commission"],
    ["Madhya Pradesh Public Service Commission", "MPPSC", "Madhya Pradesh Public Service Commission"],
    ["Madhya Pradesh Employees Selection Board", "MPESB", "Madhya Pradesh Employees Selection Board"],
  ];
  for (const [n, text, title] of cases) {
    const b = badge(renderToStaticMarkup(<OrganizationLogo organizationName={n} />));
    assert.deepEqual(b, { text, title }, n);
  }
  // No name: the neutral building icon (an svg), no text, no image.
  const empty = renderToStaticMarkup(<OrganizationLogo organizationName="" />);
  assert.match(empty, /<svg/);
  assert.ok(!/<img/.test(empty));
});

test("OB18 six-letter short names get a smaller font in the two small boxes only, so they are not cut off", () => {
  const span = (n: string, size: "sm" | "md" | "lg" | "xl") =>
    (renderToStaticMarkup(<OrganizationLogo organizationName={n} size={size} />).match(/<span class="([^"]*)"/) ?? [])[1] ?? "";
  for (const n of ["UPSSSC", "UPPRPB"]) {
    assert.match(span(n, "md"), /(^|\s)text-\[9px\](\s|$)/, `${n} md`);
    assert.match(span(n, "sm"), /(^|\s)text-\[8px\](\s|$)/, `${n} sm`);
    for (const s of ["lg", "xl"] as const) assert.ok(!/text-\[\d+px\]/.test(span(n, s)), `${n} ${s} unchanged`);
  }
  for (const n of ["UPPSC", "BTSC", "MPESB", "BPSC"]) for (const s of ["sm", "md", "lg", "xl"] as const)
    assert.ok(!/text-\[\d+px\]/.test(span(n, s)), `${n} ${s}: five letters or fewer keep the box's own size`);
});

const pf = <T,>(value: T): ProvenanceField<T> => ({ value, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true });
const jobFor = (organizationName: string): GovernmentRecruitment => snapshotToGovernmentRecruitment(projectForPreview({
  id: "00000000-0000-4000-8000-0000000000b1", slug: "test-org-badge-2097", draftState: "DRAFT", recordRevision: "r",
  identity: { organizationId: "test-org", organizationName, recruitmentYear: 2097, title: pf("TEST Badge Recruitment 2097") },
  dates: { applicationOpenDate: pf<string | null>("2097-01-01"), applicationCloseDate: pf<string | null>("2097-01-31") },
  vacancies: { total: pf<number | null>(10) } as RecruitmentRecord["vacancies"], financial: {},
  links: [{ type: "OFFICIAL_NOTIFICATION", label: "Notice", url: "https://badge-test.example.gov.in/n.pdf", official: true }], documents: [],
  lifecycle: { status: "DRAFT", conflicts: [], events: [] },
  provenance: { status: "NOT_VERIFIED", lastVerifiedAt: "2097-01-01", primarySourceType: "NOT_VERIFIED" } as RecruitmentRecord["provenance"],
  updates: [], createdAt: "2097-01-01T00:00:00Z", updatedAt: "2097-01-01T00:00:00Z",
} as RecruitmentRecord)) as GovernmentRecruitment;
const NOW = new Date("2097-01-10T06:00:00Z");

test("OB17 job cards, the job page header (also the CMS draft preview) and admit-card/result links draw the right badge", () => {
  const cases: Array<[string, string]> = [
    ["Uttar Pradesh Subordinate Services Selection Commission", "UPSSSC"], ["Uttar Pradesh Police Recruitment and Promotion Board", "UPPRPB"],
    ["Bihar Technical Service Commission", "BTSC"], ["Madhya Pradesh Employees Selection Board", "MPESB"],
    ["Uttar Pradesh Public Service Commission", "UPPSC"], ["Bihar Public Service Commission", "BPSC"],
    ["Madhya Pradesh Public Service Commission", "MPPSC"], ["Railway Recruitment Cell, North Western Railway", "RR"],
  ];
  for (const [n, want] of cases) {
    const job = jobFor(n);
    assert.equal(job.organizationName, n, "the page carries the stored name unchanged");
    const drawn = {
      card: renderToStaticMarkup(<TodayProvider renderedOn="2097-01-10"><JobCard job={job} now={NOW} /></TodayProvider>),
      market: renderToStaticMarkup(<TodayProvider renderedOn="2097-01-10"><MarketplaceJobCard job={job} /></TodayProvider>),
      header: renderToStaticMarkup(<JobDetailHeader job={job} now={NOW} />),
      lifecycle: renderToStaticMarkup(<LifecycleLinkCard item={{ id: "l1", kind: "result", label: "Result", url: "https://badge-test.example.gov.in/r",
        jobTitle: "TEST Badge Recruitment 2097", jobSlug: "test-org-badge-2097", organization: n, updatedAtIso: "2097-01-05T00:00:00Z" }} />),
    };
    for (const [where, html] of Object.entries(drawn)) {
      const b = badge(html);
      assert.ok(b, `${where}: badge present for ${n}`);
      assert.equal(b!.text, want, `${where}: ${n}`);
      assert.ok(!PSC_IDS.some((p) => want !== ORG_REGISTRY[p]?.shortName && b!.text === ORG_REGISTRY[p]?.shortName), `${where}: no borrowed PSC badge`);
      assert.ok(!/<img/.test(html.match(/shrink-0 flex items-center justify-center[\s\S]{0,400}/)?.[0] ?? ""), `${where}: no image in the badge`);
    }
    assert.ok(drawn.header.includes("TEST Badge Recruitment 2097"), "title unchanged on the page");
  }
});

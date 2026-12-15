// SEO-2 (Dec 2026): "Similar Opportunities" links only genuinely similar jobs, no filtered job list linked from the
// header or footer, and a canonical address on the eight directory pages. Synthetic jobs only; no database, no network.
//   npx tsx --tsconfig tsconfig.json tests/cms/seo2-links.test.ts

import { readFileSync } from "node:fs";
import type { Opportunity } from "@/types";
import { rankRelatedJobs, relatedJobsPlan, similarity } from "@/lib/jobs-pages";
import { MAIN_NAV_ITEMS } from "@/lib/constants";

let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : " — " + JSON.stringify(detail).slice(0, 300)}`);
  if (!ok) failed++;
};

const NOW = new Date("2097-06-15T06:00:00Z");
type Spec = { org?: string; cat?: string; state?: string; gov?: string; qual?: string; open?: boolean; title?: string; posts?: string[] };
const job = (slug: string, o: Spec) => ({
  id: slug, slug, type: "government", title: o.title ?? `TEST ${slug}`, organizationId: o.org ?? slug, organizationName: "TEST",
  category: o.cat ?? "psu", state: o.state ?? "All India", govType: o.gov ?? "PSU", qualification: o.qual ?? "Graduate", addedAt: "2097-01-01T00:00:00Z",
  application: { openDate: "2097-01-01", closeDate: o.open === false ? "2097-02-01" : "2097-12-01" },
  vacancyBreakdown: o.posts?.map((post) => ({ post, count: 1 })), provenance: { status: "VERIFIED", lastVerifiedAt: "2097-01-01" }, examStages: [],
}) as unknown as Opportunity;
const similar = (a: Spec, b: Spec) => {
  const x = job("a", a), y = job("b", b);
  if (similarity(x, y) !== similarity(y, x)) throw new Error("similarity must not depend on the order");
  return similarity(x, y) > 0;
};
const isOpen = (o: Opportunity) => (o as unknown as { application: { closeDate: string } }).application.closeDate > "2097-06-15";
const slugs = (row: Opportunity[] | undefined) => (row ?? []).map((o) => o.slug).join();

console.log("SEO-2 similar jobs");
const asrb = { cat: "research", gov: "Central Govt", title: "ICAR Technical Assistant" };
check("1 sharing only the kind of body is not similar (the ASRB case)", ["EXIM Bank Manager", "AFCAT 2097", "UPSC CDS Exam"].every((title, i) => !similar(asrb, { title, gov: "Central Govt", cat: i ? "defence" : "banking" })));
check("2 sharing only the state, or only the broad government category, is not similar",
  !similar({ state: "Goa", cat: "judiciary", gov: "State Govt" }, { state: "Goa", cat: "defence", gov: "State Govt" })
  && !similar({ cat: "government", gov: "State Govt" }, { cat: "government", gov: "State Govt" }));
check("3 the same kind of work is similar across categories", similar(asrb, { cat: "state-psc", gov: "State Govt", title: "Agriculture Department" })
  && similar({ cat: "government", title: "Medical Officer", qual: "Diploma" }, { cat: "government", title: "Dental Surgeon", qual: "Post Graduate" }));
check("4 different kinds of work in one category are not similar", !similar({ cat: "defence", title: "AFCAT" }, { cat: "defence", title: "Police SI" })
  && !similar({ title: "Trainee Engineer" }, { title: "Professionals in Finance" }) && !similar({ title: "Trainee Engineer" }, { title: "Various Posts" }));
check("5 qualifications two or more levels apart are not similar, unless it is one board's own exams",
  !similar({ qual: "10th Pass" }, { qual: "Graduate" }) && !similar({ qual: "" }, { qual: "Graduate" }) && similar({ qual: "", org: "sbi" }, { org: "sbi" })
  && similar({ qual: "12th Pass", cat: "railway", org: "rrb" }, { qual: "Graduate", cat: "railway", org: "rrb" }));
check("6 apprenticeships go with apprenticeships, bank ones with bank ones", !similar({ title: "Graduate Apprentice" }, { title: "Officer" })
  && similar({ title: "Trade Apprentice", qual: "ITI" }, { title: "ITI Apprentice", qual: "Diploma" }) && !similar({ title: "Apprentice", cat: "banking" }, { title: "Apprentice" }));
check("7 posts name the kind of work when the title does not", similar({ title: "Supervisor Trainee", posts: ["Trainee (Mechanical)", "Trainee (HR)"] }, { title: "Trainee Engineer" }));

console.log("SEO-2 links on the job pages");
const jobs = [
  ...Array.from({ length: 12 }, (_, i) => job(`psu-${i}`, {})),
  job("rail-a", { cat: "railway", open: false }), job("rail-b", { cat: "railway", open: false }),
  job("court", { cat: "judiciary", title: "TEST Civil Judge" }),
  job("sbi-a", { org: "sbi", cat: "banking" }), job("sbi-b", { org: "sbi", cat: "banking" }), job("rbi", { cat: "banking" }), job("ibps", { cat: "banking", open: false }),
];
const plan = relatedJobsPlan(jobs, 4, NOW);
const inbound = new Map<string, number>();
for (const row of plan.values()) for (const o of row) inbound.set(o.slug, (inbound.get(o.slug) ?? 0) + 1);
check("8 every link is to a similar job, none to itself or twice, at most four", [...plan].every(([s, row]) => row.length <= 4 && new Set(row).size === row.length
  && row.every((o) => o.slug !== s && similarity(jobs.find((j) => j.slug === s)!, o) > 0)));
check("9 fewer than four similar jobs: only those are shown", slugs(plan.get("sbi-a")) === "sbi-b,rbi", slugs(plan.get("sbi-a")));
check("10 no similar job: none is shown", plan.get("court")!.length === 0 && !inbound.has("court"));
check("11 closed jobs are shown only when no similar job is open", slugs(plan.get("rail-a")) === "rail-b" && !inbound.has("ibps") && plan.get("ibps")!.every(isOpen));
check("12 every open job with a similar one is linked", jobs.filter((o) => isOpen(o) && o.slug !== "court").every((o) => inbound.has(o.slug)));
const psu = Array.from({ length: 12 }, (_, i) => inbound.get(`psu-${i}`) ?? 0);
check("13 equal jobs get nearly the same number of links", Math.max(...psu) - Math.min(...psu) <= 2, psu);
check("14 the order the jobs are read in does not matter", [...relatedJobsPlan([...jobs].reverse(), 4, NOW)].every(([s, row]) => slugs(row) === slugs(plan.get(s))));
check("15 one page's links are its row of the plan", jobs.every((o) => slugs(rankRelatedJobs(o, jobs, 4, NOW)) === slugs(plan.get(o.slug))));
const retitled = jobs.map((o) => (o.slug === "rbi" ? { ...o, title: "TEST Apprentice" } : o));
check("16 a changed title counts at once", slugs(rankRelatedJobs(jobs.find((o) => o.slug === "sbi-a")!, retitled, 4, NOW)) === "sbi-b");
check("17 one job or none is fine", relatedJobsPlan([jobs[0]], 4, NOW).get("psu-0")!.length === 0 && relatedJobsPlan([], 4, NOW).size === 0);

console.log("SEO-2 header, footer and canonicals");
const navLinks = MAIN_NAV_ITEMS.flatMap((i) => [i.href, ...(i.items ?? []).map((s) => s.href)]);
const footer = readFileSync("src/components/layout/Footer.tsx", "utf8");
const exams = readFileSync("src/app/(main)/exams/page.tsx", "utf8");
check("18 the header links no filtered job list", !navLinks.some((h) => h.startsWith("/jobs?")), navLinks);
check("19 the footer links no filtered job list, and links /jobs", !footer.includes("/jobs?") && footer.includes('href="/jobs"'));
const anchors = [...new Set([...navLinks, ...[...footer.matchAll(/href="([^"]+)"/g)].map((m) => m[1])].filter((h) => h.startsWith("/exams#")).map((h) => h.slice(7)))];
check("20 each category link lands on its card in the exams directory", anchors.length === 3 && exams.includes("id={cat.id}") && anchors.every((a) => exams.includes(`id: "${a}"`)), anchors);
for (const p of ["exams", "eligibility", "results", "admit-cards", "answer-keys", "companies", "privacy", "terms"])
  check(`21 /${p} names its own address`, readFileSync(`src/app/(main)/${p}/page.tsx`, "utf8").includes(`alternates: { canonical: "/${p}" }`));

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);

// SEO-2 (Dec 2026): related-job links shared out so every open job is linked, no filtered job list linked from the
// header or footer, and a canonical address on the eight directory pages. Synthetic jobs only; no database, no network.
//   npx tsx --tsconfig tsconfig.json tests/cms/seo2-links.test.ts

import { readFileSync } from "node:fs";
import type { Opportunity } from "@/types";
import { MIN_RELATED_LINKS, rankRelatedJobs, relatedJobsPlan } from "@/lib/jobs-pages";
import { MAIN_NAV_ITEMS } from "@/lib/constants";

let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : " — " + JSON.stringify(detail).slice(0, 300)}`);
  if (!ok) failed++;
};

const NOW = new Date("2097-06-15T06:00:00Z");
const job = (slug: string, o: { org?: string; cat?: string; state?: string; gov?: string; open?: boolean }) => ({
  id: slug, slug, type: "government", title: `TEST ${slug}`, organizationId: o.org ?? slug, organizationName: "TEST",
  category: o.cat ?? "psu", state: o.state ?? "All India", govType: o.gov ?? "PSU", addedAt: "2097-01-01T00:00:00Z",
  application: { openDate: "2097-01-01", closeDate: o.open === false ? "2097-02-01" : "2097-12-01" },
  provenance: { status: "VERIFIED", lastVerifiedAt: "2097-01-01" }, examStages: [],
}) as unknown as Opportunity;

const jobs = [
  ...Array.from({ length: 12 }, (_, i) => job(`psu-${i}`, {})),
  ...Array.from({ length: 10 }, (_, i) => job(`bank-${i}`, { cat: "banking", gov: "Central Govt", open: i < 3 })),
  job("sbi-a", { org: "sbi", cat: "banking" }), job("sbi-b", { org: "sbi", cat: "banking" }), job("sbi-c", { org: "sbi", cat: "banking", open: false }),
  job("alone-central", { cat: "research", gov: "Central Govt" }), job("alone-state", { cat: "judiciary", gov: "State Govt", state: "Bihar" }),
  ...Array.from({ length: 4 }, (_, i) => job(`state-${i}`, { cat: "state-psc", gov: "State Govt", state: i < 2 ? "Bihar" : "Goa" })),
];
const isOpen = (o: Opportunity) => (o as unknown as { application: { closeDate: string } }).application.closeDate > "2097-06-15";

console.log("SEO-2 related links");
const plan = relatedJobsPlan(jobs, 4, NOW);
const inbound = new Map<string, number>();
for (const row of plan.values()) for (const o of row) inbound.set(o.slug, (inbound.get(o.slug) ?? 0) + 1);
const short = jobs.filter((o) => isOpen(o) && (inbound.get(o.slug) ?? 0) < MIN_RELATED_LINKS).map((o) => [o.slug, inbound.get(o.slug) ?? 0]);
check("1 every open job is linked from at least three job pages, the ones alone in their category too", short.length === 0, short);
check("2 no page links itself, links a job twice or shows more than its limit", [...plan].every(([s, row]) => row.length <= 4 && new Set(row).size === row.length && !row.some((o) => o.slug === s)));
check("3 jobs of the same organisation come first", plan.get("sbi-a")!.slice(0, 2).map((o) => o.slug).join() === "sbi-b,sbi-c", plan.get("sbi-a")!.map((o) => o.slug));
const psu = Array.from({ length: 12 }, (_, i) => inbound.get(`psu-${i}`) ?? 0);
check("4 equal jobs get nearly the same number of links", Math.max(...psu) - Math.min(...psu) <= 2, psu);
check("5 the order the jobs are read in does not matter", [...relatedJobsPlan([...jobs].reverse(), 4, NOW)].every(([s, row]) => row.map((o) => o.slug).join() === plan.get(s)!.map((o) => o.slug).join()));
check("6 one page's links are its row of the plan", jobs.every((o) => rankRelatedJobs(o, jobs, 4, NOW).map((r) => r.slug).join() === plan.get(o.slug)!.map((r) => r.slug).join()));
const renamed = jobs.map((o) => (o.slug === "sbi-b" ? { ...o, title: "TEST new title" } : o));
check("7 a changed title shows at once", rankRelatedJobs(jobs.find((o) => o.slug === "sbi-a")!, renamed, 4, NOW)[0].title === "TEST new title");
check("8 a closed job gives its places to open ones", !rankRelatedJobs(jobs[0], jobs.map((o) => (o.slug === "psu-1" ? job("psu-1", { open: false }) : o)), 4, NOW).some((o) => o.slug === "psu-1"));
check("9 one job or none is fine", relatedJobsPlan([jobs[0]], 4, NOW).get("psu-0")!.length === 0 && relatedJobsPlan([], 4, NOW).size === 0);

const oneOrg = Array.from({ length: 69 }, (_, i) => job(`one-${String(i).padStart(2, "0")}`, { org: "one", open: i % 8 !== 0 }));
const perJob = new Map<string, number>();
for (const row of relatedJobsPlan(oneOrg, 4, NOW).values()) for (const o of row) perJob.set(o.slug, (perJob.get(o.slug) ?? 0) + 1);
const openCounts = oneOrg.filter(isOpen).map((o) => perJob.get(o.slug) ?? 0);
check("10 one organisation with many jobs: every open one is still linked, none hogs the links", Math.min(...openCounts) >= MIN_RELATED_LINKS && Math.max(...openCounts) <= 8, [Math.min(...openCounts), Math.max(...openCounts)]);

console.log("SEO-2 header, footer and canonicals");
const navLinks = MAIN_NAV_ITEMS.flatMap((i) => [i.href, ...(i.items ?? []).map((s) => s.href)]);
const footer = readFileSync("src/components/layout/Footer.tsx", "utf8");
const exams = readFileSync("src/app/(main)/exams/page.tsx", "utf8");
check("11 the header links no filtered job list", !navLinks.some((h) => h.startsWith("/jobs?")), navLinks);
check("12 the footer links no filtered job list, and links /jobs", !footer.includes("/jobs?") && footer.includes('href="/jobs"'));
const anchors = [...new Set([...navLinks, ...[...footer.matchAll(/href="([^"]+)"/g)].map((m) => m[1])].filter((h) => h.startsWith("/exams#")).map((h) => h.slice(7)))];
check("13 each category link lands on its card in the exams directory", anchors.length === 3 && exams.includes("id={cat.id}") && anchors.every((a) => exams.includes(`id: "${a}"`)), anchors);
for (const p of ["exams", "eligibility", "results", "admit-cards", "answer-keys", "companies", "privacy", "terms"])
  check(`14 /${p} names its own address`, readFileSync(`src/app/(main)/${p}/page.tsx`, "utf8").includes(`alternates: { canonical: "/${p}" }`));

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);

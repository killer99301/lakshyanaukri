// ═══════════════════════════════════════════════════════════
// The job as the lists need it (Vercel use, 30 Dec 2026)
// ═══════════════════════════════════════════════════════════
//
// /jobs, every /jobs/page/n and the home page send ALL jobs to the browser, because search and filters run there.
// They used to send each job whole: vacancy tables, age rules, fees, syllabus and steps that no list shows. This
// keeps only what the cards, search, filters and sorting read. The full job stays on its own page.
//
//   - Every field kept is read by a list; tests/cms/list-job.test.mjs records the reads on real calls and fails when a
//     list starts to read a field that is not here.
//   - Search reads the qualifications ("diploma", "b ed"), so they stay, each distinct line once.
//   - Kept as the Opportunity type: the lists' code does not change. Required fields that no list reads are empty.

import type { ExamStage, GovernmentRecruitment, Opportunity } from "@/types";
import { getLatestUpdate } from "@/lib/lifecycle";

const listStage = (s: ExamStage): ExamStage => ({
  name: s.name, order: s.order, status: s.status,
  ...(s.dateIso ? { dateIso: s.dateIso } : {}), ...(s.dateEndIso ? { dateEndIso: s.dateEndIso } : {}),
  ...(s.dateDisplay ? { dateDisplay: s.dateDisplay } : {}), ...(s.certainty ? { certainty: s.certainty } : {}),
  ...(s.kind ? { kind: s.kind } : {}),
} as ExamStage);

const distinct = (lines: readonly string[] | undefined): string[] => [...new Set((lines ?? []).map((l) => l.trim()).filter(Boolean))];

export function toListJob(job: Opportunity): Opportunity {
  // Private jobs and internships are small and few: sent as they are.
  if (job.type !== "government") return job;
  const g = job, latest = getLatestUpdate(job);
  const list: Partial<GovernmentRecruitment> = {
    id: g.id, slug: g.slug, type: g.type, title: g.title, organizationId: g.organizationId, organizationName: g.organizationName,
    shortDescription: g.shortDescription, category: g.category, state: g.state, qualification: g.qualification, addedAt: g.addedAt,
    govType: g.govType, notificationNumber: g.notificationNumber, totalVacancies: g.totalVacancies, vacanciesDisplay: g.vacanciesDisplay,
    application: g.application, examStages: g.examStages.map(listStage), eligibility: distinct(g.eligibility),
    selectionProcess: [], howToApply: [], links: {} as GovernmentRecruitment["links"],
    // When the page last changed ("Updated …" on the home cards); not the sources.
    provenance: { status: g.provenance?.status, ...(g.provenance?.pageUpdatedAt ? { pageUpdatedAt: g.provenance.pageUpdatedAt } : {}) } as GovernmentRecruitment["provenance"],
    ...(g.postDate ? { postDate: g.postDate } : {}),
    // The card's red line: the newest current notice's title and date. Its text, link and the rest stay on the job page.
    ...(latest ? { updates: [{ id: latest.id, type: latest.type, date: latest.date, title: latest.title, description: "", ...(latest.relevantUntil ? { relevantUntil: latest.relevantUntil } : {}), ...(latest.event ? { event: latest.event } : {}) }] } : {}),
  };
  return list as Opportunity;
}

export const toListJobs = (jobs: readonly Opportunity[]): Opportunity[] => jobs.map(toListJob);

import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getAllVerifiedOpportunitiesWithCMS } from "@/lib/repository";
import { jobsPageCount, parseJobsPageParam } from "@/lib/jobs-pages";
import { toListJobs } from "@/lib/list-job";
import JobsPageClient from "../../JobsPageClient";

// SEO-1 (Nov 2026): page n of the full job list (/jobs is page 1), drawn on the server with its ten jobs as plain
// links and the other pages as plain links, so search engines reach every published job from the job list.
//
// Built like the job pages: the pages that exist at deploy time in advance, and a later one (when more jobs are
// published) the first time it is asked for. Publishing, putting back or taking down a job refreshes every page
// (revalidatePath("/", "layout")), so a page past the new end becomes a 404 and a new last page appears, with
// no deployment. /jobs/page/1 is sent to /jobs (next.config.ts), so the first page has one address.

interface JobsListPageProps {
  params: Promise<{ page: string }>;
}

export async function generateStaticParams() {
  const total = jobsPageCount((await getAllVerifiedOpportunitiesWithCMS()).length);
  return Array.from({ length: Math.max(0, total - 1) }, (_, i) => ({ page: String(i + 2) }));
}

export async function generateMetadata({ params }: JobsListPageProps): Promise<Metadata> {
  const n = parseJobsPageParam((await params).page);
  if (n === null || n < 2) return { title: "Page Not Found" };
  return {
    title: `Government Jobs & Exams 2026 – Page ${n}`,
    description: `Government recruitment information, page ${n}: dates, eligibility, vacancies and application links.`,
    // Each page of the list is its own page for search engines (not page 1 under another name).
    alternates: { canonical: `/jobs/page/${n}` },
  };
}

export default async function JobsListPage({ params }: JobsListPageProps) {
  const n = parseJobsPageParam((await params).page);
  if (n === null) notFound();
  if (n === 1) permanentRedirect("/jobs");
  const opportunities = await getAllVerifiedOpportunitiesWithCMS();
  if (n > jobsPageCount(opportunities.length)) notFound();
  return <JobsPageClient opportunities={toListJobs(opportunities)} basePage={n} />;
}

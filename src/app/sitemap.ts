import { PDF_TOOLS } from "@/lib/tools/pdf/tools";
import { MetadataRoute } from "next";
import { getAllVerifiedOpportunitiesWithCMS } from "@/lib/repository";
import { siteConfig } from "@/config/site";

// Built on every request, from the same public query as the job list. As a
// cached file it was refreshed on publish locally, but on Vercel it stayed as
// the deploy built it: a job published at 06:28 on 21 Oct 2026 was still
// missing two hours later, and a job taken off the site would have stayed
// listed. One query, fetched mostly by search engines.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = siteConfig.url;
  const opportunities = await getAllVerifiedOpportunitiesWithCMS();

  // A date is given only when it is known. Google reads lastmod only while it proves true, and "now" on every
  // request never was (audit, 29 Dec 2026).
  const changedAt = (job: (typeof opportunities)[number]) => job.provenance.pageUpdatedAt || job.provenance.lastVerifiedAt;

  // Dynamic job pages
  const jobUrls: MetadataRoute.Sitemap = opportunities.map((job) => {
    const changed = changedAt(job);
    return {
      url: `${baseUrl}/jobs/${job.slug}`,
      ...(changed ? { lastModified: new Date(changed) } : {}),
      changeFrequency: "daily",
      priority: 0.8,
    };
  });

  // The home page, the job list and Latest updates change whenever a job is published.
  const times = opportunities.map((job) => Date.parse(changedAt(job) ?? "")).filter((t) => !Number.isNaN(t));
  const latestJob = times.length > 0 ? { lastModified: new Date(Math.max(...times)) } : {};

  // Static directory and tool pages: no date, because none is recorded for them.
  const staticUrls: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      ...latestJob,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/jobs`,
      ...latestJob,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/exams`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/eligibility`,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/tools`,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${baseUrl}/tools/photo-signature`,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    ...PDF_TOOLS.map((t) => ({
      url: `${baseUrl}${t.href}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    {
      // R3: the Latest updates archive (page 1; filtered views are not listed).
      url: `${baseUrl}/updates`,
      ...latestJob,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/results`,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/admit-cards`,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/answer-keys`,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/companies`,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: new Date("2026-08-21"), // as printed on the page
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: new Date("2026-11-16"), // as printed on the page
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];

  return [...staticUrls, ...jobUrls];
}

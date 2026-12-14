import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  // pdf-parse and pdfjs-dist use workers/relative paths that fail when bundled
  // by Turbopack; @node-rs/argon2 uses native Node.js bindings. All must run as
  // externals so Node.js resolves them from node_modules at Lambda runtime.
  serverExternalPackages: ["pdf-parse", "pdfjs-dist", "@node-rs/argon2"],
  // Vercel's file tracer follows static imports only; pdfjs-dist references its
  // worker at runtime via import.meta.url so the tracer never includes it.
  // Explicitly include the worker file so the Lambda can find it on disk.
  // /api/admin/intake (manual upload) and CMS AI Assist (official PDF URLs)
  // parse PDFs. The intelligence route discovers PDF URLs but never parses them.
  outputFileTracingIncludes: {
    "/api/admin/intake": [
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs",
    ],
    // Keys are globs: "[id]" would be read as a character class, so use "*".
    "/api/admin/cms/records/*/ai-assist": [
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs",
    ],
  },
  // The sitemap is for crawlers to read, not a page for search results;
  // Google had indexed it as one. Crawlers still read it as a sitemap.
  async headers() {
    return [{ source: "/sitemap.xml", headers: [{ key: "X-Robots-Tag", value: "noindex" }] }];
  },
  // SEO-1: the job list's first page has one address, /jobs (its later pages are /jobs/page/2 …).
  async redirects() {
    return [
      { source: "/jobs/page", destination: "/jobs", permanent: true },
      { source: "/jobs/page/1", destination: "/jobs", permanent: true },
      // Duplicate of the UPSSSC Inter Level 2026 job (record 707ed829, its organisation recorded as UPPSC). Its
      // address was shared on Telegram on 22 Oct 2026, so it must keep working: it goes to the corrected job
      // (record 280ffe46). Keep this entry after the duplicate is taken off the site. Query strings pass through.
      {
        source: "/jobs/uppsc-upsssc-inter-level-recruitment-2026",
        destination: "/jobs/upsssc-inter-level-combined-lower-subordinate-services-2026",
        permanent: true,
      },
      // Three job pages that named UPSC as the recruiter. Their addresses were shared on Telegram on 22 Oct 2026, so they
      // go to the correct jobs: APPSC (record b4c11bb2, was b47baeb4), IREL (91c8f2dd, was aeaf4647) and EXIM Bank
      // (7133956a, duplicate 8e83e8ee). Keep these entries after the old pages are taken off the site.
      {
        source: "/jobs/upsc-appsc-group-1-notification-2026",
        destination: "/jobs/appsc-group-1-recruitment-2026",
        permanent: true,
      },
      {
        source: "/jobs/upsc-irel-tradesman-trainee-recruitment-2026",
        destination: "/jobs/irel-tradesman-trainee-recruitment-2026",
        permanent: true,
      },
      {
        source: "/jobs/upsc-exim-bank-business-development-officer-recruitment-2026",
        destination: "/jobs/exim-bank-business-development-officer-recruitment-2026",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;

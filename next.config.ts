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
    ];
  },
};

export default nextConfig;

// Application Tools: the PDF tools that are ready, for their pages, /tools and the sitemap.

export type PdfToolId = "jpg-to-pdf" | "merge-pdf" | "reduce-pdf";

export interface PdfToolInfo {
  id: PdfToolId;
  href: string;
  title: string;
  /** One line, for /tools. */
  summary: string;
  /** Under the page's heading. */
  intro: string;
  metaTitle: string;
  metaDescription: string;
}

export const PDF_TOOLS: PdfToolInfo[] = [
  {
    id: "jpg-to-pdf",
    href: "/tools/jpg-to-pdf",
    title: "JPG to PDF",
    summary: "Put photos of certificates and mark sheets into one PDF, under a KB limit if you need.",
    intro: "Turn photos or scans of your certificates into one PDF, a page each. Set the maximum size if your form has one.",
    metaTitle: "JPG to PDF for Job Application Forms",
    metaDescription: "Put JPG, PNG or WebP pictures of certificates and mark sheets into one PDF, within your form's KB limit. Works in your browser; nothing is uploaded.",
  },
  {
    id: "merge-pdf",
    href: "/tools/merge-pdf",
    title: "Merge PDF",
    summary: "Join several PDFs into one file, in the order your form asks for.",
    intro: "Join your PDFs into one file, in the order you choose. Set the maximum size if your form has one.",
    metaTitle: "Merge PDF Files for Job Application Forms",
    metaDescription: "Join certificates, mark sheets and other PDFs into one file in the order your form asks for. Works in your browser; nothing is uploaded.",
  },
  {
    id: "reduce-pdf",
    href: "/tools/reduce-pdf",
    title: "Reduce PDF Size",
    summary: "Bring a PDF under the KB limit your form gives, such as 500 KB.",
    intro: "Enter the maximum size your form accepts. You get the clearest PDF that fits under it.",
    metaTitle: "Reduce PDF Size to a KB Limit",
    metaDescription: "Bring a PDF under the KB limit your application form gives, such as 200 KB or 500 KB. Works in your browser; nothing is uploaded.",
  },
];

export const pdfTool = (id: PdfToolId): PdfToolInfo => PDF_TOOLS.find((t) => t.id === id)!;

/** A KB limit as typed: undefined when the box is empty, null when it cannot be used. */
export function readLimit(text: string): number | undefined | null {
  const t = text.trim();
  if (t === "") return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 10 && n <= 50 * 1024 ? n : null;
}

/** "312 KB", "1.4 MB". */
export function sizeText(bytes: number): string {
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb < 10 ? Math.round(kb * 10) / 10 : Math.round(kb)} KB` : `${Math.round((kb / 1024) * 10) / 10} MB`;
}

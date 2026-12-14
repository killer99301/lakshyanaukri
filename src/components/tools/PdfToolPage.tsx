import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PdfTool } from "@/components/tools/PdfTool";
import { PDF_TOOLS, pdfTool, type PdfToolId } from "@/lib/tools/pdf/tools";

export function pdfToolMetadata(id: PdfToolId): Metadata {
  const t = pdfTool(id);
  return { title: t.metaTitle, description: t.metaDescription, alternates: { canonical: t.href } };
}

/** The page of one PDF tool, with links to the others. */
export function PdfToolPage({ id }: { id: PdfToolId }) {
  const t = pdfTool(id);
  const others = [...PDF_TOOLS.filter((o) => o.id !== id), { href: "/tools/photo-signature", title: "Photo & Signature" }];
  return (
    <div className="bg-[#F8FAFC] min-h-screen pb-16 pt-6">
      <div className="container mx-auto max-w-5xl px-4 space-y-6">
        <Link href="/tools" className="inline-flex items-center gap-1 text-xs font-bold text-[#475569] hover:text-[#C2410C]">
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden /> Application Tools
        </Link>
        <header className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[#0F172A]">{t.title}</h1>
          <p className="text-sm text-[#475569] max-w-2xl">{t.intro}</p>
        </header>
        <PdfTool tool={id} />
        <nav aria-label="Other tools" className="flex flex-wrap gap-2 border-t border-[#E2E8F0] pt-5">
          {others.map((o) => (
            <Link key={o.href} href={o.href} className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#0F172A] hover:border-[#FED7AA] hover:bg-[#FFF7ED]">
              {o.title} <ChevronRight className="h-3.5 w-3.5 text-[#EA580C]" aria-hidden />
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

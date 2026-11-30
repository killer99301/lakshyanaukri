"use client";

import React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { pageNumbersShown } from "@/lib/jobs-pages";

interface JobsPaginationProps {
  currentPage: number;
  totalPages: number;
  /** A search or filter's pages: turned in the browser, as buttons (those pages have no address of their own). */
  onPageChange: (page: number) => void;
  /**
   * SEO-1: the full list's pages have addresses (/jobs, /jobs/page/2 …). Given this, every control is a plain
   * <a href> to that address, which search engines follow and a visitor can open in a new tab.
   */
  hrefFor?: (page: number) => string;
  /** Called as one of those links is followed (the list uses it to bring the new page's results into view). */
  onNavigate?: () => void;
  className?: string;
}

const NUMBER = "h-8 min-w-8 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center justify-center";
const ACTIVE = "bg-[#EA580C] text-white shadow-2xs";
const IDLE = "bg-white border border-slate-200 text-[#0F172A] hover:border-[#FED7AA] hover:bg-[#FFF7ED] hover:text-[#EA580C]";
const ARROW = "h-8 w-8 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-500 hover:text-[#0F172A] hover:border-slate-300 transition-colors";

export const JobsPagination: React.FC<JobsPaginationProps> = ({
  currentPage,
  totalPages,
  onPageChange,
  hrefFor,
  onNavigate,
  className,
}) => {
  // If all items fit on 1 page or 0 items, hide pagination bar
  if (totalPages <= 1) return null;

  // Pages 1 to 5, "…" and the last page, as before; Previous and Next reach the pages in between.
  const pages = pageNumbersShown(totalPages);

  // One control: a link to the page's address, or a button that turns the page in the browser. The current page
  // is not a link to itself, and an arrow with nowhere to go is a disabled button.
  const control = (page: number, label: string, className: string, content: React.ReactNode, isCurrent = false) => {
    const disabled = page < 1 || page > totalPages;
    if (hrefFor && !disabled && !isCurrent) {
      return (
        <Link key={label} href={hrefFor(page)} scroll={false} aria-label={label} onClick={onNavigate} className={className}>
          {content}
        </Link>
      );
    }
    return (
      <button
        key={label}
        type="button"
        aria-label={label}
        aria-current={isCurrent ? "page" : undefined}
        disabled={disabled}
        onClick={() => !isCurrent && onPageChange(page)}
        className={cn(className, "disabled:opacity-40 disabled:cursor-not-allowed")}
      >
        {content}
      </button>
    );
  };

  return (
    <nav aria-label="Job list pages" className={cn("flex items-center justify-center gap-1.5 pt-4", className)}>
      {control(currentPage - 1, "Previous page", cn(ARROW, "cursor-pointer"), <ChevronLeft className="h-4 w-4" aria-hidden="true" />)}

      {pages.map((p, i) =>
        p === "gap" ? (
          <span key={`gap-${i}`} aria-hidden="true" className="text-xs text-slate-400 font-bold px-1">...</span>
        ) : (
          control(p, `Page ${p}`, cn(NUMBER, p === currentPage ? ACTIVE : IDLE), p, p === currentPage)
        ),
      )}

      {control(currentPage + 1, "Next page", cn(ARROW, "cursor-pointer"), <ChevronRight className="h-4 w-4" aria-hidden="true" />)}
    </nav>
  );
};

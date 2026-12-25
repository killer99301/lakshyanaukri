"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface JobSectionTabsProps {
  activeSection?: string;
  /** Show the tab only when the job page has that section. */
  hasExamPattern?: boolean;
  hasSyllabus?: boolean;
  /** The tab says "Notification PDF" only when that is what the link opens. */
  notificationIsPdf?: boolean;
}

/** A section is being read once its top is this close to the top of the window: just below the header and these tabs. */
const READING_LINE = 140;
const SECTION_IDS = [
  "overview", "important-dates", "vacancies", "eligibility", "application-fee",
  "selection-process", "exam-pattern", "syllabus", "how-to-apply", "official-notification",
];

/** The section on screen: the lowest one whose top has passed the reading line. None yet (the page's top): undefined. */
export function sectionOnScreen(sections: { id: string; top: number }[], line = READING_LINE): string | undefined {
  return sections.filter((s) => s.top <= line).sort((a, b) => b.top - a.top)[0]?.id;
}

export const JobSectionTabs: React.FC<JobSectionTabsProps> = ({
  activeSection: initialActive = "overview",
  hasExamPattern = false,
  hasSyllabus = false,
  notificationIsPdf = true,
}) => {
  const [activeSection, setActiveSection] = useState(initialActive);
  const strip = useRef<HTMLDivElement>(null);

  // The orange tab follows the page, however the visitor got there: scrolling, a tab, or a link to a section.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const sections = SECTION_IDS.flatMap((id) => {
        const el = document.getElementById(id);
        return el ? [{ id, top: el.getBoundingClientRect().top }] : [];
      });
      setActiveSection(sectionOnScreen(sections) ?? initialActive);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [initialActive]);

  // On a phone the tabs run off the side: keep the orange one in view. Moves the strip only, never the page.
  useEffect(() => {
    const box = strip.current;
    const tab = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box || !tab) return;
    const b = box.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    if (t.left < b.left || t.right > b.right) box.scrollLeft += t.left - b.left - (b.width - t.width) / 2;
  }, [activeSection]);

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "important-dates", label: "Important Dates" },
    { id: "vacancies", label: "Vacancies" },
    { id: "eligibility", label: "Eligibility & Age" },
    { id: "application-fee", label: "Application Fee" },
    { id: "selection-process", label: "Selection Process" },
    ...(hasExamPattern ? [{ id: "exam-pattern", label: "Exam Pattern" }] : []),
    ...(hasSyllabus ? [{ id: "syllabus", label: "Syllabus" }] : []),
    { id: "how-to-apply", label: "How to Apply" },
    { id: "official-notification", label: notificationIsPdf ? "Notification PDF" : "Notification" },
  ];

  const handleTabClick = (sectionId: string) => {
    setActiveSection(sectionId);
    const element = document.getElementById(sectionId);
    if (element) {
      const yOffset = -80; // Offset for sticky navbar
      const y = element.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: y, behavior: "smooth" });
    }
  };

  return (
    <div ref={strip} className="sticky top-16 z-20 bg-white/95 backdrop-blur-md border border-[#E2E8F0] rounded-2xl p-1.5 shadow-xs overflow-x-auto no-scrollbar">
      <div className="flex items-center gap-1 min-w-max">
        {tabs.map((tab) => {
          const isActive = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabClick(tab.id)}
              aria-current={isActive ? "true" : undefined}
              className={cn(
                "px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap",
                isActive
                  ? "bg-[#EA580C] text-white shadow-xs"
                  : "text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]"
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

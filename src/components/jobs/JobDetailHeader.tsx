"use client";

import React from "react";
import Link from "next/link";
import {
  Building2,
  MapPin,
  Calendar,
  ExternalLink,
  FileText,
  Share2,
  Bookmark,
  ChevronRight,
  Lock,
  Compass,
} from "lucide-react";
import { siteConfig } from "@/config/site";
import type { Opportunity } from "@/types";
import { OrganizationLogo } from "@/components/common/OrganizationLogo";
import {
  getOpportunityCloseDate,
  getDaysRemaining,
  deriveStatusBadge,
  getVacancyDisplay,
  pageUpdatedLabel,
  getCategoryBadgeClass,
  getCategoryLabel,
  getCurrentExamSummary,
} from "@/lib/lifecycle";
import { ImportantUpdateBlock } from "@/components/jobs/ImportantUpdateBlock";
import { pickImportantUpdate } from "@/lib/important-update";
import { ApplyLinkLaterNotice } from "@/components/jobs/ApplyLinkLaterNotice";
import { NO_NOTICE_ADVICE, publicLinkWords } from "@/lib/public-link-labels";
import { getDeadlineUrgency, formatDeadlineDate, NO_DEADLINE_TEXT } from "@/lib/urgency";
import { useIndiaNow } from "@/lib/india-today";

interface JobDetailHeaderProps {
  job: Opportunity;
  isBookmarked?: boolean;
  onToggleBookmark?: () => void;
  now?: Date;
}

export const JobDetailHeader: React.FC<JobDetailHeaderProps> = ({
  job,
  isBookmarked,
  onToggleBookmark,
  now: nowProp,
}) => {
  const today = useIndiaNow();
  const now = nowProp ?? today;
  const closeDate = getOpportunityCloseDate(job);
  const daysRemaining = getDaysRemaining(closeDate, now);
  const urgency = getDeadlineUrgency(daysRemaining, true);
  const derivedStatus = deriveStatusBadge(job, now);
  const isClosed = urgency.isClosed || derivedStatus.isClosed;
  const vacancyText = getVacancyDisplay(job);
  const updated = pageUpdatedLabel(job);
  const site = publicLinkWords(job.organizationId, job.links.website, "website");
  const notice = publicLinkWords(job.organizationId, "notification" in job.links ? job.links.notification : undefined, "notification");
  // D2: a registration page run by another body is "Apply Online" only on the recruitment it was checked for.
  const apply = publicLinkWords(job.organizationId, job.links.apply, "apply", { notificationNumber: job.type === "government" ? job.notificationNumber : undefined });
  // An aggregator is never the Apply button (P2); without an application link the website is named by its standing.
  const applyHref = job.links.apply && apply.asApply ? job.links.apply : job.type === "government" ? job.links.website : undefined;
  const portals = job.type === "government" && job.applyPortals && job.applyPortals.length > 1 ? job.applyPortals.length : 0;
  const important = pickImportantUpdate(job, now);

  const deadlineFormatted = formatDeadlineDate(closeDate) || NO_DEADLINE_TEXT;

  const govTypeDisplay =
    job.type === "government"
      ? job.govType
      : job.type === "private"
      ? "Private"
      : "Internship";

  const examScheduleSummary =
    job.type === "government"
      ? getCurrentExamSummary(job.examStages, now)
      : "As per listing";

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: job.title,
          text: `Check out ${job.title} on LakshyaNaukri`,
          url: window.location.href,
        });
      } catch (e) {
        console.error("Share error:", e);
      }
    } else {
      navigator.clipboard.writeText(window.location.href);
      alert("Job link copied to clipboard!");
    }
  };

  return (
    <div className="space-y-4">
      {/* Breadcrumb Navigation */}
      <nav className="flex items-center gap-2 text-xs font-semibold text-[#475569]">
        <Link href="/" className="hover:text-[#EA580C] transition-colors">
          Home
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
        <Link href="/jobs" className="hover:text-[#EA580C] transition-colors">
          Jobs
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
        <span className="text-[#0F172A] font-bold truncate max-w-[240px] sm:max-w-md" title={job.title}>
          {job.title}
        </span>
      </nav>

      {/* The most relevant current notice (P1): not simply the newest; every announcement stays in the history. */}
      {important && <ImportantUpdateBlock item={important} now={now} />}

      {/* Main Header Card */}
      <div className="bg-white border border-[#E2E8F0] rounded-3xl p-5 sm:p-7 shadow-xs relative overflow-hidden">
        {/* Accent bar */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#EA580C] via-[#F95738] to-[#FED7AA]" />

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 pt-2">
          {/* Left Block: Logo, Title, Badges */}
          <div className="flex items-start gap-4">
            <OrganizationLogo organizationName={job.organizationName} size="xl" />

            <div className="space-y-2 min-w-0">
              {/* Badges row */}
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-extrabold border ${getCategoryBadgeClass(
                    job.category
                  )}`}
                >
                  {getCategoryLabel(job.category)}
                </span>

                <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-orange-50 text-[#EA580C] border border-[#FED7AA]">
                  {govTypeDisplay}
                </span>

                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${derivedStatus.badgeClass}`}>
                  {derivedStatus.label}
                </span>

              </div>

              {/* Title & Organization */}
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-[#0F172A] tracking-tight leading-snug">
                {job.title}
              </h1>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm font-semibold text-[#475569]">
                <span className="inline-flex items-center gap-1.5 text-[#0F172A] font-bold">
                  <Building2 className="h-4 w-4 text-[#EA580C]" />
                  {job.organizationName}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-slate-400" />
                  {job.state}
                </span>
                {updated && (
                  <span data-page-updated className="inline-flex items-center gap-1.5 text-slate-500">
                    <Calendar className="h-4 w-4 text-slate-400" />
                    {updated}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Action Block */}
          <div className="flex flex-wrap lg:flex-nowrap lg:flex-col items-stretch lg:items-end gap-3 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
            {/* Primary Action Buttons: on a phone they wrap, so Apply takes its own line instead of running off the card. Save and Share drop below them when there is no room, instead of covering Apply */}
            <div data-header-actions className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full sm:w-auto">
              {isClosed ? (
                <>
                  <button
                    disabled
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-slate-100 text-slate-500 font-extrabold text-sm border border-slate-200 cursor-not-allowed"
                  >
                    <Lock className="h-4 w-4 text-slate-400" />
                    <span>Applications Closed</span>
                  </button>

                  {job.links.website && (
                    <a
                      href={job.links.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-2xl bg-slate-900 text-white font-bold text-sm hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <span>{site.label} ↗</span>
                    </a>
                  )}
                </>
              ) : (
                <>
                  {job.type === "government" && job.links.notification && (
                    <a
                      href={job.links.notification}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-2xl bg-slate-900 text-white font-bold text-sm hover:bg-slate-800 transition-colors cursor-pointer"
                      title={notice.label}
                    >
                      <FileText className="h-4 w-4 text-orange-400" />
                      <span>PDF Advt</span>
                    </a>
                  )}
                  {job.type === "government" && !job.links.notification && (
                    <span
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-slate-800/50 text-slate-500 border border-slate-700 font-semibold text-xs cursor-default"
                      title={NO_NOTICE_ADVICE}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">PDF Unavailable</span>
                    </span>
                  )}

                  {/* Only while applications are open: AnantaMarg's muhurat finder */}
                  {job.type === "government" && siteConfig.ecosystem.anantamarg.formMuhuratLive && (
                    <a
                      href={siteConfig.ecosystem.anantamarg.muhuratUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-2xl bg-[#6D28D9] text-white font-bold text-sm hover:bg-[#5B21B6] transition-colors cursor-pointer"
                      title="Good days to fill this form, on AnantaMarg. Your deadline comes first."
                    >
                      <Compass className="h-4 w-4 text-violet-200" />
                      <span>Muhurat</span>
                    </a>
                  )}

                  {/* U5: several Apply portals: the button leads to the list on this page, where each says who it is for. */}
                  {portals > 0 && (
                    <a
                      href="#apply-portals"
                      data-apply-kind="portals"
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#EA580C] to-[#F95738] text-white font-extrabold text-sm shadow-md shadow-orange-500/20 hover:opacity-95 transition-all cursor-pointer"
                    >
                      <span>Apply Online · {portals} portals</span>
                    </a>
                  )}
                  {applyHref && !portals && (
                    // Only a real application link is an Apply button; its words come from the registry (§1.3).
                    <a
                      href={applyHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={applyHref === job.links.apply ? apply.note : undefined}
                      data-apply-kind={applyHref === job.links.apply ? "apply" : "website"}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#EA580C] to-[#F95738] text-white font-extrabold text-sm shadow-md shadow-orange-500/20 hover:opacity-95 hover:scale-[1.01] active:scale-[0.99] transition-all cursor-pointer"
                    >
                      <span className="whitespace-nowrap">{applyHref === job.links.apply ? apply.label : site.label}</span>
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </>
              )}
            </div>

            {/* Bookmark & Share Utility Buttons */}
            <div className="flex items-center gap-2">
              <button
                onClick={onToggleBookmark}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  isBookmarked
                    ? "bg-[#FFF7ED] text-[#EA580C] border-[#FED7AA]"
                    : "bg-slate-50 text-[#475569] border-slate-200 hover:bg-slate-100"
                }`}
              >
                <Bookmark className={`h-4 w-4 ${isBookmarked ? "fill-[#EA580C]" : ""}`} />
                <span>{isBookmarked ? "Saved" : "Save Job"}</span>
              </button>

              <button
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-50 text-[#475569] border border-slate-200 hover:bg-slate-100 text-xs font-bold transition-colors cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
                <span>Share</span>
              </button>
            </div>
          </div>
        </div>

        {job.type === "government" && job.applyLinkLater && !job.links.apply && <ApplyLinkLaterNotice later={job.applyLinkLater} />}

        {/* Highlight Key Specs Ribbon */}
        <div className="mt-6 pt-5 border-t border-[#E2E8F0] grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">Total Vacancies</p>
            <p className="text-base sm:text-lg font-black text-[#EA580C] mt-1">{vacancyText}</p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">Qualification</p>
            <p className="text-sm sm:text-base font-extrabold text-[#0F172A] mt-1">{job.qualification || "See eligibility below"}</p>
          </div>

          {/* Dynamic Urgency Apply Deadline Box */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between space-y-1">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">Apply Deadline</p>
              <p className="text-sm sm:text-base font-extrabold text-[#0F172A] mt-0.5">{deadlineFormatted}</p>
            </div>
            {urgency.tier !== "unknown" && (
              <div className="flex items-center justify-start pt-1">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${urgency.badgeClass}`}>
                  {!urgency.isClosed && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />}
                  <span>{urgency.label}</span>
                </span>
              </div>
            )}
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">Exam Schedule</p>
            <p className="text-xs sm:text-sm font-extrabold text-[#0F172A] mt-1 leading-snug break-words">
              {examScheduleSummary}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

"use client";

import Link from "next/link";
import React from "react";
import {
  Calendar,
  Users,
  GraduationCap,
  CreditCard,
  CheckCircle,
  FileCheck,
  Building2,
  Check,
  Info,
  ExternalLink,
  History,
} from "lucide-react";
import type { Opportunity } from "@/types";
import { getVacancyDisplay, getStageCertainty, getCategoryLabel, isFreshUpdate, getUpdatesSortedByDate, getSupersededUpdates } from "@/lib/lifecycle";
import { replacementOf } from "@/lib/cms/announcements";
import { NewBadge } from "@/components/common/NewBadge";
import { resolveDocumentAccess } from "@/lib/documents";
import { announcementLink, isCandidateAction, stageNoticeLabel } from "@/lib/link-purpose";
import { formatDate } from "@/lib/utils";
import { readOpeningDate } from "@/lib/opening-date";
import { formatDeadlineDate, NO_DEADLINE_TEXT } from "@/lib/urgency";
import { stageGroups } from "@/lib/exam-stage-kind";
import { vacancyCategoryTable } from "@/lib/vacancy-categories";
import { VacancyTableSection } from "@/components/jobs/VacancyTableSection";
import { ScrollTable } from "@/components/ui/ScrollTable";
import { durableWords } from "@/lib/cms/importer/link-later";
import { ApplicationCompanion } from "@/components/jobs/ApplicationCompanion";
import { feeCategoriesNote } from "@/lib/fee-labels";
import { RecruitmentTimeline } from "@/components/jobs/RecruitmentTimeline";
import { ExamPatternSection, SyllabusSection } from "@/components/jobs/ExamPatternSyllabus";
import { EligibilityChecker } from "@/components/jobs/EligibilityChecker";
import { EXPERIENCE_PREFIX } from "@/lib/eligibility-lines";
import { ApplyPortals, FeeTableView, type PortalState } from "@/components/jobs/FeesAndPortals";
import { getOpportunityApplicationStatus, getOpportunityCloseDate } from "@/lib/lifecycle";
import { useIndiaNow } from "@/lib/india-today";

interface JobDetailSectionsProps {
  job: Opportunity;
  /** The date the page is shown for (tests); today by default, as in JobDetailHeader. */
  now?: Date;
}

export const JobDetailSections: React.FC<JobDetailSectionsProps> = ({ job, now: nowProp }) => {
  const today = useIndiaNow();
  const now = nowProp ?? today;
  const isGov = job.type === "government";
  const isPriv = job.type === "private";
  const isIntern = job.type === "internship";
  const vacancyText = getVacancyDisplay(job);
  const opening = readOpeningDate(job.application.openDate);
  if (opening.state === "unreadable") console.error(`[jobs] ${job.slug}: the saved application opening date cannot be read:`, job.application.openDate);
  // Announcements: current ones are the history; superseded ones only appear in a collapsed correction list.
  const currentList = getUpdatesSortedByDate(job);
  const correctedList = getSupersededUpdates(job);
  const applicationsClosed = getOpportunityApplicationStatus(job, now) === "APPLICATIONS_CLOSED";
  const categoryTable = job.type === "government" ? vacancyCategoryTable(job.vacancyBreakdown) : null;
  const vacancyTable = job.type === "government" ? job.vacancyTable : undefined;

  return (
    <div className="space-y-8">
      {/* 1. Overview Section */}
      <section id="overview" className="bg-white border border-[#E2E8F0] rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="p-2 rounded-xl bg-orange-50 text-[#EA580C]">
            <Info className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-black text-[#0F172A]">Job Summary & Overview</h2>
        </div>

        <p className="text-sm text-[#475569] leading-relaxed font-medium">
          {job.shortDescription}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-2">
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
            <span className="text-[11px] font-bold text-[#475569] uppercase tracking-wider block">Organization</span>
            <span className="text-sm font-extrabold text-[#0F172A] mt-0.5 block">{job.organizationName}</span>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
            <span className="text-[11px] font-bold text-[#475569] uppercase tracking-wider block">Category</span>
            <span className="text-sm font-extrabold text-[#0F172A] mt-0.5 block">{getCategoryLabel(job.category)}</span>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
            <span className="text-[11px] font-bold text-[#475569] uppercase tracking-wider block">Type</span>
            <span className="text-sm font-extrabold text-[#0F172A] mt-0.5 block capitalize">{job.type}</span>
          </div>

          {isPriv && (
            <>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[11px] font-bold text-[#475569] uppercase tracking-wider block">Salary</span>
                <span className="text-sm font-extrabold text-[#0F172A] mt-0.5 block">{job.salary}</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[11px] font-bold text-[#475569] uppercase tracking-wider block">Work Mode</span>
                <span className="text-sm font-extrabold text-[#0F172A] mt-0.5 block">{job.workMode}</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[11px] font-bold text-[#475569] uppercase tracking-wider block">Experience</span>
                <span className="text-sm font-extrabold text-[#0F172A] mt-0.5 block">{job.experience}</span>
              </div>
            </>
          )}

          {isIntern && (
            <>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[11px] font-bold text-[#475569] uppercase tracking-wider block">Stipend</span>
                <span className="text-sm font-extrabold text-[#0F172A] mt-0.5 block">{job.stipend}</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[11px] font-bold text-[#475569] uppercase tracking-wider block">Duration</span>
                <span className="text-sm font-extrabold text-[#0F172A] mt-0.5 block">{job.duration}</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[11px] font-bold text-[#475569] uppercase tracking-wider block">Work Mode</span>
                <span className="text-sm font-extrabold text-[#0F172A] mt-0.5 block">{job.workMode}</span>
              </div>
            </>
          )}
        </div>

        {/* Private Job Skills */}
        {isPriv && job.skills && job.skills.length > 0 && (
          <div className="pt-3 border-t border-slate-100">
            <span className="text-xs font-bold text-[#475569] block mb-2">Required Skills:</span>
            <div className="flex flex-wrap gap-1.5">
              {job.skills.map((skill, idx) => (
                <span key={idx} className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold border border-indigo-100">
                  {skill}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Official Corrigenda & Update History Timeline */}
      {(currentList.length > 0 || correctedList.length > 0) && (
        <section id="updates-history" className="bg-white border border-[#FED7AA] rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-amber-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-50 text-amber-700">
                <History className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-black text-[#0F172A]">Corrigenda & Updates History</h2>
                <p className="text-xs text-[#475569] font-medium">Recruitment information for {job.organizationName}</p>
              </div>
            </div>
            <span className="text-xs font-black px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
              {currentList.length} {currentList.length === 1 ? "Update" : "Updates"}
            </span>
          </div>
          {/* R3: this recruitment's notices in the Latest updates archive, current and earlier, with their status. */}
          {job.type === "government" && (
            <p className="text-xs">
              <Link href={`/updates?job=${job.slug}`} data-job-updates-link className="font-bold text-[#C2410C] hover:underline">
                All updates for this recruitment ({currentList.length + correctedList.length}) →
              </Link>
            </p>
          )}

          <div className="space-y-3.5">
            {/* Newest first, so the latest change is the first one read. */}
            {currentList.map((item) => {
              // What the link is for decides its words: a document to read, or something the candidate does there.
              const link = announcementLink(job, item, { applicationsClosed });
              const docAccess = resolveDocumentAccess({
                officialPdfUrl: item.sourceUrl,
                organization: job.organizationName,
                publishedDate: item.date,
                documentTitle: item.title,
                customPdfLabel: link?.label,
              });

              return (
                <div key={item.id} className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200/80 space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      {isFreshUpdate(item, now) && <NewBadge />}
                      <span className="text-[10px] font-black uppercase tracking-wider bg-amber-200/80 text-amber-900 px-2 py-0.5 rounded">
                        {item.type}
                      </span>
                      <span className="text-xs font-bold text-amber-950">{item.sourceUrl ? "Published Date" : "Updated"}: {formatDate(item.date)}</span>
                    </div>

                    {docAccess.isAvailable && docAccess.url && (
                      <a
                        href={docAccess.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-amber-800 hover:text-amber-950 underline flex items-center gap-1 cursor-pointer"
                        data-link-purpose={link?.purpose}
                        title={link && isCandidateAction(link.purpose) ? "Open the page for this step" : "Open the source of this update"}
                      >
                        <span>{docAccess.label}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  <h3 className="text-sm font-black text-[#0F172A]">{item.title}</h3>
                  <p className="text-xs text-[#475569] leading-relaxed font-medium">{item.description}</p>

                {(item.previousValue || item.newValue) && (
                  <div className="pt-1 flex items-center gap-2 flex-wrap text-xs">
                    <span className="font-bold text-[#475569] text-[11px]">Field Revision:</span>
                    {item.previousValue && (
                      <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 line-through text-[11px] font-medium">
                        {item.previousValue}
                      </span>
                    )}
                    {item.previousValue && item.newValue && (
                      <span className="text-slate-400 font-bold text-xs">→</span>
                    )}
                    {item.newValue && (
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-extrabold text-[11px]">
                        {item.newValue}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          </div>

          {/* Announcements replaced by newer verified information: kept visible as a record of the correction,
              never as current guidance. Their old wording is not repeated (it holds the outdated details). */}
          {correctedList.length > 0 && (
            <details data-superseded-updates className="pt-2 border-t border-amber-100">
              <summary className="cursor-pointer text-xs font-bold text-[#475569]">
                Earlier notices, since corrected ({correctedList.length})
              </summary>
              <ul className="mt-2 space-y-2">
                {correctedList.map((item) => {
                  const by = replacementOf(item, job.updates ?? []);
                  const official = item.superseded?.sourceUrl;
                  return (
                    <li key={item.id} className="text-xs text-[#64748B]">
                      <span className="line-through">{formatDate(item.date)}: {item.title}</span>
                      <span className="block text-[11px] font-medium text-[#475569]">
                        {by ? (
                          <>Corrected by the notice of {formatDate(by.date)}: {by.title}</>
                        ) : official ? (
                          <>Corrected —{" "}
                            <a href={official} target="_blank" rel="noopener noreferrer" className="underline font-bold text-amber-800">see the official notice</a>
                          </>
                        ) : (
                          <>Corrected by newer official information</>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
        </section>
      )}

      {/* 3. Important Dates Section */}
      <section id="important-dates" className="bg-white border border-[#E2E8F0] rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
            <Calendar className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-black text-[#0F172A]">Important Dates & Schedule</h2>
        </div>

        {/* What's next and the dated path, from the same dates and stages as the table below */}
        <RecruitmentTimeline job={job} />

        <ScrollTable label="Important dates">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 text-[#475569] border-b border-slate-200">
                <th className="py-3 px-4 font-extrabold">Event / Milestone</th>
                <th className="py-3 px-4 font-extrabold text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {/* No row when the notice gives no opening date; a date that cannot be read is flagged, never hidden */}
              {opening.state !== "none" && (
                <tr data-opening-date={opening.state} className="text-[#0F172A]">
                  <td className="py-3.5 px-4 font-semibold">Application Open Date</td>
                  <td className={`py-3.5 px-4 text-right font-bold ${opening.state === "unreadable" ? "text-red-700" : ""}`}>
                    {opening.state === "shown" ? opening.text : "Could not be shown. Please check the official notice."}
                  </td>
                </tr>
              )}
              <tr className="bg-[#FFF7ED] text-[#EA580C]">
                <td className="py-3.5 px-4 font-extrabold">Application Closing Date</td>
                <td className="py-3.5 px-4 text-right font-extrabold">
                  {isGov && formatDeadlineDate(job.application.extendedCloseDate ?? "") ? (
                    <span>
                      {formatDeadlineDate(job.application.extendedCloseDate ?? "")}{" "}
                      <span className="text-[10px] underline font-bold">(Extended)</span>
                    </span>
                  ) : (
                    formatDeadlineDate(getOpportunityCloseDate(job)) || NO_DEADLINE_TEXT
                  )}
                </td>
              </tr>
              {isGov && job.application.feeDeadline && (
                <tr className="text-[#0F172A]">
                  <td className="py-3.5 px-4 font-semibold">Last Date for Fee Payment</td>
                  <td className="py-3.5 px-4 text-right font-bold">{formatDate(job.application.feeDeadline)}</td>
                </tr>
              )}
              {isGov && job.application.correctionWindowEnd && (
                <tr className="text-[#0F172A]">
                  <td className="py-3.5 px-4 font-semibold">Application Correction Window Closes</td>
                  <td className="py-3.5 px-4 text-right font-bold">{formatDate(job.application.correctionWindowEnd)}</td>
                </tr>
              )}
              {isGov && job.examStages && job.examStages.length > 0 && (
                // Selection stages, then call letters, results and training under their own heading.
                // A record with no milestones renders as one list, as before.
                stageGroups(job.examStages).flatMap((group) => [
                  group.title ? (
                    <tr key={`group-${group.title}`} className="bg-slate-50">
                      <td colSpan={2} className="py-2 px-4 text-[11px] font-black uppercase tracking-wider text-[#475569]">{group.title}</td>
                    </tr>
                  ) : null,
                  ...group.stages.map((stage) => {
                  const certainty = getStageCertainty(stage);
                  const isTentative = certainty === "TENTATIVE";
                  const isPostponed = certainty === "POSTPONED" || stage.status === "POSTPONED";
                  const isScheduled = stage.status === "SCHEDULED" && !isTentative;
                  const isResult = stage.status === "RESULT_DECLARED";
                  const isAdmitCard = stage.status === "ADMIT_CARD_OUT";

                  return (
                    <tr
                      key={stage.order}
                      className={
                        isTentative || isPostponed
                          ? "bg-amber-50/40 text-[#0F172A]"
                          : isScheduled
                          ? "bg-blue-50/30 text-[#0F172A]"
                          : "text-[#0F172A]"
                      }
                    >
                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold">{stage.name}</span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider border ${
                                isTentative
                                  ? "bg-amber-100 text-amber-900 border-amber-300"
                                  : isPostponed
                                  ? "bg-rose-100 text-rose-900 border-rose-300"
                                  : isScheduled
                                  ? "bg-blue-100 text-blue-900 border-blue-300"
                                  : isResult
                                  ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                                  : isAdmitCard
                                  ? "bg-indigo-100 text-indigo-900 border-indigo-300"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {isTentative ? "Tentative Schedule" : stage.status.replace(/_/g, " ")}
                            </span>
                          </div>
                          {stage.dateProvenance && (
                            <p className="text-[11px] text-amber-900/80 font-bold">
                              {/* This text says where the date came from, not the stage's status. */}
                              Date source: {stage.dateProvenance}
                            </p>
                          )}
                          {stage.notes && (
                            <p className="text-xs text-[#475569] font-medium leading-relaxed max-w-xl">
                              {stage.notes}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right align-top">
                        <span
                          className={`font-extrabold text-xs sm:text-sm block ${
                            isTentative || isPostponed
                              ? "text-amber-900"
                              : isScheduled
                              ? "text-blue-900"
                              : "text-[#0F172A]"
                          }`}
                        >
                          {stage.dateDisplay || (stage.dateIso ? formatDate(stage.dateIso) : "TBA")}
                        </span>
                        {(() => {
                          const stageDoc = resolveDocumentAccess({
                            officialPdfUrl: stage.noticeUrl,
                            organization: job.organizationName,
                            documentTitle: `${job.title} - ${stage.name}`,
                            customPdfLabel: stage.noticeUrl ? stageNoticeLabel(job, stage.noticeUrl) : undefined,
                          });

                          return stageDoc.isAvailable && stageDoc.url ? (
                            <a
                              href={stageDoc.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-[#EA580C] hover:underline font-bold inline-flex items-center gap-1 mt-1 justify-end"
                              title="Open the document for this exam stage"
                            >
                              <span>{stageDoc.label}</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          ) : null;
                        })()}
                      </td>
                    </tr>
                  );
                  }),
                ])
              )}
            </tbody>
          </table>
        </ScrollTable>
      </section>

      {/* 4. Vacancies Breakdown Section */}
      <section id="vacancies" className="bg-white border border-[#E2E8F0] rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="p-2 rounded-xl bg-purple-50 text-purple-600">
            <Users className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-black text-[#0F172A]">Vacancy Details & Post Breakdown</h2>
        </div>

        <div className="flex items-center justify-between p-3.5 rounded-2xl bg-purple-50/60 border border-purple-100">
          <span className="text-xs font-bold text-purple-900">Total Available Vacancies</span>
          <span className="text-base font-black text-purple-700">{vacancyText}</span>
        </div>

        {/* A job with a vacancy table: a summary per post, the detail folded. */}
        {vacancyTable && <VacancyTableSection table={vacancyTable} />}

        {isGov && !vacancyTable && job.vacancyBreakdown && job.vacancyBreakdown.length > 0 && (
          <ScrollTable label="Post-wise vacancies">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 text-[#475569] border-b border-slate-200">
                  <th className="py-3 px-4 font-extrabold">Post Name</th>
                  <th className="py-3 px-4 font-extrabold text-center">Vacancies</th>
                  <th className="py-3 px-4 font-extrabold text-right">Pay Scale / Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {job.vacancyBreakdown.map((v, i) => (
                  <tr key={i} className="text-[#0F172A] font-semibold hover:bg-slate-50/50">
                    <td className="py-3.5 px-4 font-extrabold text-[#0F172A]">{v.post}</td>
                    <td className="py-3.5 px-4 text-center font-bold text-[#EA580C]">{v.count.toLocaleString("en-IN")}</td>
                    <td className="py-3.5 px-4 text-right text-slate-600">{v.payScale || "As per rules"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        )}

        {isGov && !vacancyTable && categoryTable && (
          <div className="space-y-2">
            <h3 className="text-sm font-extrabold text-[#0F172A]">Category-wise vacancies</h3>
            <ScrollTable label="Category-wise vacancies">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 text-[#475569] border-b border-slate-200">
                    <th className="py-3 px-4 font-extrabold">Post Name</th>
                    {categoryTable.columns.map((c) => (
                      <th key={c.key} className={`py-3 px-3 font-extrabold text-center ${c.label.length > 12 ? "min-w-[6.5rem]" : "whitespace-nowrap"}`}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {categoryTable.rows.map((r, i) => (
                    <tr key={i} className="text-[#0F172A] font-semibold hover:bg-slate-50/50">
                      <td className="py-3.5 px-4 font-extrabold text-[#0F172A] min-w-[10rem]">{r.post}</td>
                      {r.cells.map((n, j) => (
                        <td key={j} className="py-3.5 px-3 text-center tabular-nums">{n === null ? <span className="text-slate-400">–</span> : n.toLocaleString("en-IN")}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
            <p className="text-[11px] font-medium text-slate-500">
              {categoryTable.hasHorizontal
                ? "Women, Ex-Servicemen and PwBD seats are often counted within the category numbers. – means not given. Please check the official notification."
                : "– means not given. Please check the official notification."}
            </p>
          </div>
        )}
      </section>

      {/* 5. Eligibility & Age Limit Section */}
      <section id="eligibility" className="scroll-mt-32 bg-white border border-[#E2E8F0] rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
            <GraduationCap className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-black text-[#0F172A]">Eligibility Criteria & Age Limit</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Educational Qualification Box */}
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
            <h3 className="text-xs font-black text-[#475569] uppercase tracking-wider">
              {isGov && job.eligibility?.some((q) => q.startsWith(EXPERIENCE_PREFIX)) ? "Qualification & Experience" : "Educational Qualification"}
            </h3>
            <ul className="space-y-2">
              {isGov && job.eligibility && job.eligibility.length > 0 ? (
                job.eligibility.map((q, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-[#0F172A] font-semibold">
                    <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{q}</span>
                  </li>
                ))
              ) : job.qualification ? (
                <li className="flex items-start gap-2 text-xs sm:text-sm text-[#0F172A] font-semibold">
                  <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{job.qualification} degree from a recognized Board or University in India.</span>
                </li>
              ) : (
                // Never state a requirement nobody entered.
                <li className="text-xs sm:text-sm text-[#475569] font-semibold">
                  Not specified here. Please check the official notification.
                </li>
              )}
            </ul>
          </div>

          {/* Age Limit Box */}
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
            <h3 className="text-xs font-black text-[#475569] uppercase tracking-wider">Age Limit Criteria</h3>
            {isGov && job.ageLimit ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#475569]">Age Range</span>
                  <span className="text-sm font-black text-[#EA580C]">
                    {/* Ages set post by post: no one range stands for every post. */}
                    {job.ageLimit.postWise?.length
                      ? "Differs by post"
                      : job.ageLimit.min != null && job.ageLimit.max != null
                      ? `${job.ageLimit.min} to ${job.ageLimit.max} Years`
                      : job.ageLimit.max != null
                        ? `Up to ${job.ageLimit.max} Years`
                        : job.ageLimit.min != null
                          ? `${job.ageLimit.min} Years and above`
                          : job.ageLimit.bornFrom || job.ageLimit.bornTo
                            ? `Born ${job.ageLimit.bornFrom ? formatDate(job.ageLimit.bornFrom) : "any date"} to ${job.ageLimit.bornTo ? formatDate(job.ageLimit.bornTo) : "any date"}`
                            : job.ageLimit.postWise?.length
                              ? "Differs by post"
                              : "See official notification"}
                  </span>
                </div>
                {job.ageLimit.asOf && (
                  <p className="text-[11px] font-semibold text-slate-500">
                    Calculated as of: {formatDate(job.ageLimit.asOf)}
                  </p>
                )}
                {!job.ageLimit.postWise?.length && job.ageLimit.categoryMax && job.ageLimit.categoryMax.length > 0 && (
                  <div className="pt-2 border-t border-slate-200">
                    <span className="text-[11px] font-bold text-slate-600 block mb-1">Upper age by category:</span>
                    <ul className="space-y-1">
                      {job.ageLimit.categoryMax.map((c, i) => (
                        <li key={i} className="text-[11px] font-medium text-[#475569] flex items-baseline justify-between gap-3">
                          <span className="min-w-0 [overflow-wrap:anywhere]">{c.category}</span>
                          <span className="font-bold text-[#0F172A] whitespace-nowrap tabular-nums">{c.max} years</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {job.ageLimit.postWise && job.ageLimit.postWise.length > 0 && (
                  <div className="pt-2 border-t border-slate-200">
                    <span className="text-[11px] font-bold text-slate-600 block mb-1">Age by post:</span>
                    <ul className="space-y-1">
                      {job.ageLimit.postWise.map((p, i) => (
                        <li key={i} className="text-[11px] font-medium text-[#475569]">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="min-w-0 [overflow-wrap:anywhere]">{p.post}</span>
                            <span className="font-bold text-[#0F172A] whitespace-nowrap tabular-nums">
                              {p.min == null && p.max == null
                                ? `Born ${p.bornFrom ? formatDate(p.bornFrom) : "any date"} to ${p.bornTo ? formatDate(p.bornTo) : "any date"}`
                                : p.min != null && p.max != null ? `${p.min} to ${p.max}` : p.max != null ? `Up to ${p.max}` : `${p.min} and above`}
                            </span>
                          </div>
                          {/* What the notice sets for this post alone: its birth dates, cut-off date, upper ages by category, relaxations. */}
                          {(p.min != null || p.max != null) && (p.bornFrom || p.bornTo) && (
                            <p className="text-[10px] text-slate-500">Born {p.bornFrom ? formatDate(p.bornFrom) : "any date"} to {p.bornTo ? formatDate(p.bornTo) : "any date"}, both included</p>
                          )}
                          {p.asOf && <p className="text-[10px] text-slate-500">Age counted on {formatDate(p.asOf)}</p>}
                          {p.categoryMax && p.categoryMax.length > 0 && (
                            <p className="text-[10px] text-slate-500">Upper age: {p.categoryMax.map((c) => `${c.category} ${c.max}`).join(", ")}</p>
                          )}
                          {p.relaxations && p.relaxations.length > 0 && (
                            <p className="text-[10px] text-slate-500">For this post also: {p.relaxations.map((r) => `${r.category}${r.years != null ? ` +${r.years} years` : ""}${r.text ? ` ${r.text}` : ""}`).join("; ")}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {job.ageLimit.relaxation && job.ageLimit.relaxation.length > 0 && (
                  <div className="pt-2 border-t border-slate-200">
                    <span className="text-[11px] font-bold text-slate-600 block mb-1">Age Relaxation:</span>
                    <ul className="space-y-1">
                      {job.ageLimit.relaxation.map((r, i) => (
                        <li key={i} className="text-[11px] font-medium text-[#475569] flex items-center gap-1.5">
                          <span className="h-1 w-1 rounded-full bg-slate-400" />
                          <span>
                            {r.category}
                            {r.years != null ? `: +${r.years} years` : ""}
                            {r.text ? ` ${r.text}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs font-semibold text-[#475569]">Not specified here. Please check the official notification.</p>
            )}
          </div>
        </div>
        {isGov && <EligibilityChecker ageLimit={job.ageLimit} />}
      </section>

      {/* 6. Application Fee and Pay Section (Government only). Shown when either
          part is on record; a missing part never hides the other. */}
      {isGov && (job.fee || job.payScale || job.feeTable) && (
        <section id="application-fee" className="bg-white border border-[#E2E8F0] rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
              <CreditCard className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-black text-[#0F172A]">
              {(job.fee || job.feeTable) && job.payScale ? "Application Fee & Pay" : job.fee || job.feeTable ? "Application Fee & Payment Modes" : "Pay Scale"}
            </h2>
          </div>

          {job.payScale && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-[11px] font-bold text-[#475569] uppercase tracking-wider block">Pay Scale</span>
              <span className="text-sm font-bold text-[#0F172A] mt-1 block leading-relaxed">{job.payScale}</span>
            </div>
          )}

          {/* U5: a job with the notice's fee table shows it, category by category, instead of the two summary rows. */}
          {job.feeTable && <FeeTableView rows={job.feeTable} overlaps={job.feeTableOverlaps} />}
          {job.feeTable && job.fee?.modes && job.fee.modes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="text-xs font-bold text-[#475569]">Accepted Payment Modes:</span>
              {job.fee.modes.map((mode, i) => <span key={i} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">{mode}</span>)}
            </div>
          )}
          {job.fee && !job.feeTable && (
          <div className="space-y-4">
            <ScrollTable label="Application fee">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 text-[#475569] border-b border-slate-200">
                    <th className="py-3 px-4 font-extrabold">Category</th>
                    <th className="py-3 px-4 font-extrabold text-right">Fee Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {job.fee.rows.map((fee, idx) => (
                    <tr key={idx} className="text-[#0F172A] font-semibold">
                      <td className="py-3 px-4 font-bold">{fee.category}</td>
                      <td className={`py-3 px-4 text-right ${fee.note ? "font-semibold text-slate-500" : "font-black text-[#EA580C]"}`}>
                        {fee.note || (fee.amount ? `₹${fee.amount.toLocaleString("en-IN")}` : "Nil")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>

            {feeCategoriesNote(job.fee.rows) && (
              <p data-fee-categories-note className="text-xs font-semibold text-[#475569]">{feeCategoriesNote(job.fee.rows)}</p>
            )}

            {job.fee.modes && job.fee.modes.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <span className="text-xs font-bold text-[#475569]">Accepted Payment Modes:</span>
                {job.fee.modes.map((mode, i) => (
                  <span key={i} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">
                    {mode}
                  </span>
                ))}
              </div>
            )}
          </div>
          )}
        </section>
      )}

      {/* What the notification does not give, said plainly rather than left blank */}
      {isGov && job.noticeNotes && job.noticeNotes.length > 0 && (
        <section id="notice-notes" className="bg-white border border-[#E2E8F0] rounded-3xl p-6 sm:p-7 shadow-xs space-y-3">
          <h2 className="text-lg font-black text-[#0F172A]">From the official notification</h2>
          <ul className="space-y-2">
            {job.noticeNotes.map((n) => (
              <li key={n.label} className="text-sm text-[#0F172A] leading-relaxed">
                <span className="font-bold">{n.label}:</span> {n.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 7. Selection Process Section */}
      {isGov && job.selectionProcess && job.selectionProcess.length > 0 && (
        <section id="selection-process" className="bg-white border border-[#E2E8F0] rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="p-2 rounded-xl bg-teal-50 text-teal-600">
              <FileCheck className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-black text-[#0F172A]">Selection Process</h2>
          </div>

          <div className="space-y-3">
            {job.selectionProcess.map((step, idx) => (
              <div key={idx} className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <div className="h-7 w-7 rounded-xl bg-[#EA580C] text-white flex items-center justify-center font-black text-xs shrink-0 mt-0.5">
                  {idx + 1}
                </div>
                <div className="space-y-0.5">
                  <span className="text-sm font-extrabold text-[#0F172A]">{step}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Exam pattern and syllabus, when the record has them */}
      {isGov && <ExamPatternSection papers={job.examPattern} noWrittenExam={job.noWrittenExam} />}
      {isGov && <SyllabusSection subjects={job.syllabus} />}

      {/* 8. How to Apply Section */}
      <section id="how-to-apply" className="bg-white border border-[#E2E8F0] rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
            <CheckCircle className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-black text-[#0F172A]">{isGov && job.howToApply && job.howToApply.length > 0 ? "How to Apply Online Step-by-Step" : "How to Apply"}</h2>
        </div>

        {/* U5: every Apply Online portal, with who each is for; live buttons only while applications are open. */}
        {isGov && job.applyPortals && (() => {
          const status = getOpportunityApplicationStatus(job, now);
          const state: PortalState = status === "APPLICATIONS_CLOSED" ? "CLOSED" : status === "UPCOMING" ? "UPCOMING" : "OPEN";
          return <ApplyPortals portals={job.applyPortals} state={state} opensOn={job.application.openDate} />;
        })()}

        {isGov && job.howToApply && job.howToApply.length > 0 ? (
          <ol className="space-y-3">
            {job.howToApply.map((step, idx) => (
              <li key={idx} className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="h-6 w-6 rounded-full bg-slate-900 text-white flex items-center justify-center font-black text-xs shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <span className="text-xs sm:text-sm font-semibold text-[#0F172A] leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
        ) : (
          // Only a link the job has is referred to; nothing is said about steps it does not give.
          <p data-how-to-apply-fallback className="text-xs font-semibold text-[#475569]">
            {!job.links?.apply && job.type === "government" && job.applyLinkLater
              ? durableWords(job.applyLinkLater).join(" ")
              : job.links?.apply
              ? isGov && job.applyPortals && job.applyPortals.length > 1 ? "Use the portal listed above for your post. Read the notification first for the full steps." : "Apply through the application link given on this page. Read the notification first for the full steps."
              : job.links && "notification" in job.links && job.links.notification
                ? "The way to apply is given in the official notification. Read it before applying."
                : "The way to apply has not been added here yet. Check the recruiting body's official notification."}
          </p>
        )}

        <ApplicationCompanion job={job} now={now} />
      </section>

      {/* 9. About Organization Section */}
      <section className="bg-slate-900 rounded-3xl p-6 text-white space-y-3">
        <div className="flex items-center gap-2 text-orange-400 font-extrabold text-xs uppercase tracking-wider">
          <Building2 className="h-4 w-4" /> About Recruiting Body
        </div>
        {/* Who conducts it and the approved advice (D5); no description is written for a body the record does not describe. */}
        <h3 className="text-xl font-black text-white">{job.organizationName}</h3>
        <p className="text-xs text-slate-300 leading-relaxed font-medium">
          This recruitment is conducted by {job.organizationName}. Check the recruiting body&apos;s official notice before applying.
        </p>
      </section>
    </div>
  );
};

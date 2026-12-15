import React from "react";
import { Download, Info, ArrowRight, ExternalLink, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { PageReveal } from "@/components/common/motion/PageReveal";
import { AmbientBackground } from "@/components/common/motion/AmbientBackground";
import { CardHover } from "@/components/common/motion/CardHover";
import { OrganizationLogo } from "@/components/common/OrganizationLogo";
import { getLifecycleLinks } from "@/lib/cms/lifecycle-links";
import { LifecycleLinkGrid } from "@/components/lifecycle/LifecycleLinkList";
import { getPublishedCmsOpportunities } from "@/lib/repository";
import { buildFeed } from "@/lib/updates-feed";
import { PreviousUpdates } from "@/components/updates/PreviousUpdates";

export const metadata = {
  alternates: { canonical: "/admit-cards" },
  title: "Admit Cards & Hall Tickets 2026",
  description:
    "Admit cards, hall tickets and call letters for UPSC, SSC, Banking, Railway and State PSC examinations, with download links.",
};

const OFFICIAL_ADMIT_CARD_PORTALS = [
  {
    name: "Staff Selection Commission (SSC)",
    url: "https://ssc.gov.in",
    cardPath: "Regional Admission Certificates & City Intimations",
    tag: "Central Govt",
  },
  {
    name: "Bihar Public Service Commission (BPSC)",
    url: "https://bpsc.bih.nic.in",
    cardPath: "CCE & Departmental E-Admit Cards",
    tag: "State PSC",
  },
  {
    name: "Union Public Service Commission (UPSC)",
    url: "https://upsc.gov.in",
    cardPath: "E-Admit Card Portal (e-Summon Letters)",
    tag: "National",
  },
  {
    name: "Institute of Banking Personnel Selection (IBPS)",
    url: "https://www.ibps.in",
    cardPath: "Online Exam Call Letters (PO/Clerk/SO)",
    tag: "Banking",
  },
  {
    name: "Railway Recruitment Boards (RRB)",
    url: "https://indianrailways.gov.in",
    cardPath: "CEN E-Call Letter & Travel Authority",
    tag: "Railways",
  },
  {
    name: "National Testing Agency (NTA)",
    url: "https://nta.ac.in",
    cardPath: "UGC NET, CSIR, CUET Advance City & Admit Slips",
    tag: "Academic",
  },
];

export default async function AdmitCardsPage() {
  // R3: the stored, reviewed notices of this kind (current and previous), beside the links above.
  const [links, jobs] = await Promise.all([getLifecycleLinks(), getPublishedCmsOpportunities()]);
  const feed = buildFeed(jobs, new Date());
  return (
    <div className="min-h-screen bg-[#F8FAFC] py-8 relative">
      <AmbientBackground />
      <PageReveal className="relative z-10 container mx-auto px-4 max-w-7xl space-y-8">
        {/* Header Hero */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-slate-800 rounded-3xl p-6 sm:p-10 text-white shadow-xl relative overflow-hidden">
          <div className="max-w-2xl space-y-4 relative z-10">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/20 border border-orange-500/30 text-orange-400 text-xs font-black uppercase tracking-wider">
              <Download className="h-3.5 w-3.5" /> Admit Cards &amp; Hall Tickets
            </div>

            <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight leading-tight">
              Admit Cards & Hall Tickets Portal
            </h1>

            <p className="text-xs sm:text-sm text-slate-300 font-medium leading-relaxed">
              Find admit card, hall ticket and exam-city information links for government recruitment examinations. Always check the recruiting organisation&apos;s official notice before signing in.
            </p>
          </div>
        </div>

        {/* Verification Status Banner */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
                <Info className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-[#0F172A]">
                  Admit cards and download links
                </h3>
                <p className="text-xs text-[#475569]">
                  We don&apos;t guess admit card links. A link here may go to the recruiting organisation&apos;s own website or to a portal it uses for applications and admit cards. Always check the official notice for the correct login page before entering your details.
                </p>
              </div>
            </div>

            <Link
              href="/jobs"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F172A] text-white font-bold text-xs hover:bg-slate-800 transition-colors shrink-0 shadow-2xs"
            >
              <span>View Exam Schedules</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Links added in the CMS to published jobs; empty until one exists */}
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-black text-[#0F172A] tracking-tight">
              Admit Cards & Call Letters
            </h2>
            <p className="text-xs text-[#475569]">
              Official admit card links added to jobs on this site, newest first:
            </p>
          </div>
          <LifecycleLinkGrid kind="admitCard" items={links.admitCards} />
        </div>

        <PreviousUpdates entries={feed} type="admit-card" noun="admit card" />

        {/* Official Board Admit Card Portals Directory */}
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-black text-[#0F172A] tracking-tight">
              Official Examination Board Admit Card Portals
            </h2>
            <p className="text-xs text-[#475569]">
              Download your call letters directly from the official servers of issuing recruiting authorities:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {OFFICIAL_ADMIT_CARD_PORTALS.map((portal) => (
              <CardHover key={portal.name}>
                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-2xs space-y-4 h-full flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <OrganizationLogo organizationName={portal.name} size="md" />
                      <span className="px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-800 text-[10px] font-black uppercase">
                        {portal.tag}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-[#0F172A] leading-snug">
                        {portal.name}
                      </h4>
                      <p className="text-xs text-[#475569] font-medium mt-1">
                        {portal.cardPath}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1 text-[11px] text-blue-700 font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Official Authority</span>
                    </div>

                    <a
                      href={portal.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-[#EA580C] hover:underline"
                    >
                      <span>Direct Portal</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </CardHover>
            ))}
          </div>
        </div>
      </PageReveal>
    </div>
  );
}

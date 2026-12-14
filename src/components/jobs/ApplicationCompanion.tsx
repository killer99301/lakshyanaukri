"use client";

// ═══════════════════════════════════════════════════════════
// "Your Application Companion": one section at the end of How to Apply
// ═══════════════════════════════════════════════════════════
//
// Everything offered to someone about to fill a form, in one place: AnantaMarg (muhurat and panchang) and this site's
// own Application Tools. It replaced the AnantaMarg line and sidebar card and the "Preparing to apply?" box (Dec 2026).
// (The "Muhurat" button beside Apply Online lives in JobDetailHeader.)
//
// Shown only while the job can still be applied for: a good day to apply, or a resized photo, means nothing where
// there is nothing to apply to. That is decided in the browser from the India date, so a cached page drops the section
// once the last date passes. AnantaMarg is offered on government notices only. Nothing about the job's own upload
// sizes is assumed or stored.
//
// The wording always keeps AnantaMarg's own fixed line: the deadline comes first.

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Pause, Play } from "lucide-react";
import type { Opportunity } from "@/types";
import { getOpportunityApplicationStatus } from "@/lib/lifecycle";
import { useIndiaNow } from "@/lib/india-today";
import { siteConfig } from "@/config/site";
import { hasAgeChecker } from "@/components/jobs/EligibilityChecker";
import { FormArt, LnPendulum, LotusIcon, TempleArt, ToolsIcon } from "@/components/jobs/CompanionArt";

const DEADLINE_FIRST = "Your deadline comes first. Never delay a required application to wait for a favourable time.";

interface CompanionItem {
  label: string;
  href: string;
}

const THEMES = {
  purple: {
    card: "border-[#DDD0F7] bg-gradient-to-br from-[#FBF9FF] to-[#F1EAFE] shadow-[0_6px_18px_-10px_rgba(109,40,217,0.35)]",
    icon: "bg-[#EADFFD] text-[#6D28D9]",
    title: "text-[#5B21B6]",
    pill: "border-[#DDD0F7] text-[#5B21B6]",
    tick: "text-[#6D28D9]",
    item: "hover:text-[#5B21B6] focus-visible:ring-[#7C3AED]",
    button: "from-[#6D28D9] to-[#4C1D95] shadow-[0_8px_16px_-8px_rgba(76,29,149,0.6)] focus-visible:ring-[#7C3AED]",
  },
  orange: {
    card: "border-[#FBD3AE] bg-gradient-to-br from-[#FFFCF8] to-[#FFF1E2] shadow-[0_6px_18px_-10px_rgba(234,88,12,0.35)]",
    icon: "bg-[#FFEDD9] text-[#C2410C]",
    title: "text-[#B93A0B]",
    pill: "border-[#FBD3AE] text-[#9A3412]",
    tick: "text-[#EA580C]",
    item: "hover:text-[#B93A0B] focus-visible:ring-[#EA580C]",
    button: "from-[#C9460C] to-[#9A3412] shadow-[0_8px_16px_-8px_rgba(154,52,18,0.6)] focus-visible:ring-[#EA580C]",
  },
} as const;

interface CompanionCardProps {
  id: string;
  theme: keyof typeof THEMES;
  icon: React.ReactNode;
  title: string;
  pill: string;
  items: CompanionItem[];
  button: CompanionItem;
  art: React.ReactNode;
}

const isExternal = (href: string) => /^https?:/.test(href);

/**
 * Opens a section of this page. Left to the browser, the jump adds a history entry the router cannot restore: opening a
 * tool next and pressing Back changed the address but left the tool on screen. A site link (next/link) does not move the
 * page when pressed a second time. So the entry is added through the router's own pushState, and the page always moves.
 */
function goToSection(e: React.MouseEvent, href: string) {
  const section = document.getElementById(href.slice(1));
  if (!section || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (window.location.hash !== href) window.history.pushState(null, "", href);
  section.scrollIntoView();
  // As the browser does: the next Tab key press continues from the section.
  section.tabIndex = -1;
  section.focus({ preventScroll: true });
}

/** A link to this site, to a section of this page, or (in a new tab, and saying so) to another site. */
function CompanionLink({ href, className, children }: { href: string; className: string; children: React.ReactNode }) {
  if (isExternal(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  if (href.startsWith("#")) return <a href={href} onClick={(e) => goToSection(e, href)} className={className}>{children}</a>;
  return <Link href={href} className={className}>{children}</Link>;
}

function CompanionCard({ id, theme, icon, title, pill, items, button, art }: CompanionCardProps) {
  const t = THEMES[theme];
  return (
    <div data-companion-card={id} className={`relative isolate flex flex-col overflow-hidden rounded-2xl border p-3 @lg:p-4 ${t.card}`}>
      {art}
      <div className="flex items-center gap-2.5 @lg:gap-2 @xl:gap-2.5">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl @lg:h-10 @lg:w-10 @xl:h-11 @xl:w-11 ${t.icon}`}>{icon}</span>
        <div className="min-w-0 space-y-0.5">
          <h4 className={`text-base @xl:text-lg font-extrabold leading-tight tracking-tight ${t.title}`}>{title}</h4>
          <p className={`inline-block rounded-full border bg-white px-2 py-0.5 text-[11px] font-extrabold uppercase @lg:px-1.5 @lg:text-[10px] @xl:px-2.5 @xl:text-[11px] ${t.pill}`}>{pill}</p>
        </div>
      </div>

      {/* On a phone, short items share a line; from two columns up there is one item a line. */}
      <ul className="mt-1.5 mb-2 flex flex-wrap gap-x-3 @sm:gap-x-5 @lg:block">
        {items.map((item) => (
          <li key={item.label}>
            <CompanionLink
              href={item.href}
              className={`flex min-h-10 items-center gap-2 rounded-lg py-1 text-sm font-semibold leading-snug text-[#273244] underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 @lg:pointer-fine:min-h-8 ${t.item}`}
            >
              <Check className={`h-4 w-4 shrink-0 ${t.tick}`} strokeWidth={3.5} aria-hidden />
              <span className="min-w-0">{item.label}</span>
            </CompanionLink>
          </li>
        ))}
      </ul>

      <div className="mt-auto">
        <CompanionLink
          href={button.href}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-gradient-to-r px-4 py-2 text-center text-sm font-extrabold text-white transition hover:brightness-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 @lg:px-3 @xl:px-5 ${t.button}`}
        >
          <span>{button.label}</span>
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
        </CompanionLink>
      </div>
    </div>
  );
}

export function ApplicationCompanion({ job, now: nowProp }: { job: Opportunity; now?: Date }) {
  const today = useIndiaNow();
  const [paused, setPaused] = useState(false);
  if (getOpportunityApplicationStatus(job, nowProp ?? today) === "APPLICATIONS_CLOSED") return null;

  const isGov = job.type === "government";
  const { anantamarg } = siteConfig.ecosystem;
  const muhurat: CompanionItem[] = anantamarg.formMuhuratLive ? [{ label: "Auspicious timings (Shubh Muhurat)", href: anantamarg.muhuratUrl }] : [];
  // The age checker itself where the page has one: on a phone it can be several screens below the criteria's heading.
  const ageCheckHref = hasAgeChecker(isGov ? job.ageLimit : undefined) ? "#age-check" : "#eligibility";
  const ageCheck: CompanionItem[] = isGov ? [{ label: "Check age and eligibility criteria", href: ageCheckHref }] : [];

  return (
    <section
      aria-labelledby="application-companion-title"
      data-application-companion
      className="@container relative -mx-3 rounded-3xl border border-[#F3DDEB] bg-gradient-to-br from-[#FFF8FA] via-[#FDF6FC] to-[#FAF6FF] p-3 sm:mx-0 sm:p-4"
    >
      <div className="flex items-center gap-2.5 @sm:gap-3 @sm:px-1 @xl:gap-5 @xl:px-2">
        <LnPendulum paused={paused} className="w-[52px] @lg:w-[64px] @xl:w-[72px]" />
        <div className="min-w-0">
          <h3 id="application-companion-title" className="text-lg font-black leading-tight tracking-tight text-[#0F172A] @sm:text-xl @xl:text-2xl">
            Your Application Companion
          </h3>
          <p className="mt-0.5 text-xs font-medium text-[#475569] @sm:text-sm @xl:text-base">Everything you need before applying</p>
        </div>
      </div>
      {/* The pendulum never stops by itself, so this can stop it. Not needed where reduced motion already holds it still. */}
      <button
        type="button"
        onClick={() => setPaused(!paused)}
        aria-label={paused ? "Resume the pendulum animation" : "Pause the pendulum animation"}
        title={paused ? "Resume animation" : "Pause animation"}
        className="absolute right-1.5 top-0 grid h-6 w-6 cursor-pointer place-items-center rounded-full text-[#818DA1] transition-colors hover:text-[#475569] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] motion-reduce:hidden sm:right-3 sm:top-3 sm:h-8 sm:w-8"
      >
        {paused ? <Play className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden /> : <Pause className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden />}
      </button>

      <div className={`mt-2.5 grid gap-2.5 @lg:mt-3 @lg:gap-3.5 ${isGov ? "@lg:grid-cols-2" : ""}`}>
        {isGov && (
          <CompanionCard
            id="anantamarg"
            theme="purple"
            icon={<LotusIcon className="h-7 w-7" />}
            title="AnantaMarg"
            pill={anantamarg.formMuhuratLive ? "Shubh Muhurat & Panchang" : "Panchang"}
            items={[
              ...muhurat,
              { label: "Today's Panchang", href: anantamarg.panchangUrl },
              { label: "Rahu Kaal", href: anantamarg.rahuKaalUrl },
            ]}
            button={{ label: "Explore AnantaMarg", href: anantamarg.url }}
            art={<TempleArt className="pointer-events-none absolute -right-2 bottom-0 -z-10 hidden w-20 @[15.5rem]:block @lg:bottom-14 @lg:w-24 @xl:bottom-0 @xl:w-28 @2xl:w-36" />}
          />
        )}
        <CompanionCard
          id="tools"
          theme="orange"
          icon={<ToolsIcon className="h-7 w-7" />}
          title="Application Tools"
          pill="Get ready to apply"
          items={[
            { label: "Resize photo to required size", href: "/tools/photo-signature?mode=photo" },
            { label: "Resize signature as per guidelines", href: "/tools/photo-signature?mode=signature" },
            ...ageCheck,
            { label: "Explore more application utilities", href: "/tools" },
          ]}
          button={{ label: "Explore Application Tools", href: "/tools" }}
          art={<FormArt className="pointer-events-none absolute bottom-3 right-3 -z-10 hidden w-10 @[18rem]:block @lg:hidden @2xl:block @2xl:w-14" />}
        />
      </div>

      {isGov && <p className="mt-2.5 px-1 text-center text-xs font-medium leading-snug text-[#475569]">{DEADLINE_FIRST}</p>}
    </section>
  );
}

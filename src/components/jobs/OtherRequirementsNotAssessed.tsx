import React from "react";
import { Info } from "lucide-react";
import { OTHER_REQUIREMENTS } from "@/lib/eligibility-wording";
import { cn } from "@/lib/utils";

/**
 * The conditions an age or basic-qualification result does not cover (Eligibility Engine 2.0, P1). Listed as possible
 * conditions to verify in the notice, never as requirements of every job: nothing here is read from a record.
 */
export function OtherRequirementsNotAssessed({ lead, className }: { lead?: string; className?: string }) {
  return (
    <section
      aria-label={OTHER_REQUIREMENTS.title}
      data-other-requirements
      className={cn("rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#475569] font-medium leading-relaxed", className)}
    >
      <p className="flex items-center gap-1.5 text-[13px] font-black text-[#0F172A]">
        <Info className="h-4 w-4 text-slate-500 shrink-0" />
        {OTHER_REQUIREMENTS.title}
      </p>
      {lead && <p className="mt-1">{lead}</p>}
      <p className="mt-1">{OTHER_REQUIREMENTS.intro}</p>
      <ul className="mt-1 list-disc pl-5 space-y-0.5">
        {OTHER_REQUIREMENTS.items.map((item) => <li key={item}>{item}</li>)}
      </ul>
      <p className="mt-1 font-semibold text-[#334155]">{OTHER_REQUIREMENTS.outro}</p>
    </section>
  );
}

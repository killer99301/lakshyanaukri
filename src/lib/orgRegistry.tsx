import React from "react";

export interface OrgIdentity {
  id: string;
  name: string;
  shortName: string;
  brandColor: string;
  bgLight: string;
  textColor: string;
  officialLogoSvg?: React.ReactNode;
}

export const ORG_REGISTRY: Record<string, OrgIdentity> = {
  // 1. RRB / Indian Railways
  rrb: {
    id: "rrb",
    name: "Railway Recruitment Boards",
    shortName: "RRB",
    brandColor: "#DC2626",
    bgLight: "bg-rose-50 border-rose-200",
    textColor: "text-rose-700",
  },

  // 2. BPSC (Bihar Public Service Commission)
  bpsc: {
    id: "bpsc",
    name: "Bihar Public Service Commission",
    shortName: "BPSC",
    brandColor: "#D97706",
    bgLight: "bg-amber-50 border-amber-200",
    textColor: "text-amber-700",
  },

  // 3. SSC (Staff Selection Commission)
  ssc: {
    id: "ssc",
    name: "Staff Selection Commission",
    shortName: "SSC",
    brandColor: "#2563EB",
    bgLight: "bg-blue-50 border-blue-200",
    textColor: "text-blue-700",
  },

  // 4. UPSC (Union Public Service Commission)
  upsc: {
    id: "upsc",
    name: "Union Public Service Commission",
    shortName: "UPSC",
    brandColor: "#4338CA",
    bgLight: "bg-indigo-50 border-indigo-200",
    textColor: "text-indigo-700",
  },

  // 5. IBPS
  ibps: {
    id: "ibps",
    name: "Institute of Banking Personnel Selection",
    shortName: "IBPS",
    brandColor: "#059669",
    bgLight: "bg-emerald-50 border-emerald-200",
    textColor: "text-emerald-700",
  },

  // 6. SBI
  sbi: {
    id: "sbi",
    name: "State Bank of India",
    shortName: "SBI",
    brandColor: "#0284C7",
    bgLight: "bg-sky-50 border-sky-200",
    textColor: "text-sky-700",
  },

  // 7. UPPSC
  uppsc: {
    id: "uppsc",
    name: "Uttar Pradesh Public Service Commission",
    shortName: "UPPSC",
    brandColor: "#D97706",
    bgLight: "bg-amber-50 border-amber-200",
    textColor: "text-amber-700",
  },

  // 8. RPSC
  rpsc: {
    id: "rpsc",
    name: "Rajasthan Public Service Commission",
    shortName: "RPSC",
    brandColor: "#EA580C",
    bgLight: "bg-orange-50 border-orange-200",
    textColor: "text-orange-700",
  },

  // 9. MPPSC
  mppsc: {
    id: "mppsc",
    name: "Madhya Pradesh Public Service Commission",
    shortName: "MPPSC",
    brandColor: "#0284C7",
    bgLight: "bg-sky-50 border-sky-200",
    textColor: "text-sky-700",
  },

  // 10. MPSC
  mpsc: {
    id: "mpsc",
    name: "Maharashtra Public Service Commission",
    shortName: "MPSC",
    brandColor: "#7C3AED",
    bgLight: "bg-purple-50 border-purple-200",
    textColor: "text-purple-700",
  },

  // 11. IAF (Air Force)
  iaf: {
    id: "iaf",
    name: "Indian Air Force",
    shortName: "IAF",
    brandColor: "#0284C7",
    bgLight: "bg-sky-50 border-sky-200",
    textColor: "text-sky-700",
  },

  // 12. Indian Navy
  navy: {
    id: "navy",
    name: "Indian Navy",
    shortName: "Navy",
    brandColor: "#1E3A8A",
    bgLight: "bg-blue-950/10 border-blue-900/20",
    textColor: "text-blue-900",
  },

  // 13. ISRO
  isro: {
    id: "isro",
    name: "Indian Space Research Organisation",
    shortName: "ISRO",
    brandColor: "#EA580C",
    bgLight: "bg-orange-50 border-orange-200",
    textColor: "text-orange-700",
  },

  // 14. DRDO
  drdo: {
    id: "drdo",
    name: "Defence Research & Dev. Org.",
    shortName: "DRDO",
    brandColor: "#4B5563",
    bgLight: "bg-slate-100 border-slate-300",
    textColor: "text-slate-800",
  },

  // 15. TCS
  tcs: {
    id: "tcs",
    name: "Tata Consultancy Services",
    shortName: "TCS",
    brandColor: "#0F172A",
    bgLight: "bg-slate-100 border-slate-300",
    textColor: "text-slate-900",
  },

  // 16. Google
  google: {
    id: "google",
    name: "Google India",
    shortName: "Google",
    brandColor: "#4285F4",
    bgLight: "bg-blue-50 border-blue-200",
    textColor: "text-blue-600",
  },

  // Bodies whose names share a state with a PSC above (badge fix, 6 Dec 2026). Each has its own short name in the
  // neutral slate style: no brand colour or logo is borrowed from another body.
  upsssc: {
    id: "upsssc",
    name: "Uttar Pradesh Subordinate Services Selection Commission",
    shortName: "UPSSSC",
    brandColor: "#475569",
    bgLight: "bg-slate-100 border-slate-200",
    textColor: "text-slate-700",
  },
  upprpb: {
    id: "upprpb",
    name: "Uttar Pradesh Police Recruitment and Promotion Board",
    shortName: "UPPRPB",
    brandColor: "#475569",
    bgLight: "bg-slate-100 border-slate-200",
    textColor: "text-slate-700",
  },
  btsc: {
    id: "btsc",
    name: "Bihar Technical Service Commission",
    shortName: "BTSC",
    brandColor: "#475569",
    bgLight: "bg-slate-100 border-slate-200",
    textColor: "text-slate-700",
  },
  mpesb: {
    id: "mpesb",
    name: "Madhya Pradesh Employees Selection Board",
    shortName: "MPESB",
    brandColor: "#475569",
    bgLight: "bg-slate-100 border-slate-200",
    textColor: "text-slate-700",
  },
};

/**
 * Badge fix (6 Dec 2026). A body's badge is chosen only when the name IS that body: its full name or an official
 * abbreviation, compared after normalising case, spacing, punctuation and "&". A state name or a generic word
 * ("Uttar Pradesh", "Bihar", "Railway") no longer claims a body's badge. Anything else gets the neutral fallback.
 */
const ORG_ALIASES: Record<keyof typeof ORG_REGISTRY, string[]> = {
  rrb: ["Railway Recruitment Boards", "Railway Recruitment Board", "RRB", "RRBs"],
  bpsc: ["Bihar Public Service Commission", "BPSC"],
  ssc: ["Staff Selection Commission", "SSC"],
  upsc: ["Union Public Service Commission", "UPSC"],
  ibps: ["Institute of Banking Personnel Selection", "IBPS"],
  sbi: ["State Bank of India", "SBI"],
  uppsc: ["Uttar Pradesh Public Service Commission", "UPPSC", "UP PSC"],
  rpsc: ["Rajasthan Public Service Commission", "RPSC"],
  mppsc: ["Madhya Pradesh Public Service Commission", "MPPSC", "MP PSC"],
  mpsc: ["Maharashtra Public Service Commission", "MPSC"],
  iaf: ["Indian Air Force", "IAF", "Air Force"],
  navy: ["Indian Navy", "Navy"],
  isro: ["Indian Space Research Organisation", "Indian Space Research Organization", "ISRO"],
  drdo: ["Defence Research and Development Organisation", "Defence Research and Development Organization", "Defence Research & Dev. Org.", "DRDO"],
  tcs: ["Tata Consultancy Services", "TCS"],
  google: ["Google India", "Google"],
  upsssc: ["Uttar Pradesh Subordinate Services Selection Commission", "UPSSSC", "UP SSSC"],
  // "UPPBPB" is the board's own Hindi-initial abbreviation (its site is uppbpb.gov.in); the records use it as their id.
  upprpb: ["Uttar Pradesh Police Recruitment and Promotion Board", "UP Police Recruitment and Promotion Board", "UPPRPB", "UPPBPB"],
  btsc: ["Bihar Technical Service Commission", "BTSC"],
  mpesb: ["Madhya Pradesh Employees Selection Board", "MP Employees Selection Board", "MPESB", "MP ESB"],
};

/**
 * Lower case; "&" read as "and"; every run of other punctuation or space becomes one space; then a run of two or
 * more single letters is joined, so a dotted abbreviation reads as the abbreviation ("U.P. P.S.C." → "uppsc",
 * "S.S.C." → "ssc"). Words of two or more letters are never joined ("UP PSC" stays "up psc").
 */
export function normalizeOrgName(name: string): string {
  const words = name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().split(" ");
  const out: string[] = [];
  let joining = false; // the last word in `out` is a run of single letters
  for (const w of words) {
    const single = /^[a-z]$/.test(w);
    if (single && joining) out[out.length - 1] += w;
    else out.push(w);
    joining = single;
  }
  return out.join(" ");
}

const ALIAS_INDEX: Map<string, OrgIdentity> = new Map(
  Object.entries(ORG_ALIASES).flatMap(([key, aliases]) => aliases.map((a) => [normalizeOrgName(a), ORG_REGISTRY[key]] as const)),
);

/**
 * The registered body a name stands for, or null. The name itself must be that body: the whole name, or the name
 * with its bracketed parts removed, must equal an alias. A bracketed part only confirms: if it names a different
 * body the result is null; it never supplies a body the main name does not ("Bihar Forest Board (BPSC)" → null).
 */
function matchRegistered(organizationName: string): OrgIdentity | null {
  const whole = ALIAS_INDEX.get(normalizeOrgName(organizationName));
  if (whole) return whole;
  const main = ALIAS_INDEX.get(normalizeOrgName(organizationName.replace(/\([^()]*\)/g, " ")));
  if (!main) return null;
  const brackets = [...organizationName.matchAll(/\(([^()]*)\)/g)].map((m) => ALIAS_INDEX.get(normalizeOrgName(m[1])));
  return brackets.every((o) => !o || o.id === main.id) ? main : null;
}

export function getOrgIdentity(organizationName: string | null | undefined): OrgIdentity {
  organizationName = typeof organizationName === "string" ? organizationName.trim() : "";
  const registered = matchRegistered(organizationName);
  if (registered) return registered;

  const words = organizationName.trim().split(/\s+/);
  const shortName = words.length >= 2 ? (words[0][0] + words[1][0]).toUpperCase() : organizationName.slice(0, 3).toUpperCase();

  return {
    id: `custom-${shortName.toLowerCase()}`,
    name: organizationName,
    shortName,
    brandColor: "#475569",
    bgLight: "bg-slate-100 border-slate-200",
    textColor: "text-slate-700",
  };
}

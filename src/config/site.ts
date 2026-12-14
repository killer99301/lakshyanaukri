// ═══════════════════════════════════════════════════════════
// LakshyaNaukri — Production Site Configuration
// ═══════════════════════════════════════════════════════════
// Domain: https://lakshyanaukri.in
// Update this file for any brand/domain changes.
// All metadata, sitemap, robots, and OG tags derive from here.
// ═══════════════════════════════════════════════════════════

export const siteConfig = {
  name: "LakshyaNaukri",
  tagline: "Your Trusted Partner for Government Jobs & Competitive Exams",
  description:
    "Recruitment information, important dates, eligibility, vacancies and application links.",
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://lakshyanaukri.in",
  ogImage: `${process.env.NEXT_PUBLIC_SITE_URL || "https://lakshyanaukri.in"}/og.jpg`,
  contact: {
    email: "shivorahq@gmail.com",
  },
  links: {
    twitter: "https://twitter.com/lakshyanaukri",
    facebook: "https://facebook.com/lakshyanaukri",
    instagram: "https://instagram.com/lakshyanaukri",
    youtube: "https://youtube.com/lakshyanaukri",
    // The public channel every published job is posted to.
    telegram: "https://t.me/LakshyaNaukri",
    // The WhatsApp channel's link. If it is ever emptied, every
    // WhatsApp button hides itself.
    whatsapp: "https://whatsapp.com/channel/0029Vb9kPt60rGiNlTiZrg3M",
  },
  // Ecosystem partner tools — these deliberately keep their original domains
  // as they are separate products in the Career Campus ecosystem
  ecosystem: {
    // LakshyaGyan (formerly "Career Campus 2") is not live yet and has no
    // domain. Leave url empty until it does: every place that shows it then
    // says "coming soon" instead of linking anywhere.
    lakshyaGyan: {
      name: "LakshyaGyan",
      description: "Preparation, study material, previous-year papers & mock tests",
      url: "",
    },
    calcInfinity: {
      name: "CalcInfinity",
      description: "Calculators for age, percentage, date & educational tools",
      url: "https://calcinfinity.com",
    },
    anantamarg: {
      name: "Anantamarg",
      description: "Auspicious timings & Muhurat for application submission & key milestones",
      url: "https://anantamarg.com",
      // Offered to someone about to fill a form, ONLY on exam and job notices
      // still open for application (components/jobs/ApplicationCompanion.tsx) — not on
      // the home page, footer or listings, which link to `url`.
      // Each item opens its own AnantaMarg page (the owner's choice, 2026-12-14).
      panchangUrl: "https://anantamarg.com/panchang",
      rahuKaalUrl: "https://anantamarg.com/panchang/rahukaal",
      // The "Muhurat" button beside Apply Online opens the Muhurat finder.
      // Its "Exam Form / Job Application" purpose went live on 2026-10-07.
      // The visitor picks that purpose on the page; AnantaMarg has no link
      // that opens with it already chosen. Set formMuhuratLive to false to
      // hide every muhurat link.
      muhuratUrl: "https://anantamarg.com/muhurat",
      formMuhuratLive: true,
    },
  },
};

export type SiteConfig = typeof siteConfig;

// ═══════════════════════════════════════════════════════════
// Discovery: which body a listing title names (D1, Nov 2026)
// ═══════════════════════════════════════════════════════════
//
// Pure. Shared by the listing Grab (importer/discover.ts) and the portal collector, so the inbox and the Grab
// recognise organisations the same way. Order, most to least certain:
//   1. a CMS organisation (its own ID, words, acronyms or a verified alias): cmsOrganisationIn (discover.ts);
//   2. the old registry's ID (detectOrgFromText), unless a common body below names the title better;
//   3. a NAME only, never an ID, for a body the title names unmistakably: a fixed list of full names and
//      acronyms, or the body's own words read straight from the title ("Allahabad High Court", "Civil Court,
//      Siwan", "Andhra University"). Nothing is matched by a name alone; it only tells the admin who recruits.
// Ambiguous acronyms are left out on purpose: NTPC (also the RRB exam), CSIR (also CSIR NET), HCL, CWC, KPSC
// (Karnataka or Kerala), plain SSB (Sashastra Seema Bal or SSB Odisha), BEL as part of other words.

// Full names and unmistakable acronyms → the name shown. Case-insensitive unless the acronym is short.
const COMMON_BODIES: Array<[RegExp, string]> = [
  // Insurance, banks, finance
  [/\bcentral\s+bank\s+of\s+india\b/i, "Central Bank of India"],
  [/\blic\s+(?:hfl|housing\s+finance)\b/i, "LIC Housing Finance Limited"],
  [/\bindian\s+bank\b/i, "Indian Bank"],
  [/(?<!central\s)\bbank\s+of\s+india\b/i, "Bank of India"], [/\bBOI\b/, "Bank of India"],
  [/\bbank\s+of\s+baroda\b/i, "Bank of Baroda"], [/\bBOB\b/, "Bank of Baroda"],
  [/\bcanara\s+bank\b/i, "Canara Bank"],
  [/\bpunjab\s+national\s+bank\b/i, "Punjab National Bank"], [/\bPNB\b/, "Punjab National Bank"],
  [/\bunion\s+bank\b/i, "Union Bank of India"],
  [/\bindian\s+overseas\s+bank\b/i, "Indian Overseas Bank"], [/\bIOB\b/, "Indian Overseas Bank"],
  [/\buco\s+bank\b/i, "UCO Bank"],
  [/\bidbi\b/i, "IDBI Bank"],
  [/\bexim\s+bank\b|\bexport[-\s]import\s+bank\b/i, "Export-Import Bank of India"],
  [/\bsidbi\b/i, "Small Industries Development Bank of India"],
  [/\bnicl\b|\bnational\s+insurance\s+company\b|\bnational\s+insurance\b/i, "National Insurance Company Limited"],
  [/\buiic\b|\bunited\s+india\s+insurance\b/i, "United India Insurance Company Limited"],
  [/\bniacl\b|\bnew\s+india\s+assurance\b/i, "The New India Assurance Co. Ltd."],
  [/\bGIC\s+Re\b|\bgeneral\s+insurance\s+corporation\b/i, "General Insurance Corporation of India"],
  // Courts
  [/\bsupreme\s+court\b/i, "Supreme Court of India"],
  // Public sector undertakings
  [/\bongc\b/i, "Oil and Natural Gas Corporation"],
  [/\bisro\b/i, "Indian Space Research Organisation"],
  [/\bdrdo\b/i, "Defence Research and Development Organisation"],
  [/\bbarc\b|\bbhabha\s+atomic\b/i, "Bhabha Atomic Research Centre"],
  [/\bbhel\b/i, "Bharat Heavy Electricals Limited"],
  [/\bbeml\b/i, "BEML Limited"],
  [/\bhal\b(?=.*\b(?:recruitment|apprentice|online|posts?)\b)|\bhindustan\s+aeronautics\b/i, "Hindustan Aeronautics Limited"],
  [/\bgail\b/i, "GAIL (India) Limited"],
  [/\biocl\b|\bindian\s+oil\b/i, "Indian Oil Corporation Limited"],
  [/\bbpcl\b|\bbharat\s+petroleum\b/i, "Bharat Petroleum Corporation Limited"],
  [/\bhpcl\b|\bhindustan\s+petroleum\b/i, "Hindustan Petroleum Corporation Limited"],
  [/\bsail\b|\bsteel\s+authority\b/i, "Steel Authority of India Limited"],
  [/\bcoal\s+india\b/i, "Coal India Limited"], [/\bCIL\b/, "Coal India Limited"],
  [/\bmoil\b/i, "MOIL Limited"],
  [/\bnmdc\b/i, "NMDC Limited"],
  [/\bnlc\b|\bneyveli\s+lignite\b/i, "NLC India Limited"],
  [/\bpgcil\b|\bpower\s+grid\s+corporation\b/i, "Power Grid Corporation of India"],
  [/\bnpcil\b/i, "Nuclear Power Corporation of India"],
  [/\bdamodar\s+valley\b/i, "Damodar Valley Corporation"], [/\bDVC\b/, "Damodar Valley Corporation"],
  [/\brites\b/i, "RITES Limited"],
  [/\bircon\b/i, "IRCON International Limited"],
  [/\birctc\b/i, "Indian Railway Catering and Tourism Corporation"],
  [/\bnsic\b|\bnational\s+small\s+industries\b/i, "National Small Industries Corporation"],
  [/\bhindustan\s+copper\b/i, "Hindustan Copper Limited"],
  [/\biffco\b/i, "Indian Farmers Fertiliser Cooperative (IFFCO)"],
  [/\bicsil\b/i, "Intelligent Communication Systems India Limited (ICSIL)"],
  [/\bgmrc\b|\bgujarat\s+metro\s+rail\b/i, "Gujarat Metro Rail Corporation"],
  // Central bodies and agencies
  [/\bnta\b|\bnational\s+testing\s+agency\b/i, "National Testing Agency"],
  [/\basrb\b|\bagricultural\s+scientists?\s+recruitment\s+board\b/i, "Agricultural Scientists Recruitment Board (ICAR)"],
  [/\bicar\b/i, "Indian Council of Agricultural Research"],
  [/\bkvs\b|\bkendriya\s+vidyalaya\b/i, "Kendriya Vidyalaya Sangathan"], [/^KV\s+[A-Z][a-z]+/, "Kendriya Vidyalaya Sangathan"],
  [/\bnvs\b|\bnavodaya\s+vidyalaya\b/i, "Navodaya Vidyalaya Samiti"],
  [/\baiims\b/i, "All India Institute of Medical Sciences"],
  [/\bbhu\b|\bbanaras\s+hindu\s+university\b/i, "Banaras Hindu University"],
  [/\bamu\b|\baligarh\s+muslim\s+university\b/i, "Aligarh Muslim University"],
  [/\bkgmu\b|\bking\s+george'?s\s+medical\s+university\b/i, "King George's Medical University"],
  [/\bdr\.?\s*rmlims\b|\bram\s+manohar\s+lohia\s+institute\b/i, "Dr. Ram Manohar Lohia Institute of Medical Sciences"],
  [/\bafms\b/i, "Armed Forces Medical Services"],
  [/\bAEES\b|\batomic\s+energy\s+education\s+society\b/i, "Atomic Energy Education Society"],
  [/\bNCPUL\b/, "National Council for Promotion of Urdu Language"],
  [/\bUoH\b|\bUniversity\s+of\s+Hyderabad\b/, "University of Hyderabad"],
  [/\bVBU\b/, "Vinoba Bhave University"],
  [/\bSGBAU\b/, "Sant Gadge Baba Amravati University"],
  [/\bHNGU\b/, "Hemchandracharya North Gujarat University"],
  [/\bRBU\b/, "Rabindra Bharati University"],
  [/\bUPUMS\b/, "Uttar Pradesh University of Medical Sciences"],
  [/\bCSJMU\b/, "Chhatrapati Shahu Ji Maharaj University"],
  [/\bCRSU\b/, "Chaudhary Ranbir Singh University"],
  [/\bMAKAUT\b/, "Maulana Abul Kalam Azad University of Technology"],
  [/\bANGRAU\b/, "Acharya N.G. Ranga Agricultural University"],
  [/\bGBPUAT\b/, "G.B. Pant University of Agriculture and Technology"],
  [/\bMPUAT\b/, "Maharana Pratap University of Agriculture and Technology"],
  [/\bCSKHPKV\b/, "CSK Himachal Pradesh Krishi Vishvavidyalaya"],
  [/\bPAJANCOA\b/, "PAJANCOA & RI, Karaikal"],
  [/\bMPMMCC\b/, "Mahamana Pandit Madan Mohan Malaviya Cancer Centre"],
  [/\bBRIC-ILS\b/, "BRIC-Institute of Life Sciences"],
  [/\bSACON\b/, "Salim Ali Centre for Ornithology and Natural History"],
  [/\bLBSH\b/, "Lal Bahadur Shastri Hospital"],
  [/\bDDU\s+Hospital\b/, "Deen Dayal Upadhyay Hospital"],
  [/\bDEPwD\b/, "Department of Empowerment of Persons with Disabilities"],
  [/\bJRHMS\b/, "Jharkhand Rural Health Mission Society"],
  [/\bTSCAB\b/, "Telangana State Co-operative Apex Bank"],
  [/\bKEA\b/, "Karnataka Examinations Authority"],
  [/\bNCRTC\b/, "National Capital Region Transport Corporation"],
  [/\bCONCOR\b/, "Container Corporation of India"],
  [/\bGSRTC\b/, "Gujarat State Road Transport Corporation"],
  // Defence and armed police
  [/\bindian\s+army\b|\barmy\s+10\s*\+\s*2\s+tes\b|\bjoin\s+indian\s+army\b/i, "Indian Army"],
  [/\bindian\s+navy\b/i, "Indian Navy"],
  [/\bindian\s+air\s*force\b|\bAFCAT\b/i, "Indian Air Force"],
  [/\bcoast\s+guard\b/i, "Indian Coast Guard"],
  [/\bassam\s+rifles\b/i, "Assam Rifles"],
  [/\bITBP\b|\bindo[-\s]tibetan\s+border\s+police\b/i, "Indo-Tibetan Border Police"],
  [/\bBSF\b|\bborder\s+security\s+force\b/i, "Border Security Force"],
  [/\bCRPF\b|\bcentral\s+reserve\s+police\b/i, "Central Reserve Police Force"],
  [/\bCISF\b|\bcentral\s+industrial\s+security\b/i, "Central Industrial Security Force"],
  // State commissions, boards and selection bodies
  [/\bupsssc\b/i, "Uttar Pradesh Subordinate Services Selection Commission"],
  [/\buppsc\b/i, "Uttar Pradesh Public Service Commission"],
  [/\bupessc\b/i, "Uttar Pradesh Education Service Selection Commission"],
  [/\bupbocw\b/i, "UP Building and Other Construction Workers Welfare Board"],
  [/\bdsssb\b/i, "Delhi Subordinate Services Selection Board"],
  // RSSB is capitals only; the full name and RSMSSB in any case (a case-flag slip missed "RSMSSB", D1 fresh sample).
  [/\brsmssb\b|\brajasthan\s+staff\s+selection\s+board\b/i, "Rajasthan Staff Selection Board"], [/\bRSSB\b/, "Rajasthan Staff Selection Board"],
  [/\brpsc\b|\brajasthan\s+public\s+service\b/i, "Rajasthan Public Service Commission"],
  [/\bukssc\b|\buksssc\b|\buttarakhand\s+subordinate\s+service/i, "Uttarakhand Subordinate Service Selection Commission"],
  [/\bukpsc\b/i, "Uttarakhand Public Service Commission"],
  [/\bhssc\b/i, "Haryana Staff Selection Commission"],
  [/\bhpsc\b/i, "Haryana Public Service Commission"],
  [/\bhprca\b/i, "Himachal Pradesh Rajya Chayan Aayog"],
  [/\bhppsc\b/i, "Himachal Pradesh Public Service Commission"],
  [/\bpsssb\b/i, "Punjab Subordinate Services Selection Board"],
  [/\bppsc\b/i, "Punjab Public Service Commission"],
  [/\bbssc\b/i, "Bihar Staff Selection Commission"],
  [/\bbceceb?\b/i, "BCECE Board, Bihar"],
  [/\bbtsc\b/i, "Bihar Technical Service Commission"],
  [/\bbihar\s+vidhan\s+sabha\b/i, "Bihar Vidhan Sabha"],
  [/\bjssc\b/i, "Jharkhand Staff Selection Commission"],
  [/\bjpsc\b/i, "Jharkhand Public Service Commission"],
  [/\bosssc\b/i, "Odisha Subordinate Staff Selection Commission"],
  [/\bossc\b/i, "Odisha Staff Selection Commission"],
  [/\bopsc\b/i, "Odisha Public Service Commission"],
  [/\bSSB\s+Odisha\b|\bstate\s+selection\s+board,?\s+odisha\b/i, "State Selection Board, Odisha"],
  [/\bwbpsc\b/i, "West Bengal Public Service Commission"],
  [/\bwbssc\b/i, "West Bengal School Service Commission"],
  [/\bappsc\b/i, "Andhra Pradesh Public Service Commission"],
  [/\btspsc\b|\btgpsc\b/i, "Telangana Public Service Commission"],
  [/\btgprb\b|\btslprb\b/i, "Telangana State Level Police Recruitment Board"],
  [/\btnpsc\b/i, "Tamil Nadu Public Service Commission"],
  [/\bkerala\s+psc\b/i, "Kerala Public Service Commission"],
  [/\bksfes\b|\bkarnataka\s+state\s+fire\b/i, "Karnataka State Fire and Emergency Services"],
  [/\bgpsc\b/i, "Gujarat Public Service Commission"],
  [/\bgsssb\b/i, "Gujarat Subordinate Service Selection Board"],
  [/\bmppsc\b/i, "Madhya Pradesh Public Service Commission"],
  [/\bmpesb\b/i, "MP Employee Selection Board"],
  [/\bcgpsc\b/i, "Chhattisgarh Public Service Commission"],
  [/\bcg\s+vyapam\b/i, "Chhattisgarh Professional Examination Board (CG Vyapam)"],
  [/\bjkssb\b/i, "Jammu and Kashmir Services Selection Board"],
  [/\bjkpsc\b/i, "Jammu and Kashmir Public Service Commission"],
  [/\bmpsc\b/i, "Maharashtra Public Service Commission"],
  [/\bnhm\s+(mp|madhya\s+pradesh)\b|\bmp\s+nhm\b/i, "National Health Mission, Madhya Pradesh"],
  [/\bnhm\s+(tn|tamil\s+nadu)\b|\btn\s+nhm\b/i, "National Health Mission, Tamil Nadu"],
];

/** A common body the title names unmistakably (a name to show, never an ID). */
export const commonBodyIn = (title: string): string | undefined => COMMON_BODIES.find(([re]) => re.test(title))?.[1];

// Bodies read straight from the title's own words, at its start (the recruiting body leads a portal title).
// Each returns the words as written; nothing is expanded, completed or guessed.
// Words that start a post or a notice, not a place: a body's place never takes them ("DHS Salem Staff Nurse").
const POST_WORDS = String.raw`(?!(?:Staff|Recruitment|Nurses?|Medical|Various|Result|Results|Admit|Time|Exam|Project|Teaching|Non|Revaluation|Road|Senior|Junior|Assistant|Online|Offline|Walkin|Answer|Merit|Hall|Final)\b)`;
const PLACE = String.raw`${POST_WORDS}[A-Z][a-z]+`;
const STRUCTURAL: Array<(lead: string) => string | undefined> = [
  // "IIT Delhi …", "IIT (ISM) Dhanbad …", "IIIT Una …", "NIT Patna …", "AIIMS Bhubaneswar …": the institute and its place.
  (t) => new RegExp(String.raw`^((?:IIT|IIIT|NIT|IIM|IISER|AIIMS)\s+(?:\(ISM\)\s+)?${PLACE})\b`).exec(t)?.[1],
  // "Allahabad High Court …", "JK High Court …", "HP High Court …", "MP High Court MPHC …"
  (t) => /^((?:[A-Z][\w.&]*\s+){1,3}High\s+Court)\b/.exec(t)?.[1],
  // "Civil Court, Siwan …", "Samastipur Civil Court …", "Mahabubnagar District Court …", "Rohini Courts, Delhi …",
  // "Principal District & Sessions Judge, Nalanda …"
  (t) => /^((?:[A-Z][a-z]+\s+)?(?:Civil|District)\s+Courts?(?:,\s*[A-Z][a-z]+)?)\b/.exec(t)?.[1]
    ?? /^([A-Z][a-z]+\s+Courts?,\s*[A-Z][a-z]+)\b/.exec(t)?.[1]
    ?? /^(Principal\s+District\s+(?:&|and)\s+Sessions\s+Judge,\s*[A-Z][a-z]+)\b/.exec(t)?.[1],
  // "Andhra University …", "Punjabi University …", "University of Kerala …", "CMP Degree College …"
  (t) => /^((?:[A-Z][\w.]*\s+){1,3}University)\b/.exec(t)?.[1] ?? /^(University\s+of\s+[A-Z][a-z]+)\b/.exec(t)?.[1] ?? /^((?:[A-Z][\w.]*\s+){1,3}College)\b/.exec(t)?.[1],
  // "DHS Madurai …", "District Health Society, Thiruvarur …", "Tiruvannamalai District Health Society …"
  (t) => { const m = new RegExp(String.raw`^DHS\s+(${PLACE})\b`).exec(t); return m ? `District Health Society, ${m[1]}` : undefined; },
  (t) => new RegExp(String.raw`^((?:[A-Z][a-z]+\s+)?District\s+Health\s+Society(?:,?\s*${PLACE})?)\b`).exec(t)?.[1],
  // "DHFWS Purulia …" (District Health & Family Welfare Samiti); "NHM Asifabad …" as written
  (t) => { const m = new RegExp(String.raw`^DHFWS\s+(${PLACE})\b`).exec(t); return m ? `District Health & Family Welfare Samiti, ${m[1]}` : undefined; },
  (t) => new RegExp(String.raw`^(NHM\s+${PLACE})\b`).exec(t)?.[1],
  // "Chief Medical Officer Shravasti …", "District Programme Officer, ICDS, Ballia …"
  (t) => /^(Chief\s+Medical\s+Officer,?\s+[A-Z][a-z]+)\b/.exec(t)?.[1] ?? /^(District\s+Programme\s+Officer,\s*ICDS,\s*[A-Z][a-z]+)\b/.exec(t)?.[1],
  // "District Social Welfare Office, Mayiladuthurai …", "District Transport Office Yadadri Bhuvanagiri …"
  (t) => new RegExp(String.raw`^(District\s+(?:[A-Z][a-z]+\s+){1,3}Office(?:,?\s*${PLACE}(?:\s+${PLACE})?)?)\b`).exec(t)?.[1],
  // "DLSA West Champaran …" (District Legal Services Authority)
  (t) => { const m = /^DLSA\s+((?:[A-Z][a-z]+\s+)?[A-Z][a-z]+)\b/.exec(t); return m ? `District Legal Services Authority, ${m[1]}` : undefined; },
  // "UP Waste Land Development Department …", "UP Van Nigam …", "Akola Janata Commercial Co-Operative Bank …"
  (t) => /^((?:UP\s+|MP\s+)?(?:[A-Z][a-z]+\s+){1,4}Department)\b/.exec(t)?.[1] ?? /^((?:UP\s+|MP\s+)?(?:[A-Z][a-z]+\s+){1,2}Nigam)\b/.exec(t)?.[1]
    ?? /^((?:[A-Z][\w.-]*\s+){1,5}Bank)\b/.exec(t)?.[1],
];
/** The body as the title's opening words name it ("Allahabad High Court"), or undefined. */
/** An institute named with its place ("IIT Delhi", "AIIMS Bhubaneswar"): read before the common bodies. */
export const instituteIn = (title: string): string | undefined => STRUCTURAL[0](title.replace(/\s+/g, " ").trim().slice(0, 120))?.trim();
export function structuralBodyIn(title: string): string | undefined {
  const lead = title.replace(/\s+/g, " ").trim().slice(0, 120);
  for (const read of STRUCTURAL) { const name = read(lead)?.trim(); if (name) return name; }
  return undefined;
}

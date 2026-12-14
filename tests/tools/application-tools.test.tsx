// Application Tools, Batch A: the photo and signature engine (reading a notice's size, units, crop and fit,
// the KB quality search), the job page's shortcuts, the /tools page and the nav item. Pure: no browser, no network.
//
//   npx tsx --tsconfig tsconfig.json tests/tools/application-tools.test.tsx

import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { suite, test, assert } from "../intelligence/suite";
import { readRequirement, toPx, targetPixels, requirementProblem, placement, chooseQuality, kbOf } from "@/lib/tools/photo-resize";
import { ApplicationCompanion } from "@/components/jobs/ApplicationCompanion";
import { JobSectionTabs, sectionOnScreen } from "@/components/jobs/JobSectionTabs";
import { EligibilityChecker } from "@/components/jobs/EligibilityChecker";
import { PhotoSignatureTool } from "@/components/tools/PhotoSignatureTool";
import ToolsPage from "@/app/(main)/tools/page";
import { MAIN_NAV_ITEMS } from "@/lib/constants";
import type { Opportunity } from "@/types";

const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ");

suite("Reading a notice's size");
test("AT01 centimetres, pixels and millimetres, as notices print them", () => {
  assert.deepEqual(readRequirement("3.5 cm × 4.5 cm, 20 KB to 50 KB"), { unit: "cm", width: 3.5, height: 4.5, minKB: 20, maxKB: 50 });
  assert.deepEqual(readRequirement("200 x 230 pixels (preferred), size of file should be between 20kb–50 kb"), { unit: "px", width: 200, height: 230, minKB: 20, maxKB: 50 });
  assert.deepEqual(readRequirement("35mm x 45mm, not more than 100 KB, 300 DPI"), { unit: "mm", width: 35, height: 45, dpi: 300, maxKB: 100 });
  assert.deepEqual(readRequirement("140 x 60 pixels, 10 KB - 20 KB"), { unit: "px", width: 140, height: 60, minKB: 10, maxKB: 20 });
  assert.deepEqual(readRequirement("Signature: under 30 KB"), { maxKB: 30 });
  assert.deepEqual(readRequirement("file size minimum 10 KB"), { minKB: 10 });
  assert.deepEqual(readRequirement("max 1 MB"), { maxKB: 1024 });
  assert.deepEqual(readRequirement("Recent colour photograph"), {}, "nothing to read: nothing invented");
});
test("AT02 units to pixels: 2.54 cm an inch, 200 DPI unless the notice gives one", () => {
  assert.equal(toPx(3.5, "cm"), 276);
  assert.equal(toPx(4.5, "cm"), 354);
  assert.equal(toPx(35, "mm", 300), 413);
  assert.equal(toPx(200, "px"), 200);
  assert.deepEqual(targetPixels({ width: 3.5, height: 4.5, unit: "cm", dpi: 200 }), { width: 276, height: 354 });
  assert.equal(targetPixels({ unit: "px", dpi: 200 }), null);
});
test("AT03 what stops a resize is said plainly", () => {
  assert.match(requirementProblem({ unit: "px", dpi: 200 }) ?? "", /width and height/);
  assert.match(requirementProblem({ width: 200, height: 230, unit: "cm", dpi: 200 }) ?? "", /Check the unit/);
  assert.match(requirementProblem({ width: 200, height: 230, unit: "px", dpi: 200, minKB: 50, maxKB: 20 }) ?? "", /minimum size is larger/);
  assert.equal(requirementProblem({ width: 200, height: 230, unit: "px", dpi: 200, minKB: 20, maxKB: 50 }), null);
});

suite("Shape and size");
test("AT04 a photo is cropped from the centre to the shape, never stretched; a signature fits inside on white", () => {
  const wide = { width: 1000, height: 500 };
  const portrait = { width: 200, height: 250 };
  const crop = placement(wide, portrait, "crop");
  assert.deepEqual([crop.sw, crop.sh, crop.sx, crop.sy], [400, 500, 300, 0], "the centre 400 × 500 of the picture");
  assert.ok(Math.abs(crop.sw / crop.sh - 200 / 250) < 1e-9, "the same shape as the target");
  const pad = placement(wide, portrait, "pad");
  assert.deepEqual([pad.sw, pad.sh, pad.dw, pad.dh, pad.dx, pad.dy], [1000, 500, 200, 100, 0, 75], "the whole picture, centred, white above and below");
});
test("AT05 the KB limit: the best quality within the maximum, in a few encodings; a limit no quality meets is reported", async () => {
  // A stand-in for the browser's encoder: the bytes grow with quality.
  let calls = 0;
  const sizeAt = async (q: number) => { calls++; return Math.round(10_000 + q * 90_000); };
  const within = await chooseQuality(sizeAt, 50 * 1024);
  assert.ok(within.fits && within.bytes <= 50 * 1024, JSON.stringify(within));
  assert.ok(within.bytes > 45 * 1024, "close to the limit, not far under it");
  assert.ok(calls <= 10, `${calls} encodings`);
  const none = await chooseQuality(async () => 5_000);
  assert.equal(none.quality, 0.92, "no limit: the usual quality");
  const tooSmall = await chooseQuality(sizeAt, 5 * 1024);
  assert.equal(tooSmall.fits, false);
  assert.equal(kbOf(51_200), 50);
});

suite("The tool page");
test("AT06 no exam's sizes are built in, nothing is uploaded, no background removal", () => {
  const src = readFileSync("src/components/tools/PhotoSignatureTool.tsx", "utf8") + readFileSync("src/lib/tools/photo-resize.ts", "utf8");
  assert.ok(!/\b(UPSC|SSC|IBPS|Banking|Railway)\b/.test(src.replace(/^\s*\/\/.*$/gm, "")), "no exam presets");
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|FormData/.test(src), "no upload");
  assert.ok(!/imgly|background-removal|removeBackground/.test(src), "no licence-restricted background removal");
  const html = text(renderToStaticMarkup(<PhotoSignatureTool initialMode="signature" />));
  assert.match(html, /Enter the size from your notice/);
  assert.match(html, /never uploaded/);
  for (const m of ["Photo", "Signature", "Handwritten declaration", "Thumb impression"]) assert.ok(html.includes(m), m);
});

suite("Job pages, /tools and the menu");
const job = (closeDate: string) => ({ type: "government", application: { openDate: "2000-01-01", closeDate } } as unknown as Opportunity);
test("AT07 an open job shows the shortcuts; a closed one does not", () => {
  const open = renderToStaticMarkup(<ApplicationCompanion job={job("2099-12-31")} />);
  assert.match(open, /data-companion-card="tools"/);
  assert.match(open, /href="\/tools\/photo-signature\?mode=photo"/);
  assert.match(open, /href="\/tools\/photo-signature\?mode=signature"/);
  assert.match(open, /href="#eligibility"/, "no age checker on this page: its criteria");
  assert.ok(!/\/tools\/pdf/.test(open), "no link to a tool not built yet");
  assert.equal(renderToStaticMarkup(<ApplicationCompanion job={job("2000-06-30")} />), "");
});
test("AT12 the age link opens the age checker itself wherever the page has one, and never an anchor that is missing", () => {
  const cases: [string, object | undefined, boolean][] = [
    ["range and cut-off date", { min: 20, max: 26, asOf: "2027-01-01" }, true],
    ["birth dates only", { bornFrom: "2001-01-02", bornTo: "2007-01-01" }, true],
    ["post by post", { postWise: [{ post: "A", max: 30, asOf: "2027-01-01" }, { post: "B" }] }, true],
    ["range without a cut-off date", { min: 18, max: 30 }, false],
    ["post by post, nothing to count from", { postWise: [{ post: "A", max: 30 }] }, false],
    ["no age limit", undefined, false],
  ];
  for (const [name, ageLimit, shown] of cases) {
    const checker = renderToStaticMarkup(<EligibilityChecker ageLimit={ageLimit as never} />);
    assert.equal(checker.includes('id="age-check"'), shown, name);
    const link = renderToStaticMarkup(<ApplicationCompanion job={{ ...job("2099-12-31"), ageLimit } as unknown as Opportunity} />);
    assert.equal(link.includes('href="#age-check"'), shown, name);
    assert.equal(link.includes('href="#eligibility"'), !shown, name);
  }
});
test("AT13 the orange section tab is the section on screen, in page order, whatever the order of the tabs", () => {
  const at = (notice: number, overview: number, age: number) =>
    sectionOnScreen([{ id: "overview", top: overview }, { id: "eligibility", top: age }, { id: "official-notification", top: notice }]);
  assert.equal(at(857, 1129, 3769), undefined, "top of the page: the first tab stays");
  assert.equal(at(100, 372, 3012), "official-notification", "its card comes before the overview");
  assert.equal(at(-200, 72, 2712), "overview");
  assert.equal(at(-2784, -2512, 128), "eligibility", "where a link to the section lands");
  assert.equal(at(-5448, -5176, -2536), "eligibility", "still inside it, at the age checker");
  const html = renderToStaticMarkup(<JobSectionTabs />);
  assert.equal((html.match(/aria-current="true"/g) ?? []).length, 1);
  assert.match(html, /aria-current="true"[^>]*>Overview</);
  const ids = [...readFileSync("src/components/jobs/JobSectionTabs.tsx", "utf8").matchAll(/\{ id: "([a-z-]+)", label/g)].map((m) => m[1]);
  const followed = readFileSync("src/components/jobs/JobSectionTabs.tsx", "utf8").match(/const SECTION_IDS = \[([\s\S]*?)\]/)![1];
  assert.equal(ids.length, 10);
  for (const id of ids) assert.ok(followed.includes(`"${id}"`), `${id} is followed`);
});
test("AT14 a section link moves the page every time and leaves a history entry Back can restore", () => {
  const src = readFileSync("src/components/jobs/ApplicationCompanion.tsx", "utf8");
  assert.match(src, /startsWith\("#"\)\) return <a href=\{href\} onClick=\{\(e\) => goToSection\(e, href\)\}/);
  const go = src.slice(src.indexOf("function goToSection"), src.indexOf("/** A link to this site"));
  assert.match(go, /if \(window\.location\.hash !== href\) window\.history\.pushState\(null, "", href\);\s+section\.scrollIntoView\(\);/);
});
test("AT10 the Application Companion: AnantaMarg on open government notices only, its existing pages only, deadline first", () => {
  const open = renderToStaticMarkup(<ApplicationCompanion job={job("2099-12-31")} />);
  const outside = [...open.matchAll(/<a[^>]*href="(https?:[^"]+)"[^>]*>(.*?)<\/a>/g)].map((m) => [text(m[2]).replace(/\s*\(opens in a new tab\)/, "").trim(), m[1]]);
  assert.deepEqual(outside, [
    ["Auspicious timings (Shubh Muhurat)", "https://anantamarg.com/muhurat"],
    ["Today's Panchang", "https://anantamarg.com/panchang"],
    ["Rahu Kaal", "https://anantamarg.com/panchang/rahukaal"],
    ["Explore AnantaMarg", "https://anantamarg.com"],
  ], "each item opens its own page");
  assert.match(text(open), /Your deadline comes first\. Never delay a required application/);
  assert.match(open, /aria-hidden="true" data-ln-pendulum/, "the pendulum is decoration");
  assert.match(open, /<button[^>]+aria-label="Pause the pendulum animation"[^>]+motion-reduce:hidden/, "endless motion can be paused; no button where it is already still");
  const upcoming = { type: "government", application: { openDate: "2099-01-01", closeDate: "2099-12-31" } } as unknown as Opportunity;
  assert.match(renderToStaticMarkup(<ApplicationCompanion job={upcoming} />), /data-companion-card="anantamarg"/, "not open yet: still about to apply");
  const intern = renderToStaticMarkup(<ApplicationCompanion job={{ type: "internship", application: { openDate: "2000-01-01", closeDate: "2099-12-31" } } as unknown as Opportunity} />);
  assert.match(intern, /data-companion-card="tools"/);
  assert.ok(!/anantamarg|#eligibility|#age-check/i.test(intern), "no muhurat or government age check on an internship");
});
test("AT11 one shared section: the old AnantaMarg line, sidebar card and Preparing to apply box are gone", () => {
  const page = readFileSync("src/app/(main)/jobs/[slug]/page.tsx", "utf8");
  const sections = readFileSync("src/components/jobs/JobDetailSections.tsx", "utf8");
  assert.equal((sections.match(/<ApplicationCompanion /g) ?? []).length, 1);
  assert.ok(!/Muhurat|PrepareToApply|ApplicationCompanion/.test(page));
  assert.ok(!/MuhuratPrompt|PrepareToApply/.test(sections));
  assert.match(page, /Similar Opportunities/);
  assert.ok(!/calcinfinity/i.test(page), "no CalcInfinity promotion in the job sidebar");
  const css = readFileSync("src/app/globals.css", "utf8");
  assert.match(css, /animation: lnPendulum 1\.8s [^;]+ infinite alternate;/, "a slow, endless swing");
  assert.match(css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)")), /\.ln-pendulum-swing \{\s*animation: none/);
});
test("AT08 /tools lists every tool; only built tools are links", () => {
  const html = renderToStaticMarkup(<ToolsPage />);
  for (const t of ["Photo &amp; Signature", "JPG to PDF", "Merge PDF", "Reduce PDF Size", "More PDF tools", "Document Checker", "Age &amp; Eligibility"]) assert.ok(html.includes(t), t);
  assert.match(html, /href="\/tools\/photo-signature"/);
  assert.match(html, /href="\/eligibility"/);
  for (const h of ["jpg-to-pdf", "merge-pdf", "reduce-pdf"]) assert.ok(html.includes(`href="/tools/${h}"`), h);
  assert.equal((html.match(/Coming soon/g) ?? []).length, 2);
});
test("AT09 the menu's Application Tools item is /tools on this site", () => {
  const item = MAIN_NAV_ITEMS.find((i) => i.title === "Application Tools");
  assert.equal(item?.href, "/tools");
  assert.ok(!MAIN_NAV_ITEMS.some((i) => /calcinfinity/.test(i.href)));
});

// Application Tools: the PDF tools (tests/tools/pdf-tools.test.tsx). No browser, no database: what needs a canvas is
// given a stand-in, and the real drawing is checked in a browser.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PDFDocument, degrees } from "pdf-lib";
import sharp from "sharp";
import { PdfTool } from "@/components/tools/PdfTool";
import { PDF_TOOLS, readLimit, sizeText } from "@/lib/tools/pdf/tools";
import { fitToKB, CancelledError, MIN_DPI, START_DPI } from "@/lib/tools/pdf/fit-to-kb";
import { imagesToPDF } from "@/lib/tools/pdf/image-to-pdf-engine";
import { mergePDFs } from "@/lib/tools/pdf/merge-engine";
import { openPdf } from "@/lib/tools/pdf/open-pdf";
import { assembleReducedPDF } from "@/lib/tools/pdf/reduce-size-engine";
import { MAX_FILE_SIZE_BYTES, validatePDFFile } from "@/lib/tools/pdf/validation";

const tests: [string, () => void | Promise<void>][] = [];
const test = (name: string, run: () => void | Promise<void>) => tests.push([name, run]);

const buffer = (b: Uint8Array) => b.slice().buffer as ArrayBuffer;
async function pdf(sizes: [number, number][]): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  sizes.forEach((s) => d.addPage(s).drawText("certificate", { x: 10, y: 10, size: 12 }));
  return d.save();
}
const jpeg = async (width: number, height: number) =>
  new Uint8Array(await sharp({ create: { width, height, channels: 3, background: "#88aacc" } }).jpeg().toBuffer());

/** Pages whose JPEG size depends on sharpness and quality, as a scan's does. */
const scan = (kbAt200: number, log: string[] = []) => ({
  draw: async (page: number, dpi: number) => ({
    encode: async (q: number) => { log.push(`${page}@${dpi}/${q}`); return new Uint8Array(Math.round(kbAt200 * 1000 * (dpi / 200) ** 2 * q)); },
    release: () => { log.push(`release ${page}`); },
  }),
  assemble: async (j: Uint8Array[]) => new Uint8Array(j.reduce((n, b) => n + b.length, 0) + 1000 + 500 * j.length),
});

test("PT01 merge keeps every page, its size and turn, in the chosen order", async () => {
  const turned = await PDFDocument.load(await pdf([[300, 400]]));
  turned.getPage(0).setRotation(degrees(90));
  const out = await openPdf(await mergePDFs([buffer(await pdf([[100, 200], [110, 210]])), buffer(await turned.save())]));
  assert.deepEqual(out.getPages().map((p) => [p.getWidth(), p.getHeight(), p.getRotation().angle]), [[100, 200, 0], [110, 210, 0], [300, 400, 90]]);
});

test("PT02 pictures fill an A4 page, sideways when wide; the picture's own shape is a page of normal size", async () => {
  const picture = async (w: number, h: number) => ({ name: "x.jpg", type: "jpeg" as const, data: await jpeg(w, h) });
  const size = async (w: number, h: number, as: "a4" | "fit") => { const p = (await openPdf(await imagesToPDF([await picture(w, h)], as))).getPage(0); return [Math.round(p.getWidth()), Math.round(p.getHeight())]; };
  assert.deepEqual(await size(600, 900, "a4"), [595, 842]);
  assert.deepEqual(await size(900, 600, "a4"), [842, 595]);
  assert.deepEqual(await size(3000, 1500, "fit"), [842, 421], "not 3,000 points: over a metre");
});

test("PT03 reduced pages keep the original page size", async () => {
  const out = await openPdf(await assembleReducedPDF([{ width: 595, height: 842, jpegData: await jpeg(1653, 2339) }]));
  assert.deepEqual([out.getPage(0).getWidth(), out.getPage(0).getHeight()], [595, 842]);
});

test("PT04 the KB limit is met for every page count and limit tried, and is not wasted", async () => {
  for (const pageCount of [1, 3, 12, 40]) for (const kb of [200, 500, 1000, 2000]) {
    const r = await fitToKB({ pageCount, maxBytes: kb * 1000, ...scan(400) });
    const smallest = pageCount * 400_000 * (MIN_DPI / 200) ** 2 * 0.38 + 1500 + 700 * pageCount;
    if (smallest > kb * 1000) { assert.equal(r.fits, false, `${pageCount} pages in ${kb} KB cannot fit`); continue; }
    assert.ok(r.fits && r.bytes.length <= kb * 1000, `${pageCount} pages, ${kb} KB: ${r.bytes.length}`);
    if (r.dpi < START_DPI) assert.ok(r.bytes.length > kb * 1000 * 0.6, `${pageCount} pages, ${kb} KB: only ${r.bytes.length}`);
  }
});

test("PT05 no limit: one clear pass. A limit easily met: the best quality. An impossible one: the smallest file, and it says so", async () => {
  const log: string[] = [];
  const free = await fitToKB({ pageCount: 2, ...scan(300, log) });
  assert.deepEqual([free.fits, free.dpi, free.quality, log.filter((l) => l.includes("@")).length], [true, 200, 0.88, 2]);
  const easy = await fitToKB({ pageCount: 2, maxBytes: 5_000_000, ...scan(300) });
  assert.deepEqual([easy.dpi, easy.quality], [200, 0.88]);
  const never = await fitToKB({ pageCount: 30, maxBytes: 20_000, ...scan(900) });
  assert.deepEqual([never.fits, never.dpi], [false, MIN_DPI]);
  assert.ok(never.bytes.length > 20_000);
});

test("PT06 every drawn page is released, and Stop stops", async () => {
  const log: string[] = [];
  await fitToKB({ pageCount: 5, maxBytes: 300_000, ...scan(500, log) });
  const drawnPages = log.filter((l, i) => l.includes("@") && !(log[i - 1] ?? "").includes("@")).length;
  assert.equal(log.filter((l) => l.startsWith("release")).length, drawnPages);
  let done = 0;
  await assert.rejects(fitToKB({ pageCount: 9, ...scan(100), onProgress: (d) => { done = d; }, cancelled: () => done >= 3 }), CancelledError);
  assert.equal(done, 3);
});

test("PT07 files are known by their contents: wrong, empty, too large, damaged and locked ones are named", async () => {
  const head = (s: string) => new TextEncoder().encode(s);
  assert.deepEqual(validatePDFFile(10, head("%PDF-1.7")), { ok: true });
  assert.deepEqual(validatePDFFile(10, head("\r\n\r\n%PDF-1.7")), { ok: true }, "a few stray bytes first");
  const why = (size: number, h: string) => { const r = validatePDFFile(size, head(h)); return r.ok ? "ok" : r.error; };
  assert.deepEqual([why(10, "\x89PNG"), why(0, ""), why(MAX_FILE_SIZE_BYTES + 1, "%PDF-")], ["not-pdf", "empty", "too-large"]);
  await assert.rejects(openPdf(head("%PDF-1.7 and then nothing useful")), /could not read this PDF/i);
  await assert.rejects(openPdf(new Uint8Array(readFileSync("tests/tools/fixtures/locked.pdf"))), /locked with a password/);
});

test("PT08 limits as typed, and sizes as shown", () => {
  assert.deepEqual(["", " 500 ", "1024", "9", "abc", "-5", "1e9"].map(readLimit), [undefined, 500, 1024, null, null, null, null]);
  assert.deepEqual([512, 5_222, 319_488, 1_468_006].map(sizeText), ["0.5 KB", "5.1 KB", "312 KB", "1.4 MB"]);
});

test("PT09 each page says the files stay on the device; Reduce warns that text is lost", () => {
  for (const t of PDF_TOOLS) {
    const html = renderToStaticMarkup(<PdfTool tool={t.id} />);
    assert.match(html, /never uploaded/, t.id);
    assert.match(html, /Maximum size in KB/, t.id);
    assert.equal(/can no longer be selected/.test(html), t.id !== "jpg-to-pdf", t.id);
  }
});

test("PT10 nothing sends a file anywhere, and CalcInfinity is not needed", () => {
  const files = [...readdirSync("src/lib/tools/pdf").map((f) => join("src/lib/tools/pdf", f)), "src/components/tools/PdfTool.tsx", "src/components/tools/PdfToolPage.tsx"];
  const code = files.map((f) => readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "")).join("\n");
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|FormData|WebSocket|https?:\/\//.test(code));
  assert.ok(!/calcinfinity/i.test(code));
});

test("PT11 pdf.js's own files on this site are the installed version's", () => {
  for (const n of ["pdf.min.mjs", "pdf.worker.min.mjs"]) assert.ok(readFileSync(`public/pdfjs/${n}`).equals(readFileSync(`node_modules/pdfjs-dist/legacy/build/${n}`)), `${n}: copy it again after updating pdfjs-dist`);
  for (const dir of ["wasm", "standard_fonts", "cmaps", "iccs"]) {
    const names = readdirSync(`node_modules/pdfjs-dist/${dir}`).sort();
    assert.deepEqual(readdirSync(`public/pdfjs/${dir}`).sort(), names, dir);
    for (const n of names) if (!/LICENSE|\.js$/.test(n)) assert.ok(readFileSync(`public/pdfjs/${dir}/${n}`).equals(readFileSync(`node_modules/pdfjs-dist/${dir}/${n}`)), `${dir}/${n}: copy it again after updating pdfjs-dist`);
  }
});

async function main() {
  let failed = 0;
  for (const [name, run] of tests) {
    try { await run(); console.log(`  ✅  ${name}`); } catch (e) { failed++; console.log(`  ❌  ${name}\n      ${e instanceof Error ? e.message : e}`); }
  }
  console.log(failed ? `❌  ${failed} test(s) failed` : `✅  ${tests.length}/${tests.length} tests passed`);
  if (failed) process.exit(1);
}
void main();

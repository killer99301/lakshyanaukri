// Application Tools: the parts that need a browser. Files are read, drawn and saved on the visitor's own device; nothing
// here sends them anywhere. pdf.js is loaded only when a PDF has to be drawn.

import { imagesToPDF } from "./image-to-pdf-engine";
import { mergePDFs } from "./merge-engine";
import { openPdf } from "./open-pdf";
import { assembleReducedPDF } from "./reduce-size-engine";
import { fitToKB, type DrawnPage, type FitResult } from "./fit-to-kb";
import { PDFLoadError, type PageDimensions, type PageSize } from "./types";
import { validatePDFFile } from "./validation";

/** Phones refuse canvases much larger than this (iPhone: 16.7 million pixels). */
const MAX_PIXELS = 12_000_000;

export interface MadePdf {
  blob: Blob;
  pages: number;
  /** null: no limit was asked for. */
  fits: boolean | null;
  /** The pages became pictures, so their text can no longer be selected. */
  pictures: boolean;
  /** Set when pages were drawn again: low values mean the visitor should check that it is readable. */
  drawnAt?: { dpi: number; quality: number };
}

interface Options {
  maxKB?: number;
  onProgress?: (done: number, total: number, attempt: number) => void;
  cancelled?: () => boolean;
}

/** Portals count a KB as 1,024 bytes or as 1,000. New files are made to fit both. */
const aimFor = (maxKB: number) => Math.floor(maxKB * 1000);
const within = (bytes: number, maxKB: number) => bytes <= maxKB * 1024;

const pdfBlob = (bytes: Uint8Array) => new Blob([bytes as BlobPart], { type: "application/pdf" });

async function canvasJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
  if (!blob) throw new Error("This device ran out of memory. Try fewer pages or a smaller file.");
  return new Uint8Array(await blob.arrayBuffer());
}

function whiteCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This device ran out of memory. Try fewer pages or a smaller file.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

const drawn = (canvas: HTMLCanvasElement): DrawnPage => ({
  encode: (quality) => canvasJpeg(canvas, quality),
  release: () => { canvas.width = 0; canvas.height = 0; },
});

/** Reads a chosen PDF: its bytes and page count, or an error that says what is wrong with it. */
export async function readPdfFile(file: File): Promise<{ bytes: Uint8Array; pages: number }> {
  const check = validatePDFFile(file.size, new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
  if (!check.ok) throw new Error(check.message);
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { bytes, pages: (await openPdf(bytes)).getPageCount() };
}

/** Opens a PDF for drawing, with a worker of its own that is closed when the work is done. */
async function withPdfJs<T>(bytes: Uint8Array, work: (doc: import("pdfjs-dist").PDFDocumentProxy) => Promise<T>): Promise<T> {
  // pdf.js, its worker, picture decoders and fonts are files of this site (public/pdfjs), copied from the installed
  // version: a test compares them. It is the "legacy" build, for older phones, and is loaded as it is, not bundled.
  const library = "/pdfjs/pdf.min.mjs";
  const pdfjs: typeof import("pdfjs-dist") = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ library);
  const port = new Worker("/pdfjs/pdf.worker.min.mjs", { type: "module" });
  const worker = new pdfjs.PDFWorker({ port: port as never });
  // pdf.js keeps the bytes it is given, so it gets a copy.
  const task = pdfjs.getDocument({
    data: bytes.slice(), worker,
    wasmUrl: "/pdfjs/wasm/", standardFontDataUrl: "/pdfjs/standard_fonts/", cMapUrl: "/pdfjs/cmaps/", cMapPacked: true, iccUrl: "/pdfjs/iccs/",
  });
  try {
    return await work(await task.promise);
  } catch (e) {
    if (e instanceof Error && /^(InvalidPDF|FormatError|UnknownError)/.test(e.name)) throw new PDFLoadError();
    throw e;
  } finally {
    await task.destroy().catch(() => {});
    worker.destroy();
    port.terminate();
  }
}

/** Brings a PDF under a KB limit. Its text is kept whenever that is enough; otherwise its pages become pictures. */
export async function reducePdf(bytes: Uint8Array, options: Options & { maxKB: number }): Promise<MadePdf> {
  const { maxKB } = options;
  const doc = await openPdf(bytes);
  const pages = doc.getPageCount();
  if (within(bytes.length, maxKB)) return { blob: pdfBlob(bytes), pages, fits: true, pictures: false };

  // Packing the same contents more tightly changes nothing a reader can see.
  const packed = await doc.save({ useObjectStreams: true });
  if (packed.length <= aimFor(maxKB)) return { blob: pdfBlob(packed), pages, fits: true, pictures: false };

  const made = await withPdfJs(bytes, async (pdf) => {
    const sizes: PageDimensions[] = [];
    const result = await fitToKB({
      pageCount: pdf.numPages,
      maxBytes: aimFor(maxKB),
      onProgress: options.onProgress,
      cancelled: options.cancelled,
      draw: async (i, dpi) => {
        const page = await pdf.getPage(i + 1);
        const size = page.getViewport({ scale: 1 });
        sizes[i] = { width: size.width, height: size.height };
        const scale = Math.min(dpi / 72, Math.sqrt(MAX_PIXELS / (size.width * size.height)));
        const viewport = page.getViewport({ scale });
        const { canvas, ctx } = whiteCanvas(viewport.width, viewport.height);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        page.cleanup();
        return drawn(canvas);
      },
      assemble: (jpegs) => assembleReducedPDF(jpegs.map((jpegData, i) => ({ ...sizes[i], jpegData }))),
    });
    return result;
  });
  // A long PDF of plain text is smaller than any pictures of it: then the file is handed back with its text.
  const kept = packed.length < bytes.length ? packed : bytes;
  if (!made.fits && made.bytes.length >= kept.length) return { blob: pdfBlob(kept), pages, fits: false, pictures: false };
  return finish(made, pages, maxKB);
}

function finish(made: FitResult, pages: number, maxKB?: number): MadePdf {
  return {
    blob: pdfBlob(made.bytes), pages, pictures: true,
    fits: maxKB == null ? null : within(made.bytes.length, maxKB),
    drawnAt: { dpi: made.dpi, quality: made.quality },
  };
}

/** Joins PDFs in the given order, and brings the result under a limit when one is asked for. */
export async function mergePdfFiles(files: Uint8Array[], options: Options): Promise<MadePdf> {
  const merged = await mergePDFs(files.map((f) => f.slice().buffer));
  if (options.maxKB != null) return reducePdf(merged, { ...options, maxKB: options.maxKB });
  return { blob: pdfBlob(merged), pages: (await openPdf(merged)).getPageCount(), fits: null, pictures: false };
}

/** Opens a picture the visitor chose. The browser turns it the way the phone held it. */
export async function readPicture(file: File): Promise<HTMLImageElement> {
  if (file.size === 0) throw new Error("This file is empty.");
  const url = URL.createObjectURL(file);
  try {
    const img = new window.Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("no size");
    return img;
  } catch {
    throw new Error("This picture could not be opened. Use a JPG, PNG or WebP picture.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Puts pictures into one PDF, a page each. `turns` are quarter turns to the right. */
export async function picturesToPdf(pictures: { file: File; turns: number }[], pageSize: PageSize, options: Options): Promise<MadePdf> {
  const A4 = { short: 595.28, long: 841.89 };
  const made = await fitToKB({
    pageCount: pictures.length,
    maxBytes: options.maxKB == null ? undefined : aimFor(options.maxKB),
    onProgress: options.onProgress,
    cancelled: options.cancelled,
    draw: async (i, dpi) => {
      const { file, turns } = pictures[i];
      const img = await readPicture(file);
      const sideways = turns % 2 === 1;
      const w = sideways ? img.naturalHeight : img.naturalWidth;
      const h = sideways ? img.naturalWidth : img.naturalHeight;
      // As sharp as `dpi` on the page it will fill, and never larger than the picture itself.
      const scale = Math.min(1, ((A4.long / 72) * dpi) / Math.max(w, h), Math.sqrt(MAX_PIXELS / (w * h)));
      const { canvas, ctx } = whiteCanvas(w * scale, h * scale);
      ctx.imageSmoothingQuality = "high";
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((turns * Math.PI) / 2);
      const [dw, dh] = sideways ? [canvas.height, canvas.width] : [canvas.width, canvas.height];
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      return drawn(canvas);
    },
    assemble: (jpegs) => imagesToPDF(jpegs.map((data, i) => ({ name: pictures[i].file.name, data, type: "jpeg" as const })), pageSize),
  });
  return { ...finish(made, pictures.length, options.maxKB), pictures: false };
}

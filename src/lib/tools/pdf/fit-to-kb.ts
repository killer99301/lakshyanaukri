// Application Tools: brings a PDF made of page pictures under a KB limit. New for LakshyaNaukri (CalcInfinity has three
// fixed levels and no limit). Application forms give a maximum, such as 500 KB, so the clearest result under it is kept:
// fewer dots per inch only when the lowest acceptable picture quality is still too large.

/** One page drawn at some sharpness. `encode` gives its JPEG at a quality. */
export interface DrawnPage {
  encode: (quality: number) => Promise<Uint8Array>;
  release: () => void;
}

export interface FitJob {
  pageCount: number;
  /** Page numbers start at 0. */
  draw: (page: number, dpi: number) => Promise<DrawnPage>;
  /** Puts the pages, in order, into a PDF. */
  assemble: (jpegs: Uint8Array[]) => Promise<Uint8Array>;
  /** Largest file allowed, in bytes. None: the usual clear quality. */
  maxBytes?: number;
  onProgress?: (done: number, total: number, attempt: number) => void;
  cancelled?: () => boolean;
}

export interface FitResult {
  bytes: Uint8Array;
  /** false: the limit could not be met; `bytes` is the smallest file that could be made. */
  fits: boolean;
  dpi: number;
  quality: number;
}

export class CancelledError extends Error {
  constructor() { super("Stopped."); this.name = "CancelledError"; }
}

export const START_DPI = 200;
export const MIN_DPI = 72;
/** Best first. Below the last one, printed text breaks up. */
export const QUALITIES = [0.88, 0.78, 0.68, 0.58, 0.48, 0.38];
const LOWEST = QUALITIES[QUALITIES.length - 1];

/** What the PDF adds around its pictures, roughly. */
const wrapping = (pages: number) => 1500 + pages * 700;

export async function fitToKB(job: FitJob): Promise<FitResult> {
  const { pageCount, maxBytes } = job;
  const stop = () => { if (job.cancelled?.()) throw new CancelledError(); };

  if (maxBytes == null) {
    const jpegs: Uint8Array[] = [];
    for (let i = 0; i < pageCount; i++) {
      stop();
      const page = await job.draw(i, START_DPI);
      try { jpegs.push(await page.encode(QUALITIES[0])); } finally { page.release(); }
      job.onProgress?.(i + 1, pageCount, 1);
    }
    return { bytes: await job.assemble(jpegs), fits: true, dpi: START_DPI, quality: QUALITIES[0] };
  }

  const budget = Math.max(0, maxBytes - wrapping(pageCount));
  let dpi = START_DPI;
  for (let attempt = 1; ; attempt++) {
    const last = dpi <= MIN_DPI;
    const tries = QUALITIES.map((quality) => ({ quality, jpegs: [] as Uint8Array[], total: 0, open: true }));
    const lowest = tries[tries.length - 1];
    let seen = 0;
    for (let i = 0; i < pageCount; i++) {
      stop();
      const page = await job.draw(i, dpi);
      try {
        // The smallest picture first: if even those are too large, the rest of this attempt is wasted work.
        for (const t of [...tries].reverse()) {
          if (!t.open) continue;
          const jpeg = await page.encode(t.quality);
          t.total += jpeg.length;
          t.jpegs.push(jpeg);
          if (t.total > budget && !(last && t === lowest)) { t.open = false; t.jpegs = []; }
        }
      } finally { page.release(); }
      seen = i + 1;
      job.onProgress?.(seen, pageCount, attempt);
      if (!lowest.open) break;
    }

    for (const t of tries) {
      if (!t.open || t.jpegs.length !== pageCount) continue;
      const bytes = await job.assemble(t.jpegs);
      const fits = bytes.length <= maxBytes;
      if (fits || (last && t.quality === LOWEST)) return { bytes, fits, dpi, quality: t.quality };
    }

    // Fewer dots: a picture's size goes roughly with its area, so with the square of the dots per inch.
    const expected = (lowest.total / seen) * pageCount;
    const ratio = expected > 0 ? Math.sqrt(budget / expected) : 1;
    dpi = Math.max(MIN_DPI, Math.floor(dpi * Math.min(0.9, ratio)));
  }
}

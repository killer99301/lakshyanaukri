// Application Tools: moved from CalcInfinity (src/lib/pdf/reduce-size-engine.ts), which is the owner's own code.
// LakshyaNaukri keeps its own copy. Only the page assembly is used, unchanged. Give it page sizes in points, not pixels:
// CalcInfinity passed pixels, which made every page larger than the original.

import { PDFDocument } from "pdf-lib"
import type { RenderedPageImage } from "./types"

// Build the output PDF from already-rendered JPEG pages.
// The browser UI layer is responsible for rendering each page to JPEG using
// PDF.js and the Canvas API. The engine only handles assembly.
//
// `pages` must be in output order (index 0 = first page of output PDF).
export async function assembleReducedPDF(
  pages: RenderedPageImage[],
): Promise<Uint8Array> {
  if (pages.length === 0) {
    throw new Error("Cannot assemble a PDF with no pages.")
  }

  const out = await PDFDocument.create()

  for (const { width, height, jpegData } of pages) {
    const embedded = await out.embedJpg(jpegData)
    const page = out.addPage([width, height])
    page.drawImage(embedded, { x: 0, y: 0, width, height })
  }

  return out.save()
}

// Application Tools: moved from CalcInfinity (src/lib/pdf/merge-engine.ts), which is the owner's own code.
// LakshyaNaukri keeps its own copy. Unchanged.

import { PDFDocument } from "pdf-lib"
import { PDFLoadError } from "./types"

// Merge multiple PDF ArrayBuffers into one PDF in the given order.
// Returns the merged PDF as a Uint8Array.
// Throws PDFLoadError if any buffer cannot be parsed.
export async function mergePDFs(buffers: ArrayBuffer[]): Promise<Uint8Array> {
  if (buffers.length < 2) {
    throw new Error("Merge requires at least 2 PDF files.")
  }

  const out = await PDFDocument.create()

  for (let i = 0; i < buffers.length; i++) {
    let src: PDFDocument
    try {
      src = await PDFDocument.load(buffers[i], {
        throwOnInvalidObject: false,
        updateMetadata: false,
      })
    } catch {
      throw new PDFLoadError(`File ${i + 1} could not be read.`)
    }

    const pageCount = src.getPageCount()
    if (pageCount === 0) continue  // skip empty PDFs in a merge

    const indices = Array.from({ length: pageCount }, (_, idx) => idx)
    const copied = await out.copyPages(src, indices)
    for (const page of copied) out.addPage(page)
  }

  if (out.getPageCount() === 0) {
    throw new Error("All provided PDFs are empty — nothing to merge.")
  }

  return out.save()
}

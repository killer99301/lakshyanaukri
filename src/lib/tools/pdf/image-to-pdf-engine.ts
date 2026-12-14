// Application Tools: moved from CalcInfinity (src/lib/pdf/image-to-pdf-engine.ts), which is the owner's own code.
// LakshyaNaukri keeps its own copy. Changed: a wide picture gets a sideways page, and
// "fit" gives a page of normal size (one point a pixel made pages over a metre long).

import { PDFDocument } from "pdf-lib"
import type { ImageInput, PageSize } from "./types"

// Standard page sizes in PDF points (1 point = 1/72 inch).
const PAGE_SIZES: Record<Exclude<PageSize, "fit">, [number, number]> = {
  a4:     [595.28, 841.89],   // A4 portrait
  letter: [612.00, 792.00],   // US Letter portrait
}

// Convert one or more images (JPEG/PNG) into a PDF.
// Each image becomes one page in the output.
// `pageSize`:
//   "fit"    — the page has the picture's shape; its longer side is as long as A4's
//   "a4"     — image is scaled to fit within A4, centered
//   "letter" — image is scaled to fit within US Letter, centered
// A wide picture gets its page turned sideways, so it fills the sheet.
export async function imagesToPDF(
  images: ImageInput[],
  pageSize: PageSize = "fit",
): Promise<Uint8Array> {
  if (images.length === 0) {
    throw new Error("At least one image is required.")
  }

  const out = await PDFDocument.create()

  for (const { data, type } of images) {
    const embedded =
      type === "jpeg"
        ? await out.embedJpg(data)
        : await out.embedPng(data)

    const { width: imgW, height: imgH } = embedded

    if (pageSize === "fit") {
      const scale = PAGE_SIZES.a4[1] / Math.max(imgW, imgH)
      const page = out.addPage([imgW * scale, imgH * scale])
      page.drawImage(embedded, { x: 0, y: 0, width: imgW * scale, height: imgH * scale })
    } else {
      const [short, long] = PAGE_SIZES[pageSize]
      const [pageW, pageH] = imgW > imgH ? [long, short] : [short, long]
      const { x, y, width, height } = fitInside(imgW, imgH, pageW, pageH)
      const page = out.addPage([pageW, pageH])
      page.drawImage(embedded, { x, y, width, height })
    }
  }

  return out.save()
}

// Scale (imgW × imgH) to fit within (boxW × boxH), centered, preserving aspect ratio.
function fitInside(
  imgW: number,
  imgH: number,
  boxW: number,
  boxH: number,
): { x: number; y: number; width: number; height: number } {
  const scale = Math.min(boxW / imgW, boxH / imgH)
  const width  = imgW * scale
  const height = imgH * scale
  const x = (boxW - width)  / 2
  const y = (boxH - height) / 2
  return { x, y, width, height }
}

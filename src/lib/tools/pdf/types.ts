// Application Tools: moved from CalcInfinity (src/lib/pdf/types.ts), which is the owner's own code.
// LakshyaNaukri keeps its own copy. Only the types used here.

export type PageSize = "fit" | "a4" | "letter"

export interface PageDimensions {
  width: number   // in PDF points (1/72 inch)
  height: number
}

export type ValidationResult =
  | { ok: true }
  | { ok: false; error: "not-pdf" | "too-large" | "empty"; message: string }

// One entry per output page, in order. Width and height are the page's size in points.
export interface RenderedPageImage {
  width: number
  height: number
  jpegData: Uint8Array
}

export interface ImageInput {
  name: string
  data: Uint8Array
  type: "jpeg" | "png"
}

export class PDFEncryptedError extends Error {
  constructor() {
    super("This PDF is locked with a password. Save an unlocked copy first, then choose that copy.")
    this.name = "PDFEncryptedError"
  }
}

export class PDFLoadError extends Error {
  constructor(detail?: string) {
    super(detail ?? "Could not read this PDF. It may be corrupt or incomplete.")
    this.name = "PDFLoadError"
  }
}

export class PDFEmptyError extends Error {
  constructor() {
    super("This PDF has no pages.")
    this.name = "PDFEmptyError"
  }
}

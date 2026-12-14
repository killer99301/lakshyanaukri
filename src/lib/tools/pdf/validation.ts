// Application Tools: moved from CalcInfinity (src/lib/pdf/validation.ts), which is the owner's own code.
// LakshyaNaukri keeps its own copy. Changed: the file is recognised by its contents, not its
// name (Android often gives a name with no ending), and the limit is 50 MB, for phones.

import type { ValidationResult } from "./types"

export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024

const PDF_MAGIC = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]) // %PDF-

/** `head` is the start of the file: 1,024 bytes, as some PDFs have a few stray bytes before the header. */
export function validatePDFFile(size: number, head: Uint8Array): ValidationResult {
  if (size === 0) return { ok: false, error: "empty", message: "This file is empty." }
  if (size > MAX_FILE_SIZE_BYTES) {
    return { ok: false, error: "too-large", message: `This file is too large (${(size / 1024 / 1024).toFixed(1)} MB). The limit is 50 MB.` }
  }
  if (!hasPDFMagic(head)) return { ok: false, error: "not-pdf", message: "This is not a PDF file." }
  return { ok: true }
}

function hasPDFMagic(bytes: Uint8Array): boolean {
  for (let at = 0; at + PDF_MAGIC.length <= Math.min(bytes.length, 1024); at++) {
    if (PDF_MAGIC.every((b, i) => bytes[at + i] === b)) return true
  }
  return false
}

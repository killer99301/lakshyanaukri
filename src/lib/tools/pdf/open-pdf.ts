// Application Tools: opens a PDF to count its pages and measure them. The way a locked file is recognised is CalcInfinity's
// (src/lib/pdf/session.ts).

import { PDFDocument } from "pdf-lib";
import { PDFEmptyError, PDFEncryptedError, PDFLoadError } from "./types";

export async function openPdf(bytes: ArrayBuffer | Uint8Array): Promise<PDFDocument> {
  let doc: PDFDocument;
  let pages: number;
  try {
    doc = await PDFDocument.load(bytes, { throwOnInvalidObject: false, updateMetadata: false });
    pages = doc.getPageCount();
  } catch (e) {
    if (/encrypt|password|decrypt/i.test(e instanceof Error ? e.message : String(e))) throw new PDFEncryptedError();
    throw new PDFLoadError();
  }
  if (pages === 0) throw new PDFEmptyError();
  return doc;
}

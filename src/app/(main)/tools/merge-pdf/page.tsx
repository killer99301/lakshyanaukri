import { PdfToolPage, pdfToolMetadata } from "@/components/tools/PdfToolPage";

export const metadata = pdfToolMetadata("merge-pdf");

export default function Page() {
  return <PdfToolPage id="merge-pdf" />;
}

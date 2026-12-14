import { PdfToolPage, pdfToolMetadata } from "@/components/tools/PdfToolPage";

export const metadata = pdfToolMetadata("reduce-pdf");

export default function Page() {
  return <PdfToolPage id="reduce-pdf" />;
}

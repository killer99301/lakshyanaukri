import { PdfToolPage, pdfToolMetadata } from "@/components/tools/PdfToolPage";

export const metadata = pdfToolMetadata("jpg-to-pdf");

export default function Page() {
  return <PdfToolPage id="jpg-to-pdf" />;
}

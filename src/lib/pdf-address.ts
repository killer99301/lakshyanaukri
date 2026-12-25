/**
 * Whether an address opens a PDF, as far as the address shows: ".pdf" at the end of a file name, also when more
 * follows it (".pdf?t=…", ".pdf/examsDocuments" on the railway sites) or it is named in the query ("?file=x.pdf").
 * A PDF served without its name in the address is not recognised, and is then never called one.
 */
export function isPdfAddress(url: string | null | undefined): boolean {
  if (!url) return false;
  let text = url;
  try { text = decodeURIComponent(url); } catch { /* a stray % sign: read it as it is */ }
  return /\.pdf(?=$|[/?#&])/i.test(text);
}

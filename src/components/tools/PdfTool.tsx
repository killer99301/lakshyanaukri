"use client";

// Application Tools: JPG to PDF, Merge PDF and Reduce PDF Size, one component for the three. Everything happens in this
// browser: the files are never uploaded. The KB limit is the one the visitor's own form gives.

import React, { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Download, ExternalLink, FileText, FileUp, RotateCw, ShieldCheck, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { readLimit, sizeText, type PdfToolId } from "@/lib/tools/pdf/tools";
import type { MadePdf } from "@/lib/tools/pdf/browser";
import type { PageSize } from "@/lib/tools/pdf/types";

const COPY: Record<PdfToolId, { choose: string; accept: string; kinds: string; many: boolean; min: number; run: string; busy: string; done: string; file: string }> = {
  "jpg-to-pdf": { choose: "Choose your pictures", accept: "image/*", kinds: "JPG, PNG or WebP. Phone photos are fine.", many: true, min: 1, run: "Make PDF", busy: "Making your PDF…", done: "Your PDF is ready", file: "documents.pdf" },
  "merge-pdf": { choose: "Choose your PDFs", accept: "application/pdf,.pdf", kinds: "Two or more PDF files, up to 50 MB each.", many: true, min: 2, run: "Merge PDFs", busy: "Merging…", done: "Your merged PDF is ready", file: "merged.pdf" },
  "reduce-pdf": { choose: "Choose your PDF", accept: "application/pdf,.pdf", kinds: "One PDF file, up to 50 MB.", many: false, min: 1, run: "Reduce size", busy: "Reducing…", done: "Your PDF is ready", file: "reduced.pdf" },
};
const MAX_FILES = 30;
const LIMITS = [100, 200, 300, 500, 1024, 2048];

interface Item { key: number; file: File; pages?: number; bytes?: Uint8Array; url?: string; turns: number }
type Made = MadePdf & { url: string; name: string; before: number };

const field = "w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#FED7AA] focus:border-[#EA580C]";
const iconButton = "grid h-10 w-10 place-items-center rounded-xl text-[#475569] hover:bg-[#FFF7ED] hover:text-[#C2410C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] disabled:opacity-30 disabled:pointer-events-none cursor-pointer";
const messageOf = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export function PdfTool({ tool }: { tool: PdfToolId }) {
  const id = useId();
  const copy = COPY[tool];
  const pictures = tool === "jpg-to-pdf";
  const [items, setItems] = useState<Item[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [limit, setLimit] = useState("");
  const [pageSize, setPageSize] = useState<PageSize>("a4");
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; attempt: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const result = useRef<HTMLElement>(null);
  const stop = useRef(false);
  const nextKey = useRef(1);
  const urls = useRef(new Set<string>());

  // Object URLs are released when the page closes; a result's when it is replaced.
  useEffect(() => {
    const open = urls.current;
    return () => { stop.current = true; open.forEach((u) => URL.revokeObjectURL(u)); };
  }, []);
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);
  useEffect(() => { if (made) result.current?.focus(); }, [made]);

  const busy = progress !== null;
  const maxKB = readLimit(limit);
  const total = items.reduce((n, i) => n + i.file.size, 0);
  const needs = items.length < copy.min
    ? (tool === "merge-pdf" && items.length === 1 ? "Add at least one more PDF." : `${copy.choose}.`)
    : maxKB === null ? "Enter the maximum size as a number of KB, 10 or more."
      : tool === "reduce-pdf" && maxKB === undefined ? "Enter the maximum size your form accepts." : null;

  const changed = () => { setMade(null); setError(null); };

  const add = async (list: FileList | File[] | null) => {
    const files = [...(list ?? [])];
    if (input.current) input.current.value = "";
    if (!files.length || busy) return;
    changed();
    setReading(true);
    const bad: string[] = [];
    const good: Item[] = [];
    const { readPdfFile, readPicture } = await import("@/lib/tools/pdf/browser");
    const room = copy.many ? MAX_FILES - items.length : 1;
    if (files.length > room) bad.push(copy.many ? `Only ${MAX_FILES} files at a time: the rest were left out.` : "One PDF at a time: only the first was taken.");
    for (const file of files.slice(0, Math.max(0, room))) {
      try {
        const item: Item = { key: nextKey.current++, file, turns: 0 };
        if (pictures) {
          await readPicture(file);
          item.url = URL.createObjectURL(file);
          urls.current.add(item.url);
        } else {
          const { bytes, pages } = await readPdfFile(file);
          item.bytes = bytes;
          item.pages = pages;
        }
        good.push(item);
      } catch (e) {
        bad.push(`${file.name}: ${messageOf(e, "this file could not be opened.")}`);
      }
    }
    // A file that cannot be used never removes the ones already chosen.
    setItems((now) => (copy.many ? [...now, ...good] : good.length ? good : now));
    setProblems(bad);
    setReading(false);
  };

  const remove = (key: number) => {
    const gone = items.find((i) => i.key === key);
    if (gone?.url) { URL.revokeObjectURL(gone.url); urls.current.delete(gone.url); }
    changed();
    setItems(items.filter((i) => i.key !== key));
  };
  const move = (at: number, by: number) => {
    changed();
    const next = [...items];
    const [one] = next.splice(at, 1);
    next.splice(at + by, 0, one);
    setItems(next);
  };
  const turn = (key: number) => { changed(); setItems(items.map((i) => (i.key === key ? { ...i, turns: (i.turns + 1) % 4 } : i))); };

  const run = async () => {
    if (needs || busy) return;
    changed();
    stop.current = false;
    setProgress({ done: 0, total: 0, attempt: 1 });
    try {
      const make = await import("@/lib/tools/pdf/browser");
      const options = {
        maxKB: maxKB ?? undefined,
        onProgress: (done: number, all: number, attempt: number) => setProgress({ done, total: all, attempt }),
        cancelled: () => stop.current,
      };
      const pdf = pictures
        ? await make.picturesToPdf(items, pageSize, options)
        : tool === "merge-pdf"
          ? await make.mergePdfFiles(items.map((i) => i.bytes!), options)
          : await make.reducePdf(items[0].bytes!, { ...options, maxKB: maxKB! });
      const base = tool === "reduce-pdf" ? `${items[0].file.name.replace(/\.pdf$/i, "")}-${copy.file}` : copy.file;
      setMade({ ...pdf, url: URL.createObjectURL(pdf.blob), name: base, before: total });
    } catch (e) {
      // The chosen files stay, so the visitor can try again.
      if (!(e instanceof Error && e.name === "CancelledError")) setError(messageOf(e, "The PDF could not be made. Your files are still here: try again."));
    } finally {
      setProgress(null);
    }
  };

  const faint = made?.drawnAt && made.fits !== null && (made.drawnAt.dpi < 110 || made.drawnAt.quality < 0.5);
  const percent = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="space-y-6" data-pdf-tool={tool}>
      <div className="grid gap-6 lg:grid-cols-2 items-start">
        {/* 1. The files */}
        <section className="min-w-0 bg-white border border-[#E2E8F0] rounded-3xl p-5 space-y-3">
          <h2 className="text-sm font-black text-[#0F172A]">1. {copy.choose}</h2>
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); void add(e.dataTransfer.files); }}
            className={cn("rounded-2xl border-2 border-dashed text-center transition-colors", items.length ? "p-4" : "p-8", dragging ? "border-[#EA580C] bg-[#FFF7ED]" : "border-[#E2E8F0] bg-slate-50")}
          >
            {!items.length && <FileUp className="mx-auto h-8 w-8 text-[#EA580C]" aria-hidden />}
            <label
              htmlFor={`${id}-file`}
              className={cn("mt-2 inline-flex min-h-11 items-center rounded-xl bg-[#C2410C] px-5 py-2 text-sm font-bold text-white hover:bg-[#9A3412] focus-within:ring-2 focus-within:ring-[#EA580C] focus-within:ring-offset-2", busy || reading ? "pointer-events-none opacity-50" : "cursor-pointer")}
            >
              {reading ? "Opening…" : items.length ? (copy.many ? "Add more" : "Choose another file") : copy.many ? "Choose files" : "Choose a file"}
              <input id={`${id}-file`} ref={input} type="file" accept={copy.accept} multiple={copy.many} disabled={busy || reading} className="sr-only" onChange={(e) => void add(e.target.files)} />
            </label>
            <p className="mt-2 text-[11px] text-[#64748B]">{copy.kinds}</p>
          </div>

          {problems.length > 0 && (
            <ul role="alert" className="space-y-1 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 [overflow-wrap:anywhere]">
              {problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}

          {items.length > 0 && (
            <ol className="space-y-2" aria-label="Chosen files, in order">
              {items.map((item, at) => (
                <li key={item.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-[#E2E8F0] p-2.5">
                  <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100">
                    {item.url
                      // eslint-disable-next-line @next/next/no-img-element -- a local object URL, never a remote picture
                      ? <img src={item.url} alt="" style={{ transform: `rotate(${item.turns * 90}deg)` }} className="h-12 w-12 object-contain" />
                      : <FileText className="h-6 w-6 text-[#EA580C]" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1 basis-32">
                    <span className="block truncate text-sm font-bold text-[#0F172A]">{copy.many && `${at + 1}. `}{item.file.name}</span>
                    <span className="block text-xs text-[#475569]">{item.pages != null && `${item.pages} ${item.pages === 1 ? "page" : "pages"} · `}{sizeText(item.file.size)}</span>
                  </span>
                  <span className="ml-auto flex shrink-0">
                    {pictures && <button type="button" className={iconButton} disabled={busy} onClick={() => turn(item.key)} aria-label={`Turn ${item.file.name}`}><RotateCw className="h-4 w-4" aria-hidden /></button>}
                    {copy.many && <button type="button" className={iconButton} disabled={busy || at === 0} onClick={() => move(at, -1)} aria-label={`Move ${item.file.name} up`}><ArrowUp className="h-4 w-4" aria-hidden /></button>}
                    {copy.many && <button type="button" className={iconButton} disabled={busy || at === items.length - 1} onClick={() => move(at, 1)} aria-label={`Move ${item.file.name} down`}><ArrowDown className="h-4 w-4" aria-hidden /></button>}
                    <button type="button" className={iconButton} disabled={busy} onClick={() => remove(item.key)} aria-label={`Remove ${item.file.name}`}><Trash2 className="h-4 w-4" aria-hidden /></button>
                  </span>
                </li>
              ))}
            </ol>
          )}
          <p className="flex items-start gap-1.5 text-[11px] text-[#475569]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-green-600 mt-0.5" aria-hidden />
            Your files stay on this device. They are never uploaded.
          </p>
        </section>

        {/* 2. The limit, and the page */}
        <section className="min-w-0 bg-white border border-[#E2E8F0] rounded-3xl p-5 space-y-4">
          <h2 className="text-sm font-black text-[#0F172A]">2. {tool === "reduce-pdf" ? "Enter the maximum size" : "Maximum size, if your form has one"}</h2>
          <div className="space-y-2">
            <label htmlFor={`${id}-kb`} className="block text-xs font-bold text-[#334155]">Maximum size in KB{tool !== "reduce-pdf" && " (optional)"}</label>
            <input id={`${id}-kb`} inputMode="numeric" value={limit} disabled={busy} onChange={(e) => { changed(); setLimit(e.target.value); }} placeholder="e.g. 500" className={cn(field, "max-w-[12rem]")} aria-invalid={maxKB === null} />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Common limits">
              {LIMITS.map((kb) => (
                <button key={kb} type="button" disabled={busy} aria-pressed={limit === String(kb)} onClick={() => { changed(); setLimit(String(kb)); }}
                  className={cn("min-h-9 rounded-full border px-3 text-xs font-bold transition-colors cursor-pointer", limit === String(kb) ? "bg-[#C2410C] border-[#C2410C] text-white" : "bg-white border-[#E2E8F0] text-[#0F172A] hover:border-[#FED7AA] hover:bg-[#FFF7ED]")}>
                  {kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#64748B]">Use the limit printed in your notice or on the form.</p>
          </div>
          {pictures && (
            <fieldset>
              <legend className="block text-xs font-bold text-[#334155] mb-1">Page</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-[#0F172A]">
                <label className="inline-flex min-h-9 items-center gap-2"><input type="radio" name={`${id}-page`} disabled={busy} checked={pageSize === "a4"} onChange={() => { changed(); setPageSize("a4"); }} className="accent-[#EA580C]" /> A4 page</label>
                <label className="inline-flex min-h-9 items-center gap-2"><input type="radio" name={`${id}-page`} disabled={busy} checked={pageSize === "fit"} onChange={() => { changed(); setPageSize("fit"); }} className="accent-[#EA580C]" /> Same shape as the picture</label>
              </div>
            </fieldset>
          )}
          {!pictures && (
            <p className="rounded-2xl bg-slate-50 px-4 py-3 text-xs text-[#475569]">
              To fit under a limit, the pages may be turned into pictures. They look the same, but their text can no longer be selected or searched, and a digital signature in the file is lost. Keep your original file.
            </p>
          )}
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => void run()} disabled={!!needs || busy || reading} className="min-h-11 px-6">{busy ? copy.busy : copy.run}</Button>
        {!busy && needs && items.length > 0 && <span className="text-xs text-[#475569]">{needs}</span>}
      </div>

      {progress && (
        <div className="rounded-3xl border border-[#E2E8F0] bg-white p-5 space-y-3" data-pdf-progress>
          <div role="progressbar" aria-label={copy.busy} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-[#EA580C] transition-[width]" style={{ width: `${percent}%` }} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-[#475569]">
              {progress.total ? `Page ${progress.done} of ${progress.total}` : "Opening your files"}
              {progress.attempt > 1 && `. Try ${progress.attempt}: still over the limit, making it smaller.`}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => { stop.current = true; }}>Stop</Button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}

      {made && (
        <section ref={result} tabIndex={-1} aria-live="polite" data-pdf-result className={cn("rounded-3xl border p-5 space-y-3 focus:outline-none", made.fits === false ? "bg-amber-50 border-amber-200" : "bg-green-50 border-green-200")}>
          <h2 className="text-sm font-black text-[#0F172A]">3. {made.fits === false ? "Still over the limit" : copy.done}</h2>
          <ul className="space-y-1.5 text-sm text-[#0F172A]">
            <li className="flex items-start gap-1.5">
              {made.fits === false ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" aria-hidden />}
              <span>
                <b>{sizeText(made.blob.size)}</b>, {made.pages} {made.pages === 1 ? "page" : "pages"}
                {tool === "reduce-pdf" && made.blob.size < made.before && ` (it was ${sizeText(made.before)})`}
                {tool === "reduce-pdf" && made.fits && made.blob.size === made.before && ". It was already within your limit, so nothing was changed"}.
              </span>
            </li>
            {made.fits === false && <li className="text-xs text-[#475569]">{made.pictures || pictures ? "This is the smallest this tool makes." : "This PDF is already packed tightly: turning its pages into pictures would make it larger."} Use fewer pages, or check whether the form lets you upload the documents separately.</li>}
            {made.pictures && <li className="text-xs text-[#475569]">Its pages are now pictures, so the text cannot be selected.</li>}
            {faint && (
              <li className="flex items-start gap-1.5 font-semibold">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden /> It had to be made much smaller. Open it and check that every name, number and stamp can be read.
              </li>
            )}
          </ul>
          <div className="flex flex-wrap gap-3">
            <a href={made.url} download={made.name} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#C2410C] px-5 text-sm font-medium text-white hover:bg-[#9A3412] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] focus-visible:ring-offset-2">
              <Download className="h-4 w-4" aria-hidden /> Download PDF
            </a>
            <a href={made.url} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-medium text-[#0F172A] hover:bg-[#FFF7ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]">
              <ExternalLink className="h-4 w-4" aria-hidden /> Open it to check<span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </section>
      )}
    </div>
  );
}

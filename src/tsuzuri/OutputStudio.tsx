import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { dataWriteAllowed } from "../lib/dataEpoch";
import { freeAppearance } from "./catalog";
import { hasVerifiedPurchase } from "./entitlements";
import { bookPdfFileName, offerFile } from "./exportFile";
import type { BookEdition } from "./model";
import { bookPdf, imagesZip, pagePng, paintPage, prepareLayout, releaseCanvas } from "./output";
import { BOOK_TYPESETTING, PAGE_DIMENSIONS, type BookTypesetting, type Layout, type OutputText, type PageSection, type PageSize, type Surface } from "./pageLayout";
import { preserveUneditedText, selectedOriginal } from "./originalText";
import type { TsuzuriCopy, TsuzuriMessage } from "./messages";

export type OutputKind = "basic" | "styled" | "image";

export type OutputRequest = {
  edition: Pick<BookEdition, "cover" | "appearance"> & Partial<Pick<BookEdition, "id">>;
  pieces: OutputText[];
  kind: OutputKind;
  index: number;
  example?: boolean;
};

const FONT_SIZES = Array.from({ length: 13 }, (_, index) => 10 + index);
const LINE_SPACINGS = [1.4, 1.5, 1.6, 1.71, 1.8, 1.9, 2];
const GUTTER_WIDTHS = Array.from({ length: 16 }, (_, index) => index);

type PreviewPosition = { section: PageSection; offset: number };

function previewPage(layout: Layout | null, { section, offset }: PreviewPosition) {
  if (!layout) return 0;
  const first = layout.pages.findIndex((page) => page.section === section);
  if (first < 0) return 0;
  const end = layout.pages.findIndex((page, index) => index > first && page.section !== section);
  return Math.min(first + offset, (end < 0 ? layout.pages.length : end) - 1);
}

export function OutputStudio({ request, c, epoch, owned, onPurchase, onBusy }: {
  request: OutputRequest; c: TsuzuriCopy; epoch: string | null; owned: boolean; onPurchase?: () => void; onBusy: (busy: boolean) => void;
}) {
  const { edition, pieces, kind, index, example } = request;
  const isPdf = kind !== "image";
  const [size, setSize] = useState<PageSize>(kind === "image" ? "portrait" : "A5");
  const [direction, setDirection] = useState(edition.appearance.direction);
  const [binding, setBinding] = useState(edition.appearance.binding);
  const [surface, setSurface] = useState<Surface>(kind === "basic" ? "white" : "paper");
  const [coverTitle, setCoverTitle] = useState(edition.cover.title || pieces[0]?.title || "");
  const [typesetting, setTypesetting] = useState(() => ({ ...BOOK_TYPESETTING,
    contents: pieces.length >= 3, separatePassages: !!example && pieces.length > 1,
  }));
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [excerpt, setExcerpt] = useState<string | null>(null);
  const selection = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const exporting = useRef(false);
  const cachedFile = useRef<{ layout: Layout; page: number; all: boolean; file: Blob } | null>(null);
  const imageText = pieces[index];
  const options = useMemo(() => ({
    appearance: { ...(kind === "basic" ? freeAppearance(edition.appearance) : edition.appearance), direction, binding },
    text: isPdf ? pieces : [excerpt === null ? imageText : { title: "", body: excerpt }],
    cover: isPdf ? { ...edition.cover, title: coverTitle } : undefined,
    book: isPdf ? { ...typesetting, contentsTitle: c.toc, untitled: c.untitled } : undefined,
    size, surface, attempt,
  }), [edition, kind, direction, binding, isPdf, pieces, excerpt, imageText, coverTitle, typesetting,
    c.toc, c.untitled, size, surface, attempt]);
  const [prepared, setPrepared] = useState<{ options: typeof options; layout: Layout | null } | null>(null);
  const [position, setPosition] = useState<PreviewPosition>({ section: "cover", offset: 0 });
  const [painted, setPainted] = useState<{ options: typeof options; page: number; failed: boolean } | null>(null);
  const [status, setStatus] = useState<{ options: typeof options; message: TsuzuriMessage } | null>(null);
  const current = prepared?.options === options ? prepared : null;
  const layout = current?.layout ?? null;
  const page = useMemo(() => previewPage(layout, position), [layout, position]);
  const shown = layout?.pages[page];
  const pagePaint = painted?.options === options && painted.page === page ? painted : null;
  const previewError = current && !layout ? "fontLoad" : pagePaint?.failed ? "previewFailed" : null;
  const message = previewError ?? (status?.options === options ? status.message : null);
  const pageReady = Boolean(pagePaint && !pagePaint.failed);
  const [paperWidth, paperHeight] = PAGE_DIMENSIONS[size];
  const rightBinding = options.appearance.binding === "right";

  function selectPage(index: number) {
    if (!layout) return;
    const section = layout.pages[index].section;
    setPosition({ section, offset: index - layout.pages.findIndex((page) => page.section === section) });
  }

  function showSection(section: PageSection) {
    setPosition((position) => position.section === section ? position : { section, offset: 0 });
  }

  function updateTypesetting(change: Partial<BookTypesetting>, section: PageSection = "body") {
    setTypesetting((current) => ({ ...current, ...change }));
    showSection(section);
  }

  useEffect(() => {
    const viewport = window.visualViewport;
    const dialog = preview.current?.closest<HTMLElement>(".ts-dialog");
    if (!isPdf || !viewport || !dialog) return;

    let frame = 0;
    const revealInput = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const input = document.activeElement;
        const focused = (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) && dialog.contains(input);
        const visibleBottom = viewport.offsetTop + viewport.height;
        if (!focused || window.innerHeight - viewport.height <= 120) {
          dialog.style.removeProperty("--ts-keyboard-bottom");
          return;
        }
        dialog.style.setProperty("--ts-keyboard-bottom", `${Math.max(0, window.innerHeight - visibleBottom)}px`);
        const overlap = input.getBoundingClientRect().bottom - visibleBottom + 13;
        if (overlap > 0) dialog.scrollTop += overlap;
      });
    };

    viewport.addEventListener("resize", revealInput);
    dialog.addEventListener("focusin", revealInput);
    dialog.addEventListener("focusout", revealInput);
    return () => {
      window.cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", revealInput);
      dialog.removeEventListener("focusin", revealInput);
      dialog.removeEventListener("focusout", revealInput);
      dialog.style.removeProperty("--ts-keyboard-bottom");
    };
  }, [isPdf]);

  useEffect(() => {
    let stale = false;
    cachedFile.current = null;
    const timer = window.setTimeout(() => {
      void prepareLayout(options).then(
        (layout) => { if (!stale) setPrepared({ options, layout }); },
        () => { if (!stale) setPrepared({ options, layout: null }); },
      );
    }, 100);
    return () => { stale = true; window.clearTimeout(timer); };
  }, [options]);

  useEffect(() => {
    const paper = preview.current;
    if (!layout || !paper) return;
    let canvas: HTMLCanvasElement | undefined;
    const frame = window.requestAnimationFrame(() => {
      try {
        canvas = paintPage(layout, page, 880);
        paper.replaceChildren(canvas);
        setPainted({ options, page, failed: false });
      } catch {
        setPainted({ options, page, failed: true });
      }
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (canvas) {
        canvas.remove();
        releaseCanvas(canvas);
      }
    };
  }, [layout, page, options]);

  async function generate(all = false) {
    if (exporting.current || !layout || !pageReady || (kind !== "basic" && !hasVerifiedPurchase())) return;
    exporting.current = true;
    setBusy(true);
    onBusy(true);
    setStatus(null);
    setProgress(0);

    function verifyExport() {
      if (!dataWriteAllowed(epoch)) throw new Error("exportFailed");
      if (kind !== "basic" && !hasVerifiedPurchase()) throw new Error("purchaseRevoked");
    }
    function reportPage(index: number) {
      verifyExport();
      setProgress(index + 1);
    }

    try {
      verifyExport();
      const filePage = isPdf || all ? 0 : page;
      const cached = cachedFile.current;
      const file = cached?.layout === layout && cached.page === filePage && cached.all === all
        ? cached.file
        : isPdf ? await bookPdf(layout, reportPage) : all ? await imagesZip(layout, reportPage) : await pagePng(layout, page);
      verifyExport();
      cachedFile.current = { layout, page: filePage, all, file };
      const name = isPdf
        ? (example ? "zanshin-sample.pdf" : bookPdfFileName(coverTitle, size, edition.id))
        : all ? "zanshin-pages.zip" : `zanshin-page-${page + 1}.png`;
      setStatus({ options, message: await offerFile(file, name, epoch) });
    } catch (error) {
      setStatus({ options, message: error instanceof Error && error.message === "purchaseRevoked" ? "purchaseRevoked" : "exportFailed" });
    } finally {
      exporting.current = false;
      setBusy(false);
      onBusy(false);
    }
  }

  return (
    <>
      <div className="ts-view-heading ts-output-heading">
        <h1>{isPdf ? (example ? c.samplePdf : c.pdfPreview) : c.outputPreview}</h1>
        {kind !== "basic" && !owned
          ? onPurchase && <button type="button" onClick={onPurchase}>{c.purchaseInfo}</button>
          : <button className="ts-primary" type="button" disabled={busy || !pageReady} onClick={() => void generate()}>
            {isPdf ? c.generate : c.savePageImage}</button>}
        <span role="status" className="ts-output-status">
          {busy
            ? <>{c.generating}{progress > 0 && layout && layout.pages.length > 1 && <span aria-hidden="true"> {progress} / {layout.pages.length}</span>}</>
            : message ? c[message] : !layout ? c.outputLoading : ""}
        </span>
      </div>
      {kind !== "basic" && !owned && <p>{c.paidPreview}</p>}
      {previewError && <button type="button" onClick={() => setAttempt((value) => value + 1)}>{c.retry}</button>}
      <details className="ts-output-settings">
        <summary><span>{isPdf ? c.pdfSettings : c.outputSettings}</span>{isPdf && <span className="ts-output-size">{size}</span>}</summary>
        <fieldset className="ts-controls ts-output-fields" disabled={busy}>
          {isPdf && <label className="ts-output-cover-title">{c.pdfCoverTitle}
            <textarea dir="auto" lang="" rows={1} value={coverTitle} onChange={(event) => {
              setCoverTitle(preserveUneditedText(coverTitle, event.target.value));
              showSection("cover");
            }} />
          </label>}
          <label>{c.direction}<select aria-label={c.direction} value={direction} onChange={(event) => setDirection(event.target.value as typeof direction)}>
            <option value="horizontal">{c.horizontal}</option><option value="vertical">{c.vertical}</option>
          </select></label>
          <label>{c.paperSize}<select aria-label={c.paperSize} value={size} onChange={(event) => setSize(event.target.value as PageSize)}>
            {kind === "image" && <><option value="square">{c.sizeSquare}</option><option value="portrait">{c.sizePortrait}</option></>}
            <option value="A5">A5{kind === "image" ? ` · ${c.sizePaper}` : ""}</option>
            {kind !== "image" && <option value="A6">A6</option>}
          </select></label>
          {kind !== "basic" && <label>{c.surface}<select aria-label={c.surface} value={surface} onChange={(event) => setSurface(event.target.value as Surface)}>
            <option value="paper">{c.paperSurface}</option><option value="light">{c.lightSurface}</option>
            <option value="white">{c.whiteSurface}</option>
          </select></label>}
          {isPdf && <>
            <label>{c.binding}<select value={binding} onChange={(event) => {
              setBinding(event.target.value as typeof binding);
              showSection("body");
            }}>
              <option value="left">{c.left}</option><option value="right">{c.right}</option>
            </select></label>
            <label>{c.pdfGutter}<select value={typesetting.gutterMm} onChange={(event) => updateTypesetting({ gutterMm: Number(event.target.value) })}>
              {GUTTER_WIDTHS.map((width) => <option key={width} value={width}>{width} mm</option>)}
            </select></label>
            <label>{c.pdfFontSize}<select value={typesetting.fontSize} onChange={(event) => updateTypesetting({ fontSize: Number(event.target.value) })}>
              {FONT_SIZES.map((size) => <option key={size} value={size}>{size} pt</option>)}
            </select></label>
            <label>{c.pdfLineSpacing}<select value={typesetting.lineSpacing} onChange={(event) => updateTypesetting({ lineSpacing: Number(event.target.value) })}>
              {LINE_SPACINGS.map((spacing) => <option key={spacing} value={spacing}>{spacing} ×</option>)}
            </select></label>
            <div className="ts-output-toggles">
              <label><input type="checkbox" checked={typesetting.contents}
                onChange={(event) => updateTypesetting({ contents: event.target.checked }, event.target.checked ? "contents" : "body")} /> {c.toc}</label>
              <label><input type="checkbox" checked={typesetting.pageNumbers}
                onChange={(event) => updateTypesetting({ pageNumbers: event.target.checked })} /> {c.pdfPageNumbers}</label>
              <label><input type="checkbox" checked={typesetting.separatePassages}
                onChange={(event) => updateTypesetting({ separatePassages: event.target.checked })} /> {c.pdfPassageBreaks}</label>
            </div>
          </>}
          {kind === "image" && <details>
            <summary>{c.excerpt}</summary>
            <label>{c.excerptHint}<textarea rows={4} dir="auto" lang="" readOnly value={imageText.body} ref={selection} /></label>
            <div className="ts-row"><button type="button" onClick={() => {
              const field = selection.current;
              if (field && field.selectionStart !== field.selectionEnd) setExcerpt(selectedOriginal(imageText.body, field.selectionStart, field.selectionEnd));
            }}>{c.captureSelection}</button><button type="button" onClick={() => setExcerpt(null)}>{c.wholePiece}</button></div>
            {excerpt !== null && <pre dir="auto" lang="">{excerpt}</pre>}
          </details>}
          {isPdf && <p className="ts-quiet-copy">{c.outputFont}</p>}
          {edition.appearance.format === "BK02" && kind === "styled" && <p className="ts-quiet-copy">{c.orderedPdf}</p>}
        </fieldset>
      </details>
      <div className="ts-output">
        <div className="ts-output-pagebar">
          {shown?.section === "cover" && <span>{c.cover}</span>}
          {shown?.section === "contents" && <span>{c.toc}</span>}
          {layout && <div className="ts-row ts-output-pagination" dir={rightBinding ? "rtl" : "ltr"}>
            <button type="button" aria-label={c.previousSheet} disabled={busy || page === 0}
              onClick={() => selectPage(page - 1)}>
              <span aria-hidden="true" dir="ltr">{rightBinding ? "›" : "‹"}</span>
            </button>
            <span aria-live="polite" dir="ltr" className={isPdf ? "sr-only" : undefined}><span className="sr-only">{c.page} </span>{page + 1} / {layout.pages.length}</span>
            {isPdf && <div className="ts-output-page-jump" dir="ltr">
              <input className="ts-output-page-input" type="text" inputMode="numeric" aria-label={c.pdfJumpPage}
                size={String(layout.pages.length).length + 1} key={page} defaultValue={page + 1} disabled={busy}
                onFocus={(event) => event.currentTarget.select()}
                onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
                onBlur={(event) => {
                  const value = event.currentTarget.value.normalize("NFKC").trim();
                  const destination = /^\d+$/.test(value) ? Math.min(Math.max(1, Number(value)), layout.pages.length) : page + 1;
                  event.currentTarget.value = String(destination);
                  if (destination !== page + 1) selectPage(destination - 1);
                }} />
              <span aria-hidden="true">/ {layout.pages.length}</span>
            </div>}
            <button type="button" aria-label={c.nextSheet} disabled={busy || page === layout.pages.length - 1}
              onClick={() => selectPage(page + 1)}>
              <span aria-hidden="true" dir="ltr">{rightBinding ? "‹" : "›"}</span>
            </button>
          </div>}
        </div>
        <div className="ts-output-paper" style={{ "--ts-page-ratio": paperWidth / paperHeight } as CSSProperties}
          aria-hidden="true" ref={preview} />
      </div>
      {shown && <>
        <details className="ts-output-text"><summary>{c.outputText}</summary><pre dir="auto" lang="">{shown.lines.map((line) => line.text).join("\n")}</pre></details>
        {!isPdf && <p>{Math.round(paperWidth / Math.max(paperWidth, paperHeight) * 2048)} × {Math.round(paperHeight / Math.max(paperWidth, paperHeight) * 2048)} px</p>}
      </>}
      {owned && kind === "image" && layout && layout.pages.length > 1 && <button type="button" disabled={busy || !pageReady}
        onClick={() => void generate(true)}>{c.saveAllImages}</button>}
    </>
  );
}

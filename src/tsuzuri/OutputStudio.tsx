import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { dataWriteAllowed } from "../lib/dataEpoch";
import { freeAppearance } from "./catalog";
import { hasVerifiedPurchase } from "./entitlements";
import { bookPdfFileName, offerFile } from "./exportFile";
import type { BookEdition } from "./model";
import { bookPdf, imagesZip, pagePng, paintPage, prepareLayout, releaseCanvas } from "./output";
import { BOOK_TYPESETTING, PAGE_DIMENSIONS, isRightBindingMargin, type BookTypesetting, type Layout, type OutputText, type PageSection, type PageSize, type Surface } from "./pageLayout";
import { PdfBindingGuide, PdfPageAdjustments, type PdfAdjustment } from "./PdfPageAdjustments";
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
  const [adjustment, setAdjustment] = useState<PdfAdjustment>("fontSize");
  const [magnified, setMagnified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [excerpt, setExcerpt] = useState<string | null>(null);
  const selection = useRef<HTMLTextAreaElement>(null);
  const paperViewport = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const displayedCanvas = useRef<HTMLCanvasElement | null>(null);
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
  const preparation = useRef<{ options: typeof options; timer?: number; sequence: number }>({ options, sequence: 0 });
  const [prepared, setPrepared] = useState<{ options: typeof options; layout: Layout | null } | null>(null);
  const [position, setPosition] = useState<PreviewPosition>({ section: "cover", offset: 0 });
  const [painted, setPainted] = useState<{ options: typeof options; page: number; failed: boolean } | null>(null);
  const [status, setStatus] = useState<{ options: typeof options; message: TsuzuriMessage } | null>(null);
  const current = prepared?.options === options ? prepared : null;
  const layout = current?.layout ?? null;
  const previewLayout = prepared?.layout ?? null;
  const page = useMemo(() => previewPage(previewLayout, position), [previewLayout, position]);
  const shown = previewLayout?.pages[page];
  const pagePaint = painted?.options === options && painted.page === page ? painted : null;
  const previewError = current && !layout ? "fontLoad" : pagePaint?.failed ? "previewFailed" : null;
  const message = previewError ?? (status?.options === options ? status.message : null);
  const pageReady = Boolean(pagePaint && !pagePaint.failed);
  const [requestedWidth, requestedHeight] = PAGE_DIMENSIONS[size];
  const paperWidth = previewLayout?.width ?? requestedWidth;
  const paperHeight = previewLayout?.height ?? requestedHeight;
  const rightBinding = (previewLayout?.appearance.binding ?? binding) === "right";

  function selectPage(index: number) {
    if (!previewLayout) return;
    const section = previewLayout.pages[index].section;
    setPosition({ section, offset: index - previewLayout.pages.findIndex((page) => page.section === section) });
    if (paperViewport.current) paperViewport.current.scrollTop = 0;
  }

  function showSection(section: PageSection) {
    if (position.section !== section && paperViewport.current) paperViewport.current.scrollTop = 0;
    setPosition((position) => position.section === section ? position : { section, offset: 0 });
  }

  function updateTypesetting(change: Partial<BookTypesetting>, section: PageSection = "body") {
    setTypesetting((current) => ({ ...current, ...change }));
    showSection(section);
  }

  function changeAdjustment(field: PdfAdjustment, value: number) {
    setTypesetting((current) => current[field] === value ? current : { ...current, [field]: value });
    showSection("body");
  }

  useEffect(() => {
    const viewport = window.visualViewport;
    const dialog = preview.current?.closest<HTMLElement>(".ts-dialog");
    if (!isPdf || !viewport || !dialog) return;

    let frame = 0;
    let fullHeight = window.innerHeight;
    let scrollBeforeKeyboard: number | undefined;
    const bar = dialog.querySelector(".ts-bar");
    const revealInput = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const input = document.activeElement;
        const focused = (input instanceof HTMLTextAreaElement || (input instanceof HTMLInputElement && input.type === "text")) && dialog.contains(input);
        const editingNumber = focused && input instanceof HTMLInputElement && Boolean(input.closest(".ts-pdf-value"));
        const numberKeyboard = editingNumber && viewport.scale === 1 && fullHeight - viewport.height > 120;
        if (numberKeyboard) scrollBeforeKeyboard ??= dialog.scrollTop;
        dialog.toggleAttribute("data-pdf-number-editing", editingNumber);
        dialog.toggleAttribute("data-pdf-number-keyboard", numberKeyboard);

        if (numberKeyboard) {
          // WKWebView can pan and shrink its window together when a keyboard opens.
          dialog.style.setProperty("--ts-pdf-keyboard-top", `${Math.max(0, viewport.offsetTop)}px`);
          dialog.style.setProperty("--ts-pdf-keyboard-height", `${viewport.height}px`);
          const dialogTop = dialog.getBoundingClientRect().top;
          const top = Math.max(dialogTop + 20, bar?.getBoundingClientRect().bottom ?? dialogTop) + 8;
          const bottom = dialogTop + viewport.height - 12;
          const fieldEnd = input.getBoundingClientRect().bottom;
          const paperTop = paperViewport.current?.getBoundingClientRect().top;
          if (fieldEnd > bottom) dialog.scrollTop += fieldEnd - bottom;
          else if (paperTop !== undefined && paperTop < top && fieldEnd - paperTop <= bottom - top) {
            dialog.scrollTop += paperTop - top;
          }
          return;
        }

        if (viewport.offsetTop === 0 && viewport.scale === 1) {
          if (scrollBeforeKeyboard !== undefined && fullHeight - viewport.height <= 120) {
            dialog.scrollTop = scrollBeforeKeyboard;
            scrollBeforeKeyboard = undefined;
          }
          if (!focused && scrollBeforeKeyboard === undefined) fullHeight = window.innerHeight;
        }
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
    viewport.addEventListener("scroll", revealInput);
    dialog.addEventListener("focusin", revealInput);
    dialog.addEventListener("focusout", revealInput);
    return () => {
      window.cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", revealInput);
      viewport.removeEventListener("scroll", revealInput);
      dialog.removeEventListener("focusin", revealInput);
      dialog.removeEventListener("focusout", revealInput);
      dialog.removeAttribute("data-pdf-number-editing");
      dialog.removeAttribute("data-pdf-number-keyboard");
      dialog.style.removeProperty("--ts-pdf-keyboard-top");
      dialog.style.removeProperty("--ts-pdf-keyboard-height");
      dialog.style.removeProperty("--ts-keyboard-bottom");
    };
  }, [isPdf]);

  useEffect(() => {
    const pending = preparation.current;
    pending.options = options;
    cachedFile.current = null;
    if (pending.timer !== undefined) return;
    pending.timer = window.setTimeout(() => {
      pending.timer = undefined;
      const options = pending.options;
      const request = ++pending.sequence;
      void prepareLayout(options).then(
        (layout) => { if (request === pending.sequence) setPrepared({ options, layout }); },
        () => { if (request === pending.sequence) setPrepared({ options, layout: null }); },
      );
    }, 55);
  }, [options]);

  useEffect(() => {
    const pending = preparation.current;
    return () => {
      ++pending.sequence;
      window.clearTimeout(pending.timer);
      pending.timer = undefined;
      if (displayedCanvas.current) releaseCanvas(displayedCanvas.current);
      displayedCanvas.current = null;
    };
  }, []);

  useEffect(() => {
    const paper = preview.current;
    if (!previewLayout || !paper || !prepared) return;
    const { options } = prepared;
    const frame = window.requestAnimationFrame(() => {
      try {
        const canvas = paintPage(previewLayout, page, 880);
        paper.replaceChildren(canvas);
        if (displayedCanvas.current) releaseCanvas(displayedCanvas.current);
        displayedCanvas.current = canvas;
        setPainted({ options, page, failed: false });
      } catch {
        setPainted({ options, page, failed: true });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [previewLayout, page, prepared]);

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

  const settings = (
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
  );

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
            : message ? c[message] : !previewLayout ? c.outputLoading : ""}
        </span>
      </div>
      {kind !== "basic" && !owned && <p>{c.paidPreview}</p>}
      {previewError && <button type="button" onClick={() => setAttempt((value) => value + 1)}>{c.retry}</button>}
      {!isPdf && settings}
      <div className={isPdf ? "ts-pdf-workspace" : undefined} data-magnified={magnified || undefined}>
        <div className="ts-output">
          <div className="ts-output-pagebar">
            {isPdf && <button type="button" className="ts-pdf-zoom" aria-label={c.pdfZoom} aria-pressed={magnified}
              onClick={() => setMagnified((expanded) => !expanded)}>{magnified ? c.pdfZoomWhole : c.pdfZoomIn}</button>}
            {shown?.section === "cover" && <span>{c.cover}</span>}
            {shown?.section === "contents" && <span>{c.toc}</span>}
            {previewLayout && <div className="ts-row ts-output-pagination" dir={rightBinding ? "rtl" : "ltr"}>
              <button type="button" aria-label={c.previousSheet} disabled={busy || page === 0} onClick={() => selectPage(page - 1)}>
                <span aria-hidden="true" dir="ltr">{rightBinding ? "›" : "‹"}</span>
              </button>
              <span aria-live="polite" dir="ltr" className={isPdf ? "sr-only" : undefined}><span className="sr-only">{c.page} </span>{page + 1} / {previewLayout.pages.length}</span>
              {isPdf && <div className="ts-output-page-jump" dir="ltr">
                <input className="ts-output-page-input" type="text" inputMode="numeric" enterKeyHint="go" aria-label={c.pdfJumpPage}
                  size={String(previewLayout.pages.length).length + 1} key={page} defaultValue={page + 1} disabled={busy}
                  onFocus={(event) => event.currentTarget.select()}
                  onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
                  onBlur={(event) => {
                    const value = event.currentTarget.value.normalize("NFKC").trim();
                    const destination = /^\d+$/.test(value) ? Math.min(Math.max(1, Number(value)), previewLayout.pages.length) : page + 1;
                    event.currentTarget.value = String(destination);
                    if (destination !== page + 1) selectPage(destination - 1);
                  }} />
                <span aria-hidden="true">/ {previewLayout.pages.length}</span>
              </div>}
              <button type="button" aria-label={c.nextSheet} disabled={busy || page === previewLayout.pages.length - 1} onClick={() => selectPage(page + 1)}>
                <span aria-hidden="true" dir="ltr">{rightBinding ? "‹" : "›"}</span>
              </button>
            </div>}
          </div>
          <div className="ts-output-paper-viewport" ref={paperViewport}>
            <div className="ts-output-paper" style={{ "--ts-page-ratio": paperWidth / paperHeight } as CSSProperties} aria-hidden="true">
              <div className="ts-output-page-canvas" ref={preview} />
              {isPdf && !busy && adjustment === "gutterMm" && previewLayout && shown?.section === "body" &&
                <PdfBindingGuide right={isRightBindingMargin(previewLayout.appearance.binding, page)} paperWidth={paperWidth}
                  gutter={typesetting.gutterMm} onChange={(value) => changeAdjustment("gutterMm", value)} />}
            </div>
          </div>
        </div>
        {isPdf && <PdfPageAdjustments active={adjustment} typesetting={typesetting} c={c} busy={busy}
          onSelect={(field) => { setAdjustment(field); showSection("body"); }} onChange={changeAdjustment} />}
      </div>
      {isPdf && settings}
      {shown && <>
        <details className="ts-output-text"><summary>{c.outputText}</summary><pre dir="auto" lang="">{shown.lines.map((line) => line.text).join("\n")}</pre></details>
        {!isPdf && <p>{Math.round(paperWidth / Math.max(paperWidth, paperHeight) * 2048)} × {Math.round(paperHeight / Math.max(paperWidth, paperHeight) * 2048)} px</p>}
      </>}
      {owned && kind === "image" && layout && layout.pages.length > 1 && <button type="button" disabled={busy || !pageReady}
        onClick={() => void generate(true)}>{c.saveAllImages}</button>}
    </>
  );
}

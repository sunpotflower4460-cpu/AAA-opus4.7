import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { dataWriteAllowed } from "../lib/dataEpoch";
import { freeAppearance } from "./catalog";
import { hasVerifiedPurchase } from "./entitlements";
import { offerFile } from "./exportFile";
import type { BookEdition } from "./model";
import { bookPdf, imagesZip, pagePng, paintPage, prepareLayout, releaseCanvas } from "./output";
import { PAGE_DIMENSIONS, type Layout, type OutputText, type PageSize, type Surface } from "./pageLayout";
import { selectedOriginal } from "./originalText";
import type { TsuzuriCopy, TsuzuriMessage } from "./messages";

export type OutputKind = "basic" | "styled" | "image";

export type OutputRequest = {
  edition: Pick<BookEdition, "cover" | "appearance">;
  pieces: OutputText[];
  kind: OutputKind;
  index: number;
  example?: boolean;
};

export function OutputStudio({ request, c, epoch, owned, onPurchase, onBusy }: {
  request: OutputRequest; c: TsuzuriCopy; epoch: string | null; owned: boolean; onPurchase?: () => void; onBusy: (busy: boolean) => void;
}) {
  const { edition, pieces, kind, index, example } = request;
  const isPdf = kind !== "image";
  const [size, setSize] = useState<PageSize>(kind === "image" ? "portrait" : "A5");
  const [direction, setDirection] = useState(edition.appearance.direction);
  const [surface, setSurface] = useState<Surface>(kind === "basic" ? "white" : "paper");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [toc, setToc] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [excerpt, setExcerpt] = useState<string | null>(null);
  const selection = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const exporting = useRef(false);
  const cachedFile = useRef<{ layout: Layout; page: number; all: boolean; file: Blob } | null>(null);
  const imageText = pieces[index];
  const options = useMemo(() => ({
    appearance: { ...(kind === "basic" ? freeAppearance(edition.appearance) : edition.appearance), direction },
    text: isPdf ? pieces : [excerpt === null ? imageText : { title: "", body: excerpt }],
    cover: isPdf ? edition.cover : undefined,
    size, surface, contents: toc, attempt,
  }), [edition, kind, direction, isPdf, pieces, excerpt, imageText, size, surface, toc, attempt]);
  const [prepared, setPrepared] = useState<{ options: typeof options; layout: Layout | null } | null>(null);
  const [position, setPosition] = useState<{ options: typeof options; page: number } | null>(null);
  const [painted, setPainted] = useState<{ options: typeof options; page: number; failed: boolean } | null>(null);
  const [status, setStatus] = useState<{ options: typeof options; message: TsuzuriMessage } | null>(null);
  const current = prepared?.options === options ? prepared : null;
  const layout = current?.layout ?? null;
  const page = position?.options === options ? position.page : 0;
  const pagePaint = painted?.options === options && painted.page === page ? painted : null;
  const previewError = current && !layout ? "fontLoad" : pagePaint?.failed ? "previewFailed" : null;
  const message = previewError ?? (status?.options === options ? status.message : null);
  const pageReady = Boolean(pagePaint && !pagePaint.failed);
  const [paperWidth, paperHeight] = PAGE_DIMENSIONS[size];
  const rightBinding = options.appearance.binding === "right";

  useEffect(() => {
    let stale = false;
    cachedFile.current = null;
    void prepareLayout(options).then(
      (layout) => { if (!stale) setPrepared({ options, layout }); },
      () => { if (!stale) setPrepared({ options, layout: null }); },
    );
    return () => { stale = true; };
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
        ? (example ? "zanshin-sample.pdf" : "zanshin-book.pdf")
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
        <summary><span>{c.outputSettings}</span>{isPdf && <span className="ts-output-size">{size}</span>}</summary>
        <fieldset className="ts-controls ts-output-fields" disabled={busy}>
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
          {kind !== "image" && <label className="ts-output-toc"><input type="checkbox" checked={toc} onChange={(event) => setToc(event.target.checked)} /> {c.toc}</label>}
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
          {layout?.pages[page].cover && <span>{c.cover}</span>}
          {layout && <div className="ts-row ts-output-pagination" dir={rightBinding ? "rtl" : "ltr"}>
            <button type="button" aria-label={c.previousSheet} disabled={busy || page === 0}
              onClick={() => setPosition({ options, page: page - 1 })}>
              <span aria-hidden="true" dir="ltr">{rightBinding ? "›" : "‹"}</span>
            </button>
            <span aria-live="polite" dir="ltr"><span className="sr-only">{c.page} </span>{page + 1} / {layout.pages.length}</span>
            <button type="button" aria-label={c.nextSheet} disabled={busy || page === layout.pages.length - 1}
              onClick={() => setPosition({ options, page: page + 1 })}>
              <span aria-hidden="true" dir="ltr">{rightBinding ? "‹" : "›"}</span>
            </button>
          </div>}
        </div>
        <div className="ts-output-paper" style={{ "--ts-page-ratio": paperWidth / paperHeight } as CSSProperties}
          aria-hidden="true" ref={preview} />
      </div>
      {layout && <>
        <details className="ts-output-text"><summary>{c.outputText}</summary><pre dir="auto" lang="">{layout.pages[page].lines.map((line) => line.text).join("\n")}</pre></details>
        {!isPdf && <p>{Math.round(paperWidth / Math.max(paperWidth, paperHeight) * 2048)} × {Math.round(paperHeight / Math.max(paperWidth, paperHeight) * 2048)} px</p>}
      </>}
      {owned && kind === "image" && layout && layout.pages.length > 1 && <button type="button" disabled={busy || !pageReady}
        onClick={() => void generate(true)}>{c.saveAllImages}</button>}
    </>
  );
}

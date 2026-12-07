import { loadBrushFont } from "../lib/brushFonts";
import { ALL_BRUSHES, BRUSH_FILES, PAPERS, WASHI_GRAIN_SIZE, brushFamily, paperGrain, paperGrainOffset, paperId, paperTexture } from "./catalog";
import { fileBlob } from "./exportFile";
import { layoutPages, paintText, type Layout, type VerticalPunctuation } from "./pageLayout";

let outputFont: Promise<ArrayBuffer> | undefined;
const textures = new Map<string, HTMLImageElement>();
const loadingTextures = new Map<string, Promise<void>>();
const punctuationInk = new Map<string, VerticalPunctuation>();

function loadTexture(url: string | undefined) {
  if (!url || textures.has(url)) return;
  const pending = loadingTextures.get(url);
  if (pending) return pending;
  const image = new Image();
  const loading = new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = reject;
    image.src = url;
  }).then(() => {
    textures.set(url, image);
  }).finally(() => {
    loadingTextures.delete(url);
  });
  loadingTextures.set(url, loading);
  return loading;
}

function loadOutputFont() {
  if (outputFont) return outputFont;
  outputFont = (async () => {
    const response = await fetch(`/fonts/tsuzuri/${BRUSH_FILES.base}`);
    if (!response.ok) throw new Error("fontLoad");
    const bytes = await response.arrayBuffer();
    const face = new FontFace("Tsuzuri-base", bytes);
    await face.load();
    document.fonts.add(face);
    return bytes;
  })();
  void outputFont.catch(() => { outputFont = undefined; });
  return outputFont;
}

function canvas(width: number, height: number) {
  const node = document.createElement("canvas");
  node.width = width;
  node.height = height;
  const context = node.getContext("2d");
  if (!context) {
    releaseCanvas(node);
    throw new Error("exportFailed");
  }
  return { node, context };
}

export function releaseCanvas(node: HTMLCanvasElement) {
  node.width = 0;
  node.height = 0;
}

function measureVerticalPunctuation(brush: string) {
  const cached = punctuationInk.get(brush);
  if (cached) return cached;
  let probe: HTMLCanvasElement | undefined;
  try {
    const edge = 128;
    const em = 64;
    const center = 64;
    const baseline = 80;
    const { node, context } = canvas(edge, edge);
    probe = node;
    context.font = `${em}px ${brushFamily(brush, true)}`;
    context.textAlign = "center";
    context.direction = "ltr";

    function measure(glyph: string) {
      context.clearRect(0, 0, edge, edge);
      context.fillText(glyph, center, baseline);
      // WebKit's horizontal TextMetrics can include blank space inside a CJK glyph.
      const pixels = context.getImageData(0, 0, edge, edge).data;
      let right = 0;
      let top = edge;
      for (let index = 3; index < pixels.length; index += 4) {
        if (pixels[index] < 96) continue;
        right = Math.max(right, Math.floor(index / 4) % edge + 1);
        top = Math.min(top, Math.floor(index / (4 * edge)));
      }
      if (top === edge) throw new Error("Could not measure punctuation");
      return { right: (right - center) / em, top: (top - baseline) / em };
    }

    const marks = { "、": measure("、"), "。": measure("。") };
    punctuationInk.set(brush, marks);
    return marks;
  } catch {
    return undefined;
  } finally {
    if (probe) releaseCanvas(probe);
  }
}

function fontSample({ cover, text }: Parameters<typeof layoutPages>[1]) {
  const characters = new Set<string>();
  for (const value of Object.values(cover ?? {})) {
    for (const character of value) characters.add(character);
  }
  for (const piece of text) {
    for (const character of piece.title) characters.add(character);
    for (const character of piece.body) characters.add(character);
  }
  return [...characters].join("") || "残心 Aa";
}

export async function prepareLayout(options: Parameters<typeof layoutPages>[1]) {
  const { brush, paper } = options.appearance;
  const font = brush === "mincho" || !ALL_BRUSHES.some((id) => id === brush)
    ? loadOutputFont() : loadBrushFont(brush).then(() => document.fonts.load(`14px ${brushFamily(brush, true)}`,
      `${fontSample(options)}${options.book ? `0123456789…${options.book.contentsTitle}${options.book.untitled}` : ""}`));
  const paperLayers = options.surface === "white" ? [] : [loadTexture(paperGrain(paper)), loadTexture(paperTexture(paper))];
  await Promise.all([font, ...paperLayers]);
  const { node, context } = canvas(1, 1);
  try {
    return layoutPages(context, options);
  } finally {
    releaseCanvas(node);
  }
}

function paintPaper(context: CanvasRenderingContext2D, layout: Layout, index: number) {
  const { width, height, appearance, surface } = layout;
  const paper = PAPERS[paperId(appearance.paper)];
  context.fillStyle = surface === "white" ? "#ffffff" : paper.ground;
  context.fillRect(0, 0, width, height);
  if (surface === "white") return;

  const texture = textures.get(paperTexture(appearance.paper) ?? "");
  const fibers = textures.get(paperGrain(appearance.paper));
  context.save();
  context.globalAlpha = surface === "light" ? 0.32 : 1;
  if (texture) {
    context.save();
    if (index % 2) { context.translate(width, 0); context.scale(-1, 1); }
    context.drawImage(texture, 0, 0, width, height);
    context.restore();
  }
  if (fibers) {
    const pattern = context.createPattern(fibers, "repeat");
    if (pattern) {
      const ratio = WASHI_GRAIN_SIZE / fibers.naturalWidth;
      const [x, y] = paperGrainOffset(index);
      context.translate(x, y);
      context.scale(ratio, ratio);
      context.fillStyle = pattern;
      context.fillRect(-x / ratio, -y / ratio, width / ratio, height / ratio);
    }
  }
  context.restore();
}

export function paintPage(layout: Layout, index: number, longEdge: number) {
  const { width, height, pages, appearance, surface } = layout;
  const scale = longEdge / Math.max(width, height);
  const { node, context } = canvas(Math.round(width * scale), Math.round(height * scale));
  try {
    context.scale(scale, scale);
    paintPaper(context, layout, index);
    if (index === 0 && pages[index].section === "cover") paintCover(context, layout);
    context.fillStyle = surface === "white" ? "#241f1b" : PAPERS[paperId(appearance.paper)].ink;
    if (appearance.ink === "soft") context.globalAlpha = 0.89;
    const firstRow = pages[index].links?.[0];
    if (firstRow) {
      const [left, top, right] = firstRow.rect;
      context.save();
      context.globalAlpha *= 0.33;
      context.strokeStyle = context.fillStyle;
      context.lineWidth = 0.55;
      context.beginPath();
      context.moveTo(left, top - 5);
      context.lineTo(right, top - 5);
      context.stroke();
      context.restore();
    }
    const marks = pages[index].lines.some((line) => line.vertical && /[、。]/u.test(line.text))
      ? measureVerticalPunctuation(appearance.brush) : undefined;
    paintText(context, pages[index], appearance, marks);
    if (context.isContextLost?.()) throw new Error("exportFailed");
    return node;
  } catch (error) {
    releaseCanvas(node);
    throw error;
  }
}

function paintCover(context: CanvasRenderingContext2D, layout: Layout) {
  const { width, height, appearance, surface } = layout;
  const border = surface !== "white" && appearance.paper === "PA08" ? "#d7c090" : "#a08251";
  context.strokeStyle = border;
  context.fillStyle = border;
  switch (appearance.cover) {
    case "CV01":
      if (appearance.direction === "vertical") context.strokeRect(width - 59, 22, 35, height - 44);
      else context.strokeRect(22, height * 0.22 - 11, width - 44, 52);
      break;
    case "CV02": {
      const x = appearance.binding === "right" ? width - 16 : 0;
      context.fillRect(x, 0, 16, height);
      context.strokeStyle = "#fbf8ef";
      context.globalAlpha = 0.4;
      for (let i = 2; i < 16; i += 3) {
        context.beginPath(); context.moveTo(x + i, 0); context.lineTo(x + i, height); context.stroke();
      }
      context.globalAlpha = 1;
      break;
    }
    case "CV03":
      context.beginPath();
      context.moveTo(0, height - 70); context.lineTo(width / 2, height - 19);
      context.lineTo(width, height - 70); context.stroke();
      break;
    case "CV04": context.fillRect(0, height - 67, width, 8); break;
    case "CV05": context.strokeRect(width - 48, height - 52, 20, 20); break;
    case "CV06": context.strokeRect(14, 14, width - 28, height - 28); break;
  }
}

async function encodePage(node: HTMLCanvasElement, type: "image/png" | "image/jpeg", quality?: number) {
  try {
    return await new Promise<Blob>((resolve, reject) => node.toBlob((blob) => {
      if (blob?.size && (blob.type === type || (type === "image/jpeg" && blob.type === "image/png"))) resolve(blob);
      else reject(new Error("exportFailed"));
    }, type, quality));
  } finally {
    releaseCanvas(node);
  }
}

export function pagePng(layout: Layout, index: number): Promise<Blob> {
  return encodePage(paintPage(layout, index, 2048), "image/png");
}

export async function bookPdf(layout: Layout, onPage?: (index: number) => void): Promise<Blob> {
  const [api, fontkit, fontBytes] = await Promise.all([import("pdf-lib"), import("@pdf-lib/fontkit"), loadOutputFont()]);
  const {
    PDFDocument, PDFHexString, PDFName, PDFOperator, PDFOperatorNames, beginText, endText,
    setFontAndSize, setTextMatrix, showText, setTextRenderingMode, TextRenderingMode, ReadingDirection, Duplex, PrintScaling,
  } = api;
  const pdf = await PDFDocument.create();
  if (layout.metadata?.title.trim()) pdf.setTitle(layout.metadata.title, { showInWindowTitleBar: true });
  if (layout.metadata?.author.trim()) pdf.setAuthor(layout.metadata.author);
  const preferences = pdf.catalog.getOrCreateViewerPreferences();
  preferences.setReadingDirection(layout.appearance.binding === "right" ? ReadingDirection.R2L : ReadingDirection.L2R);
  preferences.setDuplex(Duplex.DuplexFlipLongEdge);
  preferences.setPrintScaling(PrintScaling.None);
  pdf.registerFontkit(fontkit.default);
  const font = await pdf.embedFont(fontBytes, { subset: true });
  const characters = new Set(font.getCharacterSet());

  async function embedPage(index: number, longEdge: number) {
    const raster = await encodePage(paintPage(layout, index, longEdge), "image/jpeg", 0.92);
    const bytes = await raster.arrayBuffer();
    return raster.type === "image/png" ? pdf.embedPng(bytes) : pdf.embedJpg(bytes);
  }

  for (const [index, pageLayout] of layout.pages.entries()) {
    onPage?.(index);
    const page = pdf.addPage([layout.width, layout.height]);
    let image;
    try {
      image = await embedPage(index, 1540);
    } catch {
      // A smaller raster frees working memory while preserving the PDF page and text layer.
      image = await embedPage(index, 1100);
    }
    page.drawImage(image, { x: 0, y: 0, width: layout.width, height: layout.height });
    const fontKey = page.node.newFontDictionary(font.name, font.ref);
    for (const line of pageLayout.lines) {
      if (line.text.length === 0) continue;
      let supported = "";
      for (const char of line.text) supported += characters.has(char.codePointAt(0)!) ? char : "□";
      supported = supported.trim() ? supported : "□";
      // PDF marked content preserves the original Unicode, including clusters that
      // the browser draws with a fallback face. The page image never stands alone.
      const width = font.widthOfTextAtSize(supported, line.size);
      const scale = line.advance > 0 && width > 0 ? line.advance / width : 1;
      const matrix = line.vertical
        ? setTextMatrix(0, -scale, 1, 0, line.x + line.size / 2, layout.height - line.y)
        : setTextMatrix(scale, 0, 0, 1, line.rtl ? line.x - line.advance : line.x, layout.height - line.y);
      page.pushOperators(
        beginText(), setFontAndSize(fontKey, line.size), matrix, setTextRenderingMode(TextRenderingMode.Invisible),
        PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [
          PDFName.of("Span"), pdf.context.obj({ ActualText: PDFHexString.fromText(line.text) }).toString(),
        ]),
        showText(font.encodeText(supported)),
        PDFOperator.of(PDFOperatorNames.EndMarkedContent), endText(),
      );
    }
  }
  const pdfPages = pdf.getPages();
  const destinations = layout.pages.flatMap((page, pageIndex) => (page.links ?? []).map((link) => {
    const [left, top, right, bottom] = link.rect;
    const position = link.destination;
    const dest = [pdfPages[position.page].ref, PDFName.of("XYZ"), position.left, layout.height - position.top, null];
    pdfPages[pageIndex].node.addAnnot(pdf.context.register(pdf.context.obj({
      Type: "Annot", Subtype: "Link", Border: [0, 0, 0],
      Rect: [left, layout.height - bottom, right, layout.height - top], Dest: dest,
    })));
    return { title: link.title, dest };
  }));
  if (destinations.length) {
    const outline = pdf.context.nextRef();
    const items = destinations.map(() => pdf.context.nextRef());
    destinations.forEach(({ title, dest }, index) => {
      pdf.context.assign(items[index], pdf.context.obj({
        Title: PDFHexString.fromText(title), Parent: outline, Dest: dest,
        ...(index > 0 ? { Prev: items[index - 1] } : {}),
        ...(index < items.length - 1 ? { Next: items[index + 1] } : {}),
      }));
    });
    pdf.context.assign(outline, pdf.context.obj({ Type: "Outlines", First: items[0], Last: items[items.length - 1], Count: items.length }));
    pdf.catalog.set(PDFName.of("Outlines"), outline);
  }
  return fileBlob(await pdf.save(), "application/pdf");
}

export async function imagesZip(layout: Layout, onPage?: (index: number) => void): Promise<Blob> {
  const { Zip, ZipPassThrough } = await import("fflate");
  const chunks: BlobPart[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    chunks.push(chunk);
  });
  try {
    for (let index = 0; index < layout.pages.length; index++) {
      onPage?.(index);
      const blob = await pagePng(layout, index);
      const item = new ZipPassThrough(`zanshin-page-${String(index + 1).padStart(3, "0")}.png`);
      zip.add(item);
      item.push(new Uint8Array(await blob.arrayBuffer()), true);
    }
    zip.end();
    return new Blob(chunks, { type: "application/zip" });
  } finally {
    zip.terminate();
  }
}

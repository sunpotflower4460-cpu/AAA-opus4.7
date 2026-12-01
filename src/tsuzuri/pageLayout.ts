import { graphemeSegments } from "unicode-segmenter/grapheme";
import type { Appearance, Cover } from "./model";
import { brushFamily } from "./catalog";

export type PageSize = "A5" | "A6" | "square" | "portrait";
export type Surface = "paper" | "light" | "white";
export type OutputText = { title: string; body: string };
export type BookTypesetting = {
  fontSize: number;
  lineSpacing: number;
  gutterMm: number;
  pageNumbers: boolean;
  separatePassages: boolean;
  contents: boolean;
};
export const BOOK_TYPESETTING: Readonly<BookTypesetting> = {
  fontSize: 14, lineSpacing: 1.71, gutterMm: 5, pageNumbers: true, separatePassages: false, contents: false,
};
export type LayoutOptions = {
  text: OutputText[];
  cover?: Cover;
  appearance: Appearance;
  size: PageSize;
  surface: Surface;
  book?: BookTypesetting & { contentsTitle: string; untitled: string };
};
type SidewaysRun = { start: number; end: number; rtl: boolean };
export type Line = {
  text: string; x: number; y: number; size: number; vertical: boolean; rtl: boolean; advance: number;
  sideways: SidewaysRun[];
};
export type PageSection = "cover" | "contents" | "body";
export type VerticalPunctuation = Record<"、" | "。", { right: number; top: number }>;
type PassageStart = { page: number; left: number | null; top: number };
export type ContentsLink = { title: string; destination: PassageStart; rect: [number, number, number, number] };
export type Page = {
  section: PageSection;
  lines: Line[];
  links?: ContentsLink[];
  folio?: { number: number; x: number; y: number; align: "left" | "right" };
};
export type Layout = {
  width: number; height: number; pages: Page[]; appearance: Appearance; surface: Surface;
  metadata?: { title: string; author: string };
};

export const PAGE_DIMENSIONS: Record<PageSize, readonly [number, number]> = {
  A5: [419.53, 595.28], A6: [297.64, 419.53], square: [420, 420], portrait: [360, 640],
};
export const PDF_PAGE_MARGIN = 31;
export const PDF_POINTS_PER_MM = 72 / 25.4;
const MARGIN = PDF_PAGE_MARGIN;
const CONTENTS_SIZE = 12;
const CONTENTS_FIRST_ROW = MARGIN + 59;
const CONTENTS_ROW_HEIGHT = 22;
const SIDEWAYS = /(?:https?:\/\/|www\.)[^\s]+|[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}](?:[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Mark} ]|\u200c|\u200d)*/gu;
const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;
const VERTICAL_FORMS: Record<string, string> = {
  "（": "︵", "）": "︶", "「": "﹁", "」": "﹂", "『": "﹃", "』": "﹄",
  "【": "︻", "】": "︼", "…": "︙", "―": "︱", "ー": "︱",
};
const NO_START = /^[、。，．！？）」』】〕〉》］…ー]/u;
const NO_END = /^[（「『【〔〈《［]/u;

export function isRightBindingMargin(binding: Appearance["binding"], pageIndex: number) {
  return (binding === "right") === (pageIndex % 2 === 0);
}

function font(size: number, brush: string) {
  return `${size}px ${brushFamily(brush, true)}`;
}

function* lineParts(text: string, fits: (line: string) => boolean) {
  // Wrapping first at word boundaries keeps ordinary English and URLs intact.
  for (const word of text.matchAll(/[^\s\u3000]+|[\s\u3000]+/gu)) {
    const token = word[0];
    if (fits(token)) yield token;
    else for (const { segment } of graphemeSegments(token)) yield segment;
  }
}

function* splitLine(text: string, fits: (line: string) => boolean) {
  if (text === "") {
    yield "";
    return;
  }
  let line = "";
  for (const part of lineParts(text, fits)) {
    // Spaces at a wrap point stay on the earlier line, so they never indent the next one.
    if (line && !fits(line + part) && !/^\s+$/u.test(part)) {
      const segments = [...graphemeSegments(line)];
      let cut = segments.length - 1;
      if (NO_START.test(part) || NO_END.test(segments[cut].segment)) {
        // Carry characters down until neither side of the break is prohibited, as with "。」".
        while (cut > 0 && (NO_START.test(segments[cut].segment) || NO_END.test(segments[cut - 1].segment))) cut--;
        const from = segments[cut].index;
        // Carrying only a space would indent the next line, so that break is left as it is.
        if (from > 0 && !/^\s/u.test(line.slice(from)) && fits(line.slice(from) + part)) {
          yield line.slice(0, from);
          line = line.slice(from) + part;
          continue;
        }
      }
      yield line;
      line = "";
    }
    line += part;
  }
  if (line) yield line;
}

function graphemeCount(text: string, limit = Infinity) {
  const segments = graphemeSegments(text);
  let count = 0;
  while (!segments.next().done) {
    count++;
    if (count > limit) break;
  }
  return count;
}

function firstStrongRtl(text: string) {
  const firstLetter = text.match(/\p{Letter}/u)?.[0];
  return Boolean(firstLetter && RTL.test(firstLetter));
}

function sidewaysRuns(text: string): SidewaysRun[] {
  return [...text.matchAll(SIDEWAYS)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    rtl: firstStrongRtl(match[0]),
  }));
}

function shortenContentsLine(text: string, fits: (line: string) => boolean) {
  let visible = "";
  let elided = "";
  for (const { segment } of graphemeSegments(text)) {
    const next = visible + segment;
    if (!fits(next)) return elided.trimEnd() + "…";
    visible = next;
    if (fits(visible + "…")) elided = visible;
  }
  return visible;
}

export function layoutPages(
  context: CanvasRenderingContext2D,
  { text, cover, appearance, size, surface, book }: LayoutOptions,
): Layout {
  const [width, height] = PAGE_DIMENSIONS[size];
  const vertical = appearance.direction === "vertical";
  const inline = vertical ? height : width;
  const block = vertical ? width : height;
  const bodySize = book?.fontSize ?? BOOK_TYPESETTING.fontSize;
  const bodyLeading = book?.lineSpacing ?? BOOK_TYPESETTING.lineSpacing;
  const chapterSize = Math.round(bodySize * 19 / 14);
  const gutter = (book?.gutterMm ?? 0) * PDF_POINTS_PER_MM;
  const pages: Page[] = [];
  let page: Page;
  let cursor = MARGIN;

  function margins(index: number) {
    const innerRight = isRightBindingMargin(appearance.binding, index);
    return { innerRight, left: MARGIN + (innerRight ? 0 : gutter), right: MARGIN + (innerRight ? gutter : 0) };
  }

  function nextPage(section: PageSection) {
    page = { section, lines: [] };
    pages.push(page);
    cursor = vertical && section === "body" ? margins(pages.length - 1).right : MARGIN;
  }

  function write(value: string, size: number, gap = 0, coverInset?: number) {
    const advance = size * (page.section === "body" ? bodyLeading : BOOK_TYPESETTING.lineSpacing);
    const inset = coverInset ?? MARGIN;
    const available = inline - inset * 2 - (!vertical && coverInset === undefined ? gutter : 0);
    let startOfText: PassageStart | undefined;
    context.font = font(size, appearance.brush);
    if (page.lines.length) cursor += gap;
    const glyphAdvance = size * 1.13;
    const fits = (line: string) => vertical
      ? graphemeCount(line, available / glyphAdvance) * glyphAdvance <= available
      : context.measureText(line.replace(/\t/g, "    ")).width <= available;
    for (const originalLine of value.split(/\r\n|[\r\n\u2028\u2029]/u)) {
      const isRtl = firstStrongRtl(originalLine);
      const runs = vertical ? sidewaysRuns(originalLine) : [];
      let start = 0;
      let runIndex = 0;
      for (const line of splitLine(originalLine, fits)) {
        const blockEnd = block - (vertical && page.section === "body" ? margins(pages.length - 1).left : MARGIN);
        if (page.lines.length && cursor + advance > blockEnd) nextPage(page.section);
        const { left, right } = margins(pages.length - 1);
        const end = start + line.length;
        const sideways: SidewaysRun[] = [];
        // Find runs in the source line so a URL stays sideways after wrapping.
        while (runIndex < runs.length && runs[runIndex].end <= start) runIndex++;
        for (let index = runIndex; index < runs.length && runs[index].start < end; index++) {
          const run = runs[index];
          sideways.push({ start: Math.max(0, run.start - start), end: Math.min(line.length, run.end - start), rtl: run.rtl });
        }
        const written: Line = {
          text: line, size, vertical, rtl: isRtl,
          x: vertical ? width - cursor - size : isRtl ? width - (coverInset ?? right) : coverInset ?? left,
          y: vertical ? inset : cursor + size,
          advance: vertical ? graphemeCount(line) * glyphAdvance
            : context.measureText(line.replace(/\t/g, "    ")).width,
          sideways,
        };
        page.lines.push(written);
        startOfText ??= { page: pages.length - 1,
          left: vertical ? Math.max(0, written.x - size * 2) : null,
          top: Math.max(0, written.y - (vertical ? MARGIN : size * 1.5)),
        };
        start = end;
        cursor += advance;
      }
    }
    return startOfText;
  }

  if (cover && (cover.title || cover.author || cover.date || cover.detail || cover.address || appearance.cover !== "plain")) {
    nextPage("cover");
    const plain = appearance.cover === "plain";
    const inset = plain ? Math.max(MARGIN, inline * 0.16) : MARGIN;
    cursor = block * (plain ? 0.32 : 0.22);
    if (cover.title) write(cover.title, 24, 0, inset);
    if (cover.author) write(cover.author, 14, 13, inset);
    if (cover.date) write(cover.date, 13, 8, inset);
    if (cover.detail) write(cover.detail, 14, 21, inset);
    if (cover.address) write(cover.address, 14, 13, inset);
  }
  const passages = text.filter((piece) => piece.title || piece.body);
  const contentsStart = pages.length;
  const rowsPerPage = Math.floor((height - MARGIN - CONTENTS_FIRST_ROW) / CONTENTS_ROW_HEIGHT) + 1;
  const contentsCount = book?.contents ? Math.ceil(passages.length / rowsPerPage) : 0;
  for (let index = 0; index < contentsCount; index++) nextPage("contents");

  const bodyStart = pages.length;
  nextPage("body");
  if (cover?.front) write(cover.front, bodySize);
  const targets: PassageStart[] = [];
  for (const [index, piece] of passages.entries()) {
    // Keep a short title together with the beginning of its piece.
    const remaining = block - (vertical ? margins(pages.length - 1).left : MARGIN) - cursor;
    const titleGap = index > 0 ? 13 : 0;
    const titleAndFirstLine = (chapterSize + bodySize) * bodyLeading + titleGap + 5;
    if (pages[pages.length - 1].lines.length && (book?.separatePassages ||
      (index > 0 && appearance.format === "BK03") || (piece.title && piece.body && remaining < titleAndFirstLine))) nextPage("body");
    const titleStart = piece.title ? write(piece.title, chapterSize, titleGap) : undefined;
    const bodyPage = piece.body ? write(piece.body, bodySize, piece.title ? 5 : titleGap) : undefined;
    if (contentsCount) targets.push(titleStart ?? bodyPage ?? { page: pages.length - 1, left: null, top: 0 });
  }
  if (cover?.closing) write(cover.closing, bodySize, 13);
  if (cover?.after) write(cover.after, bodySize, 21);
  if (pages.length > 1 && !pages[pages.length - 1].lines.length) pages.pop();

  if (book?.contents) {
    for (let index = 0; index < contentsCount; index++) {
      const pageIndex = contentsStart + index;
      const contentsPage = pages[pageIndex];
      const { left, right } = margins(pageIndex);
      const rightEdge = width - right;
      const horizontal = (text: string, x: number, y: number, size: number, rtl = false): Line => ({
        text, x, y, size, rtl, vertical: false, advance: context.measureText(text).width, sideways: [],
      });
      context.font = font(21, appearance.brush);
      contentsPage.lines.push(horizontal(book.contentsTitle, left, MARGIN + 26, 21));
      contentsPage.links = [];
      context.font = font(CONTENTS_SIZE, appearance.brush);
      const first = index * rowsPerPage;
      for (let current = first; current < Math.min(first + rowsPerPage, passages.length); current++) {
        const piece = passages[current];
        const title = piece.title.match(/\S[^\r\n\u2028\u2029]*/u)?.[0].trimEnd() ||
          piece.body.match(/\S[^\r\n\u2028\u2029]*/u)?.[0].trimEnd() || `${book.untitled} ${current + 1}`;
        const destination = targets[current];
        const number = String(destination.page + 1);
        const numberX = rightEdge - context.measureText(number).width;
        const titleEnd = numberX - 21;
        const text = shortenContentsLine(title, (line) => context.measureText(line).width <= titleEnd - left);
        const y = CONTENTS_FIRST_ROW + (current - first) * CONTENTS_ROW_HEIGHT;
        const rtl = firstStrongRtl(text);
        contentsPage.lines.push(horizontal(text, rtl ? titleEnd : left, y, CONTENTS_SIZE, rtl),
          horizontal(number, numberX, y, CONTENTS_SIZE));
        contentsPage.links.push({ title: text, destination, rect: [left, y - 15, rightEdge, y + 5] });
      }
    }
  }
  if (book?.pageNumbers) {
    for (let index = bodyStart; index < pages.length; index++) {
      const { innerRight } = margins(index);
      pages[index].folio = { number: index + 1, x: innerRight ? MARGIN : width - MARGIN,
        y: height - 14, align: innerRight ? "left" : "right" };
    }
  }
  return { width, height, pages, appearance, surface, metadata: book ? { title: cover?.title ?? "", author: cover?.author ?? "" } : undefined };
}

export function paintText(context: CanvasRenderingContext2D, page: Page, appearance: Appearance, punctuation?: VerticalPunctuation) {
  for (const line of page.lines) {
    context.font = font(line.size, appearance.brush);
    if (!line.vertical) {
      context.direction = line.rtl ? "rtl" : "ltr";
      context.textAlign = "start";
      context.fillText(line.text.replace(/\t/g, "    "), line.x, line.y);
      continue;
    }
    context.direction = "ltr";
    context.textAlign = "center";
    let y = line.y + line.size * 0.78;
    const interval = line.size * 1.13;
    const center = line.x + line.size / 2;
    function paintUpright(text: string) {
      for (const { segment } of graphemeSegments(text)) {
        const glyph = VERTICAL_FORMS[segment] ?? segment;
        if (glyph === "、" || glyph === "。") {
          // Place the ink in the upper-right of its vertical character cell.
          const ink = punctuation?.[glyph];
          const right = center + line.size * 0.39;
          const top = y - line.size * 0.67;
          const inkRight = (ink?.right ?? -0.2) * line.size;
          const inkTop = ink ? ink.top * line.size : -context.measureText(glyph).actualBoundingBoxAscent;
          context.fillText(glyph, right - inkRight, top - inkTop);
        } else {
          context.fillText(glyph, center, y);
        }
        y += interval;
      }
    }
    let offset = 0;
    for (const run of line.sideways) {
      paintUpright(line.text.slice(offset, run.start));
      const text = line.text.slice(run.start, run.end);
      const reserved = graphemeCount(text) * interval;
      context.save();
      context.translate(center, y - line.size * 0.75 + reserved / 2);
      context.rotate(Math.PI / 2);
      context.direction = run.rtl ? "rtl" : "ltr";
      context.fillText(text, 0, line.size * 0.3, reserved);
      context.restore();
      y += reserved;
      offset = run.end;
    }
    paintUpright(line.text.slice(offset));
  }
  if (page.folio) {
    context.save();
    context.globalAlpha *= 0.72;
    context.font = font(9.5, appearance.brush);
    context.direction = "ltr";
    context.textAlign = page.folio.align;
    context.fillText(String(page.folio.number), page.folio.x, page.folio.y);
    context.restore();
  }
}

import { expect, it, vi } from "vitest";
import { BASIC_APPEARANCE, blankCover } from "../model";
import { BOOK_TYPESETTING, layoutPages, paintText, type Line } from "../pageLayout";

const context = {
  measureText: (text: string) => ({ width: text.length * 12 }),
} as CanvasRenderingContext2D;
const book = { ...BOOK_TYPESETTING, contentsTitle: "目次", untitled: "無題" };

it("places the ink of Japanese commas and stops in the upper-right of their vertical cells", () => {
  const fillText = vi.fn<(text: string, x: number, y: number) => void>();
  const ink = vi.fn(() => ({ actualBoundingBoxAscent: -2 }));
  const canvas = { fillText, measureText: ink } as unknown as CanvasRenderingContext2D;
  const line: Line = { text: "前、後。", x: 30, y: 20, size: 14, vertical: true, rtl: false, advance: 14 * 1.13 * 4, sideways: [] };
  const marks = { "、": { right: -0.2, top: 0.15 }, "。": { right: -0.25, top: -0.24 } };
  paintText(canvas, { section: "body", lines: [line] }, BASIC_APPEARANCE, marks);

  const inkCenter = 30 + 14 / 2;
  for (const index of [1, 3]) {
    const [glyph, x, y] = fillText.mock.calls[index];
    const cellTop = line.y + index * 14 * 1.13;
    expect(glyph).toBe(line.text[index]);
    const edge = marks[glyph as keyof typeof marks];
    expect(x + edge.right * 14).toBeCloseTo(inkCenter + 14 * 0.39);
    expect(y + edge.top * 14).toBeCloseTo(cellTop + 14 * 0.11);
  }
  expect(fillText.mock.calls[2][1]).toBe(inkCenter);

  fillText.mockClear();
  ink.mockClear();
  paintText(canvas, { section: "body", lines: [{ ...line, vertical: false }] }, BASIC_APPEARANCE);
  expect(ink).not.toHaveBeenCalled();
  expect(fillText).toHaveBeenCalledExactlyOnceWith("前、後。", line.x, line.y);
});

it("keeps wrapped vertical URLs sideways without changing their original text", () => {
  const url = "https://example.test/" + "long-path/".repeat(40) + "?key=word";
  const original = `窓辺。 ${url} 次の一行。`;
  const layout = layoutPages(context, {
    text: [{ title: "", body: original }],
    appearance: { ...BASIC_APPEARANCE, direction: "vertical" }, size: "A6", surface: "white",
  });
  const lines = layout.pages.flatMap((page) => page.lines);
  const turned = lines.flatMap((line) => line.sideways.map((run) => line.text.slice(run.start, run.end)));

  expect(layout.pages.length).toBeGreaterThan(1);
  expect(turned.length).toBeGreaterThan(1);
  expect(turned.join("")).toBe(url);
  expect(lines.map((line) => line.text).join("")).toBe(original);
});

it("preserves spaces and grapheme clusters when laying out a mixed horizontal line", () => {
  const body = "  Café e\u0301 👩🏽‍💻 𠮷\u{E0100}　".repeat(12) + "  ";
  const layout = layoutPages(context, {
    text: [{ title: "", body }], appearance: BASIC_APPEARANCE, size: "A6", surface: "white",
  });
  const lines = layout.pages.flatMap((page) => page.lines);
  expect(lines.length).toBeGreaterThan(1);
  expect(lines.map((line) => line.text).join("")).toBe(body);
  expect(lines.every((line) => !line.text.startsWith("\u0301") && !line.text.endsWith("\u200d"))).toBe(true);
});

it("carries a closing pair down so no column starts with a stop or a closing bracket", () => {
  // An A6 column holds 22 characters, so the closing bracket is the first one that does not fit.
  const body = `${"あ".repeat(21)}。」${"い".repeat(30)}`;
  const layout = layoutPages(context, {
    text: [{ title: "", body }], appearance: { ...BASIC_APPEARANCE, direction: "vertical" }, size: "A6", surface: "white",
  });
  const lines = layout.pages.flatMap((page) => page.lines).map((line) => line.text);
  expect(lines.join("")).toBe(body);
  expect(lines.filter((line) => /^[、。」』）]/u.test(line))).toEqual([]);
  expect(lines.every((line) => line.length <= 22)).toBe(true);
});

it("keeps the space at a wrap point on the earlier line instead of indenting the next one", () => {
  // An A6 line holds 19 characters in this measure, so the space after the second word overflows.
  const body = "aaaaaaaaaa bbbbbbbb cccc";
  const layout = layoutPages(context, {
    text: [{ title: "", body }], appearance: BASIC_APPEARANCE, size: "A6", surface: "white",
  });
  const lines = layout.pages.flatMap((page) => page.lines).map((line) => line.text);
  expect(lines).toEqual(["aaaaaaaaaa bbbbbbbb ", "cccc"]);
});

it("does not carry a lone space down when a standalone ellipsis wraps", () => {
  const layout = layoutPages(context, {
    text: [{ title: "", body: "aaaaaaaaaa bbbbbbbb …" }], appearance: BASIC_APPEARANCE, size: "A6", surface: "white",
  });
  const lines = layout.pages.flatMap((page) => page.lines).map((line) => line.text);
  expect(lines).toEqual(["aaaaaaaaaa bbbbbbbb ", "…"]);
});

it.each(["horizontal", "vertical"] as const)("keeps a long %s cover title complete before the first body page", (direction) => {
  const title = "雨が過ぎたあとの小さな風景".repeat(30);
  const body = "この本の最初の一行。";
  const layout = layoutPages(context, {
    text: [{ title: "", body }], cover: blankCover(title),
    appearance: { ...BASIC_APPEARANCE, direction }, size: "A6", surface: "white",
  });
  const firstBody = layout.pages.findIndex((page) => page.lines.some((line) => line.text === body));
  expect(firstBody).toBeGreaterThan(1);
  expect(layout.pages[0].section).toBe("cover");
  expect(layout.pages[firstBody].section).toBe("body");

  const coverLines = layout.pages.slice(0, firstBody).flatMap((page) => page.lines);
  expect(coverLines.map((line) => line.text).join("")).toBe(title);
  const firstLine = layout.pages[firstBody].lines[0];
  const axis = direction === "vertical" ? "y" : "x";
  expect(coverLines[0][axis]).toBeGreaterThan(firstLine[axis]);
});

it.each(["horizontal", "vertical"] as const)("mirrors the binding margin in a %s book and applies body typography", (direction) => {
  const rendering = (binding: "left" | "right") => layoutPages(context, {
    text: [{ title: "", body: "First\nSecond" }, { title: "", body: "Third" }],
    appearance: { ...BASIC_APPEARANCE, direction, binding }, size: "A6", surface: "white",
    book: { ...book, separatePassages: true, gutterMm: 12, fontSize: 18, lineSpacing: 1.9 },
  });
  const left = rendering("left");
  const right = rendering("right");
  expect(left.pages.map((page) => page.folio?.align)).toEqual(["right", "left"]);
  expect(right.pages.map((page) => page.folio?.align)).toEqual(["left", "right"]);
  expect(left.pages[0].lines[0].x - right.pages[0].lines[0].x).toBeCloseTo(12 * 72 / 25.4);
  expect(right.pages[1].lines[0].x - left.pages[1].lines[0].x).toBeCloseTo(12 * 72 / 25.4);
  const [first, second] = right.pages[0].lines;
  expect(first.size).toBe(18);
  expect(direction === "horizontal" ? second.y - first.y : first.x - second.x).toBeCloseTo(18 * 1.9);
});

it("creates a numbered, linked contents section with all printed destinations after pagination", () => {
  const notes = Array.from({ length: 36 }, (_, index) => ({
    title: index === 0 ? "" : `Chapter ${index + 1}`,
    body: `Passage ${index + 1}\n${"遠くの窓に、小さな灯りが見えていた。".repeat(index === 8 ? 110 : 1)}`,
  }));
  const layout = layoutPages(context, {
    text: notes, cover: { ...blankCover("窓辺の小さな灯り"), front: "はじめに" },
    appearance: { ...BASIC_APPEARANCE, direction: "vertical", binding: "right" }, size: "A6", surface: "white",
    book: { ...book, contents: true, separatePassages: true, gutterMm: 15, fontSize: 22, lineSpacing: 2 },
  });
  const contents = layout.pages.filter((page) => page.section === "contents");
  expect(contents.length).toBeGreaterThan(1);
  const links = contents.flatMap((page) => page.links ?? []);
  expect(links).toHaveLength(notes.length);
  expect(links[0].title).toBe("Passage 1");
  for (const [index, link] of links.entries()) {
    const target = layout.pages[link.destination.page];
    expect(target.section).toBe("body");
    expect(target.lines[0].text).toBe(index === 0 ? "Passage 1" : notes[index].title);
    expect(target.folio?.number).toBe(link.destination.page + 1);
    expect(link.rect[2]).toBeLessThan(layout.width);
    expect(link.rect[3]).toBeLessThan(layout.height);
  }
  expect(contents.flatMap((page) => page.lines.filter((line) => /^\d+$/.test(line.text)).map((line) => Number(line.text))))
    .toEqual(links.map((link) => link.destination.page + 1));
  expect(layout.pages.filter((page) => page.section !== "body").every((page) => page.folio === undefined)).toBe(true);
});

it.each(["horizontal", "vertical"] as const)("points to distinct %s passages even when they share a printed page", (direction) => {
  const layout = layoutPages(context, {
    text: [{ title: "", body: "Some rain" }, { title: "", body: "A still pond" }],
    appearance: { ...BASIC_APPEARANCE, direction }, size: "A5", surface: "white",
    book: { ...book, contents: true, pageNumbers: false },
  });
  const [first, second] = layout.pages[0].links!;
  const axis = direction === "horizontal" ? "top" : "left";
  expect(first.destination.page).toBe(second.destination.page);
  expect(first.destination[axis]).not.toBe(second.destination[axis]);
  expect(layout.pages.every((page) => !page.folio)).toBe(true);
});

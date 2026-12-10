import type { UiLocale } from "../i18n/locales";
import { BRUSHES } from "../lib/brushPreference";
import type { TsuzuriCopy } from "./messages";
import { BASIC_APPEARANCE, blankCover, type Appearance } from "./model";

export const PAPERS = {
  washi: { ground: "#fbf8ef", ink: "#27231e" },
  PA01: { ground: "#f5f4ee", ink: "#272724" },
  PA02: { ground: "#f5ecd7", ink: "#2b221b" },
  PA03: { ground: "#fbfaf5", ink: "#252620" },
  PA04: { ground: "#efe9d9", ink: "#352821" },
  PA05: { ground: "#f8f2df", ink: "#2e261c" },
  PA06: { ground: "#f1e3c8", ink: "#312217" },
  PA07: { ground: "#edeedf", ink: "#27291e" },
  PA08: { ground: "#33302d", ink: "#f8f2dd" },
} as const;

export const BRUSH_FILES = {
  base: "ShipporiMincho-Regular.ttf",
  BR01: "YujiMai-Regular.ttf", BR02: "KaiseiOpti-Regular.ttf",
  BR03: "ZenKurenaido-Regular.ttf", BR04: "Yomogi-Regular.ttf",
} as const;

export const COVERS = ["plain", "CV01", "CV02", "CV03", "CV04", "CV05", "CV06"] as const;
export const FORMATS = ["BK01", "BK02", "BK03"] as const;
export const ALL_BRUSHES = [...BRUSHES, "BR01", "BR02", "BR03", "BR04"] as const;
export const PAPER_IDS = Object.keys(PAPERS) as (keyof typeof PAPERS)[];
export const PRESETS = {
  ST01: { paper: "PA01", brush: "BR04", format: "BK03", cover: "plain" },
  ST02: { paper: "PA02", brush: "BR03", format: "BK01", cover: "CV05" },
  ST03: { paper: "PA07", brush: "BR01", format: "BK02", cover: "CV04" },
  ST04: { paper: "PA03", brush: "BR02", format: "BK01", cover: "CV01" },
  ST05: { paper: "PA04", brush: "BR03", format: "BK03", cover: "CV03" },
  ST06: { paper: "PA06", brush: "tegaki", format: "BK02", cover: "CV06" },
} satisfies Record<string, Partial<Appearance>>;

export function paperId(id: string): keyof typeof PAPERS {
  return Object.prototype.hasOwnProperty.call(PAPERS, id) ? id as keyof typeof PAPERS : "washi";
}

export function freeAppearance(appearance: Appearance): Appearance {
  return { ...BASIC_APPEARANCE, direction: appearance.direction, binding: appearance.binding,
    brush: BRUSHES.some((id) => id === appearance.brush) ? appearance.brush : BASIC_APPEARANCE.brush };
}

export function sameAppearance(a: Appearance, b: Appearance): boolean {
  return a.paper === b.paper && a.brush === b.brush && a.cover === b.cover &&
    a.format === b.format && a.direction === b.direction && a.binding === b.binding && a.ink === b.ink;
}

export function requiresPurchase(appearance: Appearance): boolean {
  return !sameAppearance(appearance, freeAppearance(appearance));
}

export function brushFamily(brush: string, output = false): string {
  switch (brush) {
    case "fude": return '"Yuji Syuku", serif';
    case "boku": return '"Yuji Boku", serif';
    case "tegaki": return '"Klee One", serif';
    case "BR01":
    case "BR02":
    case "BR03":
    case "BR04": return `"Tsuzuri-${brush}", serif`;
    default: return output ? '"Tsuzuri-base", serif' : 'var(--font-mincho, serif)';
  }
}

export function paperTexture(id: string): string | undefined {
  const paper = paperId(id);
  return paper === "washi" ? undefined : `/papers/tsuzuri/${paper}.png`;
}

// Keep this tile size in step with --washi-grain-size on the reading surface.
export const WASHI_GRAIN_SIZE = 432;

export function paperGrain(id: string): string {
  return id === "PA08" ? "/papers/washi/kozo-sumi.png" : "/papers/washi/kozo.png";
}

export function paperGrainOffset(page: number) {
  return [(page * 97) % WASHI_GRAIN_SIZE, (page * 131) % WASHI_GRAIN_SIZE] as const;
}

export const PAPER_NAMES = ["paperWashi", "paper01", "paper02", "paper03", "paper04", "paper05", "paper06", "paper07", "paper08"] as const;
export const BRUSH_NAMES = ["brushMincho", "brushFude", "brushBoku", "brushTegaki", "brush01", "brush02", "brush03", "brush04"] as const;
export const COVER_NAMES = ["plain", "cover01", "cover02", "cover03", "cover04", "cover05", "cover06"] as const;
export const FORMAT_NAMES = ["format01", "format02", "format03"] as const;
export const PRESET_NAMES = ["preset01", "preset02", "preset03", "preset04", "preset05", "preset06"] as const;

export const LETTERING_SAMPLE = { title: "残心 / Zanshin", body: "ゆっくりと、こころに残しておく。\n窓の向こうに、木の影と白い月。\nA quiet thought stays. Café · 123" };

export const SAMPLE_IDS = ["scenes", "month"] as const;
export type SampleId = (typeof SAMPLE_IDS)[number];

const SAMPLE_BOOKS = {
  scenes: {
    title: "sampleA",
    preset: "ST03",
    passages: {
      ja: ["風がやんだあとも、葉だけが少し揺れていた。", "帰り道のパン屋。今日は灯りがついていた。", "うまく言えないまま、ここに置いておく。", "続きは、また。"],
      en: ["The wind fell still. Only a few leaves kept moving.", "The bakery on my way home had its lights on today.", "I can’t quite put it into words. I’ll leave it here for now.", "More, another time."],
    },
  },
  month: {
    title: "sampleB",
    preset: "ST04",
    passages: {
      ja: ["月が細かった。", "雨の午後、椅子を窓際に寄せた。\n遠くで電車の音がして、思い出しかけていたことをもう一度書いた。", "・新しい紙\n・湯気の立つお茶\n・窓を少し開ける", "A corner of the sky.\nまだ言葉にならない。"],
      en: ["The moon was a sliver.", "I moved the chair to the window on a rainy afternoon.\nA train sounded in the distance, and I wrote down what I had almost remembered.", "• Fresh paper\n• A cup of steaming tea\n• The window ajar", "A corner of the sky.\nまだ言葉にならない。"],
    },
  },
} as const;

export function sampleBook(id: SampleId, locale: UiLocale, c: TsuzuriCopy, basicOnly = false) {
  const sample = SAMPLE_BOOKS[id];
  const appearance: Appearance = {
    ...BASIC_APPEARANCE,
    direction: locale === "ja" ? "vertical" : "horizontal",
    binding: locale === "ja" ? "right" : "left",
    ...PRESETS[sample.preset],
  };
  return {
    cover: blankCover(c[sample.title]),
    appearance: basicOnly ? freeAppearance(appearance) : appearance,
    pieces: sample.passages[locale].map((body) => ({ title: "", body })),
  };
}

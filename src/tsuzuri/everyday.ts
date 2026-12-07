import { useEffect, useSyncExternalStore, type CSSProperties } from "react";
import { loadBrushFont } from "../lib/brushFonts";
import { readDisplaySetting, writeDisplaySetting } from "../lib/displayStorage";
import { notePaperPosition } from "../lib/inkJitter";
import { brushFamily, paperGrain, paperId, paperTexture, PAPERS } from "./catalog";

const KEY = "zanshin.prefs.everyday-materials.v1";
export type Everyday = { paper: string; brush: string | null; write: boolean; subdued: boolean; dark: boolean };
const DEFAULT: Everyday = { paper: "washi", brush: null, write: false, subdued: false, dark: false };
const listeners = new Set<() => void>();
let current: Everyday | undefined;

function read() {
  if (current !== undefined) return current;
  const entry = readDisplaySetting(KEY).value;
  try {
    const value: Partial<Everyday> = JSON.parse(entry ?? "{}");
    current = {
      paper: typeof value.paper === "string" ? value.paper : "washi",
      brush: typeof value.brush === "string" ? value.brush : null,
      write: value.write === true, subdued: value.subdued === true, dark: value.dark === true,
    };
  } catch {
    current = DEFAULT;
  }
  return current;
}

export function useEveryday() {
  return useSyncExternalStore(subscribe, read, () => DEFAULT);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function saveEveryday(value: Everyday): boolean {
  if (!writeDisplaySetting(KEY, JSON.stringify(value))) return false;
  current = value;
  listeners.forEach((listener) => listener());
  return true;
}

export function clearEverydayBrush(): boolean {
  const previous = read();
  if (previous.brush === null) return true;
  const next = { ...previous, brush: null };
  const saved = writeDisplaySetting(KEY, JSON.stringify(next));
  current = next;
  listeners.forEach((listener) => listener());
  return saved;
}

export function useEverydaySurface(writing: boolean, noteId: string) {
  const prefs = useEveryday();
  const paper = PAPERS[paperId(prefs.paper)];
  const texture = paperTexture(prefs.paper);
  const brush = !writing || prefs.write ? prefs.brush : null;
  useEffect(() => {
    if (brush) void loadBrushFont(brush);
  }, [brush]);
  const showTexture = !prefs.subdued && !prefs.dark;
  const style = {
    "--note-paper-position": notePaperPosition(noteId),
    "--ts-everyday-paper": prefs.dark ? "#262320" : paper.ground,
    "--ts-everyday-ink": prefs.dark ? "#fff8e8" : paper.ink,
    "--ts-everyday-edge": showTexture ? "var(--washi-edge)" : "none",
    "--ts-everyday-grain": showTexture ? `url("${paperGrain(prefs.paper)}")` : "none",
    "--ts-everyday-texture": texture && showTexture ? `url("${texture}")` : "none",
    "--font-brush": brush ? brushFamily(brush) : undefined,
  } as CSSProperties;
  return { "data-ts-everyday": texture || !showTexture ? "" : undefined, style };
}

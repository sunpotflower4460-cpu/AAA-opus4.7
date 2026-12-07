import { Capacitor } from "@capacitor/core";
import { readDataEpoch } from "../lib/dataEpoch";
import { readNativeText, removeNativeText, writeNativeText } from "./nativeStorage";

const MARKER = "zanshin/erase.pending.v1";

export async function markNativeErase(id: string) {
  if (Capacitor.isNativePlatform()) await writeNativeText(MARKER, id);
}

export async function clearNativeEraseMarker() {
  if (Capacitor.isNativePlatform()) await removeNativeText(MARKER);
}

export async function resumeInterruptedErase(): Promise<boolean> {
  let id: string | null = null;
  try {
    const state = readDataEpoch();
    if (state.erasing) id = state.id;
  } catch {
    // The normal notes recovery path handles unreadable browser storage.
  }
  if (id === null && Capacitor.isNativePlatform()) id = await readNativeText(MARKER);
  if (!id) return false;
  const { eraseAllData } = await import("./erase");
  await eraseAllData(id);
  return true;
}

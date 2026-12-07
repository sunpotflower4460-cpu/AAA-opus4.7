import { markDataErase } from "../lib/dataEpoch";
import { eraseNativeNoteData } from "../lib/nativeDurableSnapshot";
import { eraseLocalNoteData } from "../lib/storage";
import { drainExports } from "./exportFile";
import { newId } from "./model";
import { eraseNativeBooksAndExports } from "./nativeFiles";
import { clearNativeEraseMarker, markNativeErase } from "./eraseMarker";
import { eraseLibrary } from "./repository";

let active: Promise<void> | null = null;

export function eraseAllData(receivedId?: string): Promise<void> {
  if (active) return active;
  const id = receivedId ?? newId();
  markDataErase(id, true);
  active = (async () => {
    await markNativeErase(id);
    await drainExports();
    await eraseNativeBooksAndExports();
    await eraseNativeNoteData();
    await eraseLibrary();
    eraseLocalNoteData();
    await clearNativeEraseMarker();
    markDataErase(id, false);
  })().finally(() => {
    active = null;
  });
  return active;
}

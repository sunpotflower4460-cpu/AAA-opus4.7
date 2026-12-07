import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { dataWriteAllowed } from "../lib/dataEpoch";
import type { Library } from "./model";
import { confirmLibraryMirror, readLibraryRecords, sameLibrary, stamp } from "./repository";
import { validLibrary } from "./validation";
import { isMissingFile, readNativeText, removeNativeText, writeNativeText } from "./nativeStorage";

const CURRENT = "zanshin/books.snapshot.v1.json";
const PREVIOUS = "zanshin/books.snapshot.previous.v1.json";
const DAMAGED = "zanshin/books.snapshot.damaged.v1.json";
export const EXPORT_DIRECTORY = "zanshin-exports";
let pending: Promise<unknown> = Promise.resolve();

function decode(raw: string | null): Library | null {
  if (raw === null) return null;
  const saved: unknown = JSON.parse(raw);
  if (!validLibrary(saved)) throw new Error("invalidLibrary");
  return saved;
}

export async function nativeLibraryCheck(current?: Library) {
  if (!Capacitor.isNativePlatform()) return null;
  await pending;
  const actual = await readNativeText(CURRENT);
  let prior: Library | null;
  try {
    prior = decode(actual);
  } catch {
    const previous = decode(await readNativeText(PREVIOUS));
    if (previous) return previous;
    throw new Error("invalidLibrary");
  }
  if (!prior) {
    const previous = decode(await readNativeText(PREVIOUS));
    if (previous && (!current || !sameLibrary(current, previous))) return previous;
    if (current && !await mirrorLibrary(current, undefined, true)) throw new Error("nativeBackupFailed");
    return null;
  }
  if (!current) return prior;
  if (sameLibrary(current, prior)) return null;
  const { mirrored, previous } = await readLibraryRecords();
  const knownPrevious = mirrored === stamp(prior) || (previous && sameLibrary(previous, prior));
  if (prior.libraryId !== current.libraryId || prior.storeRevision >= current.storeRevision || !knownPrevious) return prior;
  if (!await mirrorLibrary(current, undefined, false)) throw new Error("nativeBackupFailed");
  return null;
}

export function mirrorLibrary(library: Library, epoch?: string | null, allowMissing = true): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve(true);
  const operation = pending.then(async () => {
    if (!dataWriteAllowed(epoch)) return false;
    const records = await readLibraryRecords();
    if (!records.current || !sameLibrary(records.current, library)) return false;
    const raw = await readNativeText(CURRENT);
    let current: Library | null;
    try {
      current = decode(raw);
    } catch {
      // After explicit adoption, preserve the unreadable bytes in the existing previous file.
      if (records.mirrored !== stamp(library)) return false;
      current = null;
    }
    if (current && sameLibrary(current, library)) {
      if (epoch !== undefined) await confirmLibraryMirror(library, epoch);
      return true;
    }
    const expresslyAdopted = records.mirrored === stamp(library);
    if (current && !expresslyAdopted &&
      (current.libraryId !== library.libraryId || current.storeRevision >= library.storeRevision ||
      (stamp(current) !== records.mirrored && (!records.previous || !sameLibrary(current, records.previous))))) return false;
    if (!current && !allowMissing) return false;
    if (raw !== null) {
      // Preserve the previous generation or the original unreadable bytes.
      if (current) await writeNativeText(PREVIOUS, raw);
      else {
        const saved = await readNativeText(DAMAGED);
        const copies: string[] = saved === null ? [] : JSON.parse(saved);
        if (!copies.includes(raw)) await writeNativeText(DAMAGED, JSON.stringify([...copies, raw]));
      }
    }
    await writeNativeText(CURRENT, JSON.stringify(library));
    if (epoch !== undefined) await confirmLibraryMirror(library, epoch);
    return true;
  });
  pending = operation.catch(() => {});
  return operation.catch(() => false);
}

export async function readNativeBookRecoveryCopies(): Promise<string | null> {
  return Capacitor.isNativePlatform() ? readNativeText(DAMAGED) : null;
}

export async function eraseNativeBooksAndExports() {
  if (!Capacitor.isNativePlatform()) return;
  await pending;
  await removeNativeText(CURRENT);
  await removeNativeText(PREVIOUS);
  await removeNativeText(DAMAGED);
  try {
    await Filesystem.rmdir({ path: EXPORT_DIRECTORY, directory: Directory.Cache, recursive: true });
  } catch (error) {
    if (!isMissingFile(error)) throw error;
  }
}

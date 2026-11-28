import { Capacitor, registerPlugin } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { graphemeSegments } from "unicode-segmenter/grapheme";
import { dataWriteAllowed } from "../lib/dataEpoch";
import { newId } from "./model";
import { EXPORT_DIRECTORY } from "./nativeFiles";
import type { PageSize } from "./pageLayout";

const bridge = registerPlugin<{ shareFile(options: { path: string; size: number }): Promise<{ completed: boolean }> }>("ZanshinTsuzuri");
const WRITE_CHUNK_BYTES = 256 * 1024;
const SAFE_FILE_NAME = /^[\p{L}\p{M}\p{N}_-]+\.(pdf|png|txt|json|zip)$/u;
const textEncoder = new TextEncoder();
let active = Promise.resolve();
const objectUrls = new Set<string>();

export function drainExports() {
  return active.then(() => {
    objectUrls.forEach((url) => URL.revokeObjectURL(url));
    objectUrls.clear();
  });
}

export function fileBlob(bytes: Uint8Array<ArrayBufferLike>, type: string): Blob {
  const view = bytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : new Uint8Array(bytes);
  return new Blob([view], { type });
}

export function bookPdfFileName(title: string, size: PageSize, editionId?: string) {
  const safe = title.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}_-]+/gu, "-").replace(/^[-_]+|[-_]+$/g, "");
  let stem = "";
  let bytes = 0;
  for (const { segment } of graphemeSegments(safe)) {
    bytes += textEncoder.encode(segment).length;
    if (bytes > 116) break;
    stem += segment;
  }
  const id = editionId?.replace(/[^a-z0-9]/gi, "").slice(0, 8);
  const fallback = id ? `zanshin-book-${id}` : "zanshin-book";
  return `${/[\p{L}\p{N}]/u.test(stem) ? stem.replace(/[-_]+$/, "") : fallback}-${size}.pdf`;
}

function requireWritableEpoch(epoch: string | null) {
  if (!dataWriteAllowed(epoch)) throw new Error("exportFailed");
}

function encodeChunk(bytes: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

async function stageFile(file: Blob, path: string, epoch: string | null) {
  const directory = Directory.Cache;
  const partial = `${path}.partial`;
  let start = 0;
  do {
    requireWritableEpoch(epoch);
    const bytes = new Uint8Array(await file.slice(start, start + WRITE_CHUNK_BYTES).arrayBuffer());
    const data = encodeChunk(bytes);
    requireWritableEpoch(epoch);
    if (start === 0) await Filesystem.writeFile({ path: partial, data, directory, recursive: true });
    else await Filesystem.appendFile({ path: partial, data, directory });
    start += WRITE_CHUNK_BYTES;
  } while (start < file.size);
  const written = await Filesystem.stat({ path: partial, directory });
  if (written.type !== "file" || written.size !== file.size) throw new Error("exportFailed");
  requireWritableEpoch(epoch);
  await Filesystem.rename({ from: partial, to: path, directory });
}

export async function offerFile(file: Blob, name: string, epoch: string | null) {
  requireWritableEpoch(epoch);
  if (!SAFE_FILE_NAME.test(name) || textEncoder.encode(name).length > 140) throw new Error("exportFailed");
  if (file.size === 0 && !name.endsWith(".txt")) throw new Error("exportFailed");
  if (!Capacitor.isNativePlatform()) {
    const url = URL.createObjectURL(file);
    objectUrls.add(url);
    const link = document.createElement("a");
    link.download = name;
    link.href = url;
    link.hidden = true;
    document.body.append(link);
    try {
      link.click();
    } catch (error) {
      objectUrls.delete(url);
      URL.revokeObjectURL(url);
      throw error;
    } finally {
      link.remove();
    }
    window.setTimeout(() => {
      if (objectUrls.delete(url)) URL.revokeObjectURL(url);
    }, 30_000);
    return "downloadOffered" as const;
  }
  const operation = active.then(async () => {
    requireWritableEpoch(epoch);
    const folder = `${EXPORT_DIRECTORY}/${newId()}`;
    const path = `${folder}/${name}`;
    try {
      await stageFile(file, path, epoch);
      requireWritableEpoch(epoch);
      const result = await bridge.shareFile({ path, size: file.size });
      return result.completed ? "shareFinished" as const : "shareClosed" as const;
    } finally {
      await Filesystem.rmdir({ path: folder, directory: Directory.Cache, recursive: true }).catch(() => {});
    }
  });
  active = operation.then(() => {}, () => {});
  return operation;
}

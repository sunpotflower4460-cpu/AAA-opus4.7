import { parseValidNotesSnapshot, saveNotes } from "../lib/storage";
import { persistNativeDurableSnapshot } from "../lib/nativeDurableSnapshot";
import type { Note } from "../types/note";
import { newId, type BookDraft, type BookEdition, type Library } from "./model";
import { mirrorLibrary } from "./nativeFiles";
import { finishJournal, withRestoreJournal, type RestoreJournal } from "./repository";
import { validLibrary } from "./validation";

export type Archive = {
  format: "zanshin.backup";
  schemaVersion: 1;
  exportedAt: string;
  notes: Note[];
  library: Library;
};

export function makeArchive(notes: Note[], library: Library): Archive {
  return { format: "zanshin.backup", schemaVersion: 1, exportedAt: new Date().toISOString(), notes, library };
}

export function readArchive(raw: string): Archive {
  let value: Partial<Archive> | null;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("invalidArchive");
  }
  if (value?.format !== "zanshin.backup") throw new Error("invalidArchive");
  if (value.schemaVersion !== 1) throw new Error("archiveVersion");
  const notes = parseValidNotesSnapshot(JSON.stringify(value.notes ?? null));
  if (!notes || !validLibrary(value.library) || typeof value.exportedAt !== "string" ||
    !Number.isFinite(Date.parse(value.exportedAt))) throw new Error("invalidArchive");
  return { format: value.format, schemaVersion: 1, exportedAt: value.exportedAt, notes, library: value.library };
}

export function planRestore(notes: Note[], library: Library, archive: Archive) {
  const locals = new Map(notes.map((note) => [note.id, note]));
  const noteIds = new Map<string, string>();
  const additions: Note[] = [];
  let conflicts = 0;
  for (const note of archive.notes) {
    const existing = locals.get(note.id);
    if (existing && JSON.stringify(existing) === JSON.stringify(note)) {
      noteIds.set(note.id, note.id);
      continue;
    }
    const copy = existing && notes.find((item) => JSON.stringify({ ...item, id: note.id }) === JSON.stringify(note));
    if (copy) {
      noteIds.set(note.id, copy.id);
      continue;
    }
    const id = existing ? newId() : note.id;
    if (existing) conflicts++;
    noteIds.set(note.id, id);
    additions.push({ ...note, id });
  }

  const incoming = archive.library;
  // An item that is already here, byte for byte, is left alone. Only different content is added.
  const here = <T extends { id: string }>(local: readonly T[], view: (item: T) => unknown = (item) => item) => {
    const known = new Map(local.map((item) => [item.id, JSON.stringify(view(item))]));
    return (item: T) => known.get(item.id) === JSON.stringify(view(item));
  };
  const hasSnapshot = here(library.snapshots);
  const keptSnapshots = new Set(incoming.snapshots.filter(hasSnapshot).map((item) => item.id));
  const textHere = (id: string | null) => id === null || keptSnapshots.has(id);
  const linkNote = (localId: string | null) => localId === null ? null : noteIds.get(localId) ?? null;
  // A passage may still point at its original note, or at the copy an earlier restore made of it.
  const relink = <T extends { passages: { localNoteId: string | null }[] }>(item: T) => ({
    ...item, passages: item.passages.map((piece) => ({ ...piece, localNoteId: linkNote(piece.localNoteId) })),
  });
  const editionHere = here(library.editions);
  const hasEdition = (item: BookEdition) => editionHere(item) || editionHere(relink(item) as BookEdition);
  // The reading position is not content, so moving it does not make a second book.
  const hasBook = here(library.books, (item) => ({ ...item, bookmark: null }));
  const keptBooks = new Set(incoming.books.filter((book) => hasBook(book) &&
    incoming.editions.every((edition) => edition.bookId !== book.id || (hasEdition(edition) &&
      edition.passages.every((piece) => textHere(piece.textSnapshotId) && textHere(piece.sourceBaseSnapshotId))))
  ).map((item) => item.id));
  // A draft's inline source copy receives a fresh ID on every restore, so that ID is not compared.
  const draftHere = here(library.drafts, (item) => ({
    ...item, passages: item.passages.map((piece) => ({
      ...piece, sourceBase: piece.sourceBase && { ...piece.sourceBase, id: "" },
    })),
  }));
  const hasDraft = (item: BookDraft) => draftHere(item) || draftHere(relink(item) as BookDraft);
  const hasPreset = here(library.presets);
  const newBooks = incoming.books.filter((item) => !keptBooks.has(item.id));
  const newEditions = incoming.editions.filter((item) => !keptBooks.has(item.bookId));
  const newSnapshots = incoming.snapshots.filter((item) => !keptSnapshots.has(item.id));
  const newDrafts = incoming.drafts.filter((item) => !((item.bookId === null || keptBooks.has(item.bookId)) &&
    hasDraft(item) && item.passages.every((piece) => textHere(piece.previousTextId))));
  const newPresets = incoming.presets.filter((item) => !hasPreset(item));
  const reserve = (existing: readonly { id: string }[], all: readonly { id: string }[], added: readonly { id: string }[]) => {
    const used = new Set(existing.map((item) => item.id));
    const ids = new Map(all.map((item) => [item.id, item.id]));
    for (const item of added) {
      if (!used.has(item.id)) continue;
      conflicts++;
      ids.set(item.id, newId());
    }
    return ids;
  };
  const bookIds = reserve(library.books, incoming.books, newBooks);
  const editions = reserve(library.editions, incoming.editions, newEditions);
  const snapshots = reserve(library.snapshots, incoming.snapshots, newSnapshots);
  const draftIds = reserve(library.drafts, incoming.drafts, newDrafts);
  const presetIds = reserve(library.presets, incoming.presets, newPresets);
  const remap = (map: Map<string, string>, id: string | null) => id === null ? null : map.get(id)!;
  // Inline draft sources may already be referenced by imported editions.
  const draftSources = new Map<string, string>();
  const merged: Library = {
    ...library,
    books: [...library.books, ...newBooks.map((item) => ({
      ...item, id: bookIds.get(item.id)!, editionId: editions.get(item.editionId)!,
    }))],
    editions: [...library.editions, ...newEditions.map((item) => ({
      ...item, id: editions.get(item.id)!, bookId: bookIds.get(item.bookId)!,
      passages: item.passages.map((piece) => ({
        ...piece, textSnapshotId: snapshots.get(piece.textSnapshotId)!,
        sourceBaseSnapshotId: remap(snapshots, piece.sourceBaseSnapshotId), localNoteId: linkNote(piece.localNoteId),
      })),
    }))],
    snapshots: [...library.snapshots, ...newSnapshots.map((item) => ({ ...item, id: snapshots.get(item.id)! }))],
    drafts: [...library.drafts, ...newDrafts.map((item) => ({
      ...item, id: draftIds.get(item.id)!, bookId: remap(bookIds, item.bookId), baseEditionId: remap(editions, item.baseEditionId),
      passages: item.passages.map((piece) => {
        const source = piece.sourceBase;
        // A draft is allowed to contain its own copy even when its source shares an ID.
        const sourceId = source ? draftSources.get(source.id) ?? newId() : null;
        if (source && sourceId) draftSources.set(source.id, sourceId);
        return {
          ...piece, previousTextId: remap(snapshots, piece.previousTextId), localNoteId: linkNote(piece.localNoteId),
          sourceBase: source && sourceId ? { ...source, id: sourceId } : null,
        };
      }),
    }))],
    presets: [...library.presets, ...newPresets.map((item) => ({ ...item, id: presetIds.get(item.id)! }))],
    hiddenSamples: [...new Set([...library.hiddenSamples, ...incoming.hiddenSamples])],
  };
  return {
    baseLibrary: library,
    journal: {
      id: newId(), baseNotes: notes, nextNotes: [...notes, ...additions],
      bookIds: newBooks.map((item) => bookIds.get(item.id)!), draftIds: newDrafts.map((item) => draftIds.get(item.id)!),
    } satisfies RestoreJournal,
    addedNotes: additions.length, addedBooks: newBooks.length, conflicts, library: merged,
  };
}

export function replanRestoreNotes(notes: Note[], library: Library, pending: RestoreJournal) {
  const originals = new Set(pending.baseNotes.map((note) => note.id));
  const imported = pending.nextNotes.filter((note) => !originals.has(note.id));
  const existing = new Map(notes.map((note) => [note.id, note]));
  const redirects = new Map<string, string>();
  const additions: Note[] = [];
  for (const note of imported) {
    const current = existing.get(note.id);
    if (JSON.stringify(current) === JSON.stringify(note)) continue;
    const id = current ? newId() : note.id;
    if (current) redirects.set(note.id, id);
    additions.push({ ...note, id });
  }
  const patch = <T extends { localNoteId: string | null }>(piece: T) => {
    const redirect = piece.localNoteId ? redirects.get(piece.localNoteId) : undefined;
    return redirect ? { ...piece, localNoteId: redirect } : piece;
  };
  const revised = {
    ...library,
    editions: library.editions.map((edition) => pending.bookIds.includes(edition.bookId)
      ? { ...edition, passages: edition.passages.map(patch) } : edition),
    drafts: library.drafts.map((draft) => pending.draftIds.includes(draft.id)
      ? { ...draft, passages: draft.passages.map(patch) } : draft),
  };
  return {
    baseLibrary: library,
    library: revised,
    journal: { ...pending, id: newId(), baseNotes: notes, nextNotes: [...notes, ...additions] },
    addedNotes: additions.length, addedBooks: 0, conflicts: redirects.size,
  };
}

export async function applyRestoreNotes(id: string, epoch: string | null, synced: (notes: Note[]) => void) {
  const library = await withRestoreJournal(id, epoch, (_journal, saved) => saved);
  if (!await mirrorLibrary(library, epoch)) throw new Error("restoreIncomplete");

  const nextNotes = await withRestoreJournal(id, epoch, ({ baseNotes, nextNotes }) => {
    const result = saveNotes(nextNotes, { expectedNotes: baseNotes, writerId: id, dataEpoch: epoch });
    // Resuming after the primary write uses the same bytes, including if IDB cleanup failed.
    const alreadyApplied = !result.ok &&
      saveNotes(nextNotes, { expectedNotes: nextNotes, writerId: id, dataEpoch: epoch }).ok;
    if (!result.ok && !alreadyApplied) throw new Error("restoreIncomplete");
    return nextNotes;
  });
  synced(nextNotes);
  if (!await persistNativeDurableSnapshot(nextNotes, epoch)) throw new Error("restoreIncomplete");
  await finishJournal(id, epoch);
}

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { getDraftRescue, getRescueNotes } from "../lib/draftRescue";
import { messages } from "../lib/i18n";
import { STORAGE_KEY_FOR_TESTING } from "../lib/storage";
import { makeArchive, planRestore, readArchive, replanRestoreNotes } from "../tsuzuri/backup";
import { donePages, doneThemeDay, isPageDay, pageWeek } from "../tsuzuri/doneDays";
import { tsuzuriMessages } from "../tsuzuri/messages";
import { emptyLibrary } from "../tsuzuri/model";
import type { Note } from "../types/note";

const access = vi.hoisted(() => ({ displayed: false, verified: false }));
vi.mock("../tsuzuri/entitlements", async (original) => ({
  ...await original<typeof import("../tsuzuri/entitlements")>(),
  useEntitlement: () => ({ state: access.displayed ? "verified" : "unowned", salesAvailable: false }),
  hasVerifiedPurchase: () => access.verified,
}));

const c = tsuzuriMessages.ja;
const copy = messages.ja;
const body = "  cafe\u0301、ひと仕事。\n\n👨‍👩‍👧‍👦  ";
const ordinary: Note = {
  id: "ordinary", title: "", body: "普通のメモ", isFavorite: false,
  createdAt: "2026-05-12T11:00:00Z", updatedAt: "2026-05-12T11:00:00Z",
};
const history = { ...ordinary, id: "entry", doneOn: "2024-02-29", body, futureField: { keep: 1 } };
const theme = { ...ordinary, id: "theme", doneThemeFor: history.doneOn, title: "  Cafe\u0301　を淹れる日 👩🏽‍💻  ", body: "" };
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Done Notebook", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    access.displayed = false;
    access.verified = false;
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  function render() { act(() => root.render(<App />)); }
  function click(element: HTMLElement) { act(() => element.click()); }
  function button(label: string) {
    const target = Array.from(host.querySelectorAll("button")).find((item) =>
      !item.closest("[hidden]") && (item.getAttribute("aria-label") === label || item.textContent?.replace(/^＋/u, "").trim() === label));
    if (!target) throw new Error(`Missing button: ${label}`);
    return target;
  }
  function type(selector: string, value: string) {
    const el = host.querySelector<HTMLTextAreaElement | HTMLInputElement>(selector)!;
    const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    act(() => {
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  function start(notes = [ordinary]) {
    localStorage.setItem(STORAGE_KEY_FOR_TESTING, JSON.stringify(notes));
    render();
    click(button(c.doneNotebook));
  }
  const saved = (): Note[] => JSON.parse(localStorage.getItem(STORAGE_KEY_FOR_TESTING)!);
  const flush = () => act(() => vi.advanceTimersByTime(800));

  it("keeps practice on its chosen page in memory and leaves personal notes intact", () => {
    start();
    type('input[type="date"]', "2024-02-29");
    click(button(c.doneTry));
    type("#dn-trial", body);
    type('input[type="date"]', "2024-03-01");
    click(button(c.doneTry));
    type("#dn-trial", "別の日");
    type('input[type="date"]', "2024-02-29");
    expect(host.querySelector<HTMLTextAreaElement>("#dn-trial")?.value).toBe(body);
    click(button(c.doneTrialAdd));
    expect(host.querySelector(".dn-words")?.textContent).toBe(body);
    flush();
    expect(saved()).toEqual([ordinary]);
    click(button(c.doneHome));
    click(button(c.doneNotebook));
    type('input[type="date"]', "2024-02-29");
    expect(host.querySelector(".dn-empty")?.textContent).toBe(c.doneEmpty);
  });

  it("lets a sample day have a theme without touching personal storage", () => {
    start();
    type('input[type="date"]', history.doneOn);
    click(button(c.doneAddTheme));
    type("#dn-theme-text", theme.title);
    click(button(c.doneSaveTheme));
    click(button(c.doneHistory));
    type('input[type="search"]', "CAFÉ を");
    expect(host.querySelector(".dn-history-theme")?.textContent).toContain("Cafe\u0301　を");
    expect(host.querySelector(".dn-history-count")?.textContent).toBe("0件の記録");
    flush();
    expect(saved()).toEqual([ordinary]);
    click(button(c.doneHome));
    click(button(c.doneNotebook));
    type('input[type="date"]', history.doneOn);
    expect(host.querySelector(".dn-theme-heading")).toBeNull();
  });

  it("keeps an optional theme on a title-only day, including editing and Undo after revocation", () => {
    access.displayed = access.verified = true;
    start([]);
    type('input[type="date"]', history.doneOn);
    click(button(c.doneAddTheme));
    flush();
    expect(saved()).toEqual([]);
    type("#dn-theme-text", theme.title);
    click(button(c.doneSaveTheme));
    flush();
    expect(saved()[0]).toMatchObject({ title: theme.title, body: "", doneThemeFor: history.doneOn });
    expect(host.querySelector(".dn-count")?.textContent).toBe("0件の記録");
    expect(host.querySelector(".dn-theme-heading")?.textContent).toBe(theme.title);
    click(button(c.doneHome));
    expect(host.querySelector("[data-note-id]")).toBeNull();
    expect(host.querySelector('input[type="search"]')).toBeNull();
    access.displayed = access.verified = false;
    click(button(c.doneNotebook));
    type('input[type="date"]', history.doneOn);
    click(button(c.doneEditTheme));
    type("#dn-theme-text", " ");
    click(button(c.doneRemoveTheme));
    flush();
    expect(saved()).toEqual([]);
    click(button(copy.undoDelete));
    flush();
    expect(host.querySelector(".dn-theme-heading")?.textContent).toBe(theme.title);
    expect(saved()[0].title).toBe(theme.title);
  });

  it("browses newest dates by month and finds words beyond the preview without changing originals", () => {
    const newer = { ...history, id: "new", doneOn: "2025-01-02", body: "別の日の記録" };
    const prefix = { ...history, id: "first", body: "最初の記録", createdAt: "2026-05-12T08:00:00Z" };
    const middle = { ...prefix, id: "second", body: "ふたつめの記録" };
    const notes = [ordinary, prefix, middle, history, theme, newer];
    start(notes);
    click(button(c.doneHistory));
    const rows = () => Array.from(host.querySelectorAll<HTMLButtonElement>("button[data-history-day]"));
    expect(rows().map((row) => row.dataset.historyDay)).toEqual([newer.doneOn, history.doneOn]);
    expect(host.querySelectorAll(".dn-month")).toHaveLength(2);
    expect(rows()[1].textContent).not.toContain("ひと仕事");
    type('input[type="search"]', "ひと仕事");
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain("ひと仕事");
    click(rows()[0]);
    expect(host.querySelector(".dn-page-head time")?.getAttribute("datetime")).toBe(history.doneOn);
    expect(host.querySelectorAll(".dn-entries li")).toHaveLength(3);
    click(button(c.doneHistory));
    expect(host.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe("ひと仕事");
    type('input[type="search"]', "CAFE");
    expect(rows()).toHaveLength(0);
    expect(host.querySelector(".dn-history-empty")?.textContent).toBe(c.doneNoResults);
    expect(saved()).toEqual(notes);
  });

  it("holds the theme editor text when a separate window changes the same day's theme", () => {
    start([history, theme]);
    type('input[type="date"]', history.doneOn);
    click(button(c.doneEditTheme));
    type("#dn-theme-text", "この画面の入力");
    const remote = [history, { ...theme, title: "別画面で保存したテーマ" }];
    const newValue = JSON.stringify(remote);
    act(() => {
      localStorage.setItem(STORAGE_KEY_FOR_TESTING, newValue);
      window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY_FOR_TESTING, newValue }));
    });
    click(button(c.doneSaveTheme));
    expect(host.querySelector(".dn-theme-error")?.textContent).toContain(c.doneThemeChanged);
    expect(host.querySelector<HTMLTextAreaElement>("#dn-theme-text")?.value).toBe("この画面の入力");
    expect(button(copy.copyTitle)).toBeDefined();
    flush();
    expect(saved()).toEqual(remote);
  });

  it("keeps an accepted theme available for rescue and retry if the main snapshot write fails", () => {
    start([history, theme]);
    type('input[type="date"]', history.doneOn);
    click(button(c.doneEditTheme));
    const write = Storage.prototype.setItem;
    const quota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === STORAGE_KEY_FOR_TESTING) throw new DOMException("Full", "QuotaExceededError");
      write.call(this, key, value);
    });
    type("#dn-theme-text", body);
    click(button(c.doneSaveTheme));
    flush();
    expect(saved()).toEqual([history, theme]);
    expect(getRescueNotes(getDraftRescue()).map(({ note }) => note.title)).toContain(body);
    quota.mockRestore();
    click(button(copy.retrySave));
    expect(saved().find(doneThemeDay)).toEqual({ ...theme, title: body, updatedAt: expect.any(String) });
    expect(saved().find((note) => note.id === history.id)).toEqual(history);
  });

  it("checks ownership at creation, skips untouched pages, and protects in-flight writing when entitlement changes", () => {
    access.displayed = true;
    start();
    type('input[type="date"]', "2024-02-29");
    click(button(c.doneWrite));
    expect(host.querySelector(".writing-textarea")).toBeNull();
    access.verified = true;
    click(button(c.doneWrite));
    flush();
    expect(saved()).toEqual([ordinary]);
    expect(button(copy.deleteNote).disabled).toBe(true);
    click(button(c.doneBack));
    click(button(c.doneWrite));
    access.displayed = access.verified = false;
    render();
    type(".writing-textarea", body);
    flush();
    const entry = saved()[0];
    expect(entry).toMatchObject({ body, doneOn: "2024-02-29", title: "" });
    expect(entry.createdAt.slice(0, 10)).not.toBe(entry.doneOn);
    expect(entry).not.toHaveProperty("locale");
    click(button(c.doneBack));
    expect(host.querySelector(".dn-words")?.textContent).toBe(body);
    expect(Array.from(host.querySelectorAll("button")).some((b) => b.textContent?.includes(c.doneWrite))).toBe(false);
  });

  it("keeps restored entries editable after revocation, including deletion and Undo", () => {
    const archive = makeArchive([history], emptyLibrary());
    const planned = planRestore([ordinary], emptyLibrary(), readArchive(JSON.stringify(archive)));
    start(planned.journal.nextNotes);
    type('input[type="date"]', history.doneOn);
    click(host.querySelector<HTMLButtonElement>("button.dn-line")!);
    expect(host.querySelector(".read-mode-body")?.textContent).toBe(body);
    click(button(copy.editNote));
    type(".writing-textarea", body + "続き");
    flush();
    click(button(copy.deleteNote));
    click(button(copy.confirmDelete));
    flush();
    expect(saved()).toEqual([ordinary]);
    expect(button(c.donePreview)).toBeDefined();
    click(button(copy.undoDelete));
    flush();
    expect(saved().find((n) => n.id === history.id)).toEqual({ ...history, body: body + "続き", updatedAt: expect.any(String) });
    expect(host.querySelector(".dn-words")?.textContent).toBe(body + "続き");
  });

  it("leaves quota-failed writing available for original-text rescue and saves the same day on retry", () => {
    access.displayed = access.verified = true;
    start();
    type('input[type="date"]', "2024-02-29");
    click(button(c.doneWrite));
    const write = Storage.prototype.setItem;
    const quota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === STORAGE_KEY_FOR_TESTING) throw new DOMException("Full", "QuotaExceededError");
      write.call(this, key, value);
    });
    type(".writing-textarea", body);
    flush();
    expect(button(copy.copyBody)).toBeDefined();
    expect(saved()).toEqual([ordinary]);
    quota.mockRestore();
    click(button(copy.retrySave));
    expect(saved()[0]).toMatchObject({ body, doneOn: "2024-02-29" });
  });

  it("groups only valid civil dates and retains the full raw note during backup", () => {
    expect(pageWeek("2024-01-01")[0]).toBe("2024-01-01");
    expect(pageWeek("2024-12-31")[6]).toBe("2025-01-05");
    expect(isPageDay("2025-02-29")).toBe(false);
    const damaged = { ...history, id: "invalid-day", doneOn: "2024-02-31" };
    const notes = [ordinary, history, damaged];
    expect([...donePages(notes).keys()]).toEqual(["2024-02-29"]);
    expect(readArchive(JSON.stringify(makeArchive(notes, emptyLibrary()))).notes).toEqual(notes);
  });

  it("restores day themes and retains a conflicting imported title as an entry on the same day", () => {
    const library = emptyLibrary();
    const original = makeArchive([theme], library);
    const archive = readArchive(JSON.stringify(original));
    const fresh = planRestore([], library, archive);
    expect(fresh.addedThemes).toBe(1);
    expect(fresh.journal.nextNotes).toEqual([theme]);
    const changed = { ...theme, title: "現在のテーマ" };
    const merged = planRestore([history, changed], library, archive);
    expect(merged).toMatchObject({ addedThemes: 0, addedNotes: 1, conflicts: 1 });
    const page = donePages(merged.journal.nextNotes).get(history.doneOn);
    expect(page?.theme).toEqual(changed);
    expect(page?.entries.find((entry) => entry.title === theme.title)).toMatchObject({
      title: theme.title, body: "", createdAt: theme.createdAt, updatedAt: theme.updatedAt, doneOn: history.doneOn,
    });
    const replanned = replanRestoreNotes([changed], library, fresh.journal);
    expect(donePages(replanned.journal.nextNotes).get(history.doneOn)?.entries[0].title).toBe(theme.title);
  });
});

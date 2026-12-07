import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { messages } from "../lib/i18n";
import { STORAGE_KEY_FOR_TESTING } from "../lib/storage";
import { makeArchive, planRestore, readArchive } from "../tsuzuri/backup";
import { donePages, isPageDay, pageWeek } from "../tsuzuri/doneDays";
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
});

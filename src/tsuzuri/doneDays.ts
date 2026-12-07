import type { Note } from "../types/note";
import { hasVisibleText } from "../lib/noteDisplay";
import { formatZanshinDate } from "../lib/zanshinDate";

export type DoneEntry = Pick<Note, "id" | "title" | "body">;
export type DonePage<Entry extends DoneEntry = Note> = { entries: Entry[]; theme?: Entry };
export type ThemeSaveFailure = "blocked" | "changed" | "purchaseRequired";

/** A page is a chosen Gregorian calendar date. Travelling must not move the entry. */
export function localPageDay(now = new Date()): string {
  return formatZanshinDate(now.toISOString()).replace(/\./g, "-");
}

export function isPageDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = pageDate(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function pageDate(day: string): Date {
  return new Date(day + "T12:00:00Z");
}

/** UTC is the formatting frame for a calendar page, not the user's display time zone. */
export function pageFormatter(formatLocale: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(formatLocale, { ...options, calendar: "gregory", numberingSystem: "latn", timeZone: "UTC" });
}

export function offsetPageDay(day: string, offset: number): string | null {
  const date = pageDate(day);
  date.setUTCDate(date.getUTCDate() + offset);
  const year = date.getUTCFullYear();
  return year < 1 || year > 9999 ? null : date.toISOString().slice(0, 10);
}

export function pageWeek(day: string): (string | null)[] {
  const mondayOffset = (pageDate(day).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, index) => offsetPageDay(day, index - mondayOffset));
}

export function doneThemeDay(note: Note): string | undefined {
  if (note.doneOn === undefined && note.body === "" && isPageDay(note.doneThemeFor) && hasVisibleText(note.title)) {
    return note.doneThemeFor;
  }
}

export function donePages(notes: readonly Note[]): Map<string, DonePage> {
  const pages = new Map<string, DonePage>();
  for (const note of notes) {
    const themeDay = doneThemeDay(note);
    const day = themeDay ?? note.doneOn;
    if (!isPageDay(day)) continue;
    const page = pages.get(day) ?? { entries: [] };
    if (themeDay && !page.theme) page.theme = note;
    else page.entries.push(note);
    pages.set(day, page);
  }
  for (const { entries } of pages.values()) {
    entries.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  }
  return pages;
}

import type { Note } from "../types/note";
import { formatZanshinDate } from "../lib/zanshinDate";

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

export function donePages(notes: readonly Note[]): Map<string, Note[]> {
  const pages = new Map<string, Note[]>();
  for (const note of notes) {
    if (!isPageDay(note.doneOn)) continue;
    const entries = pages.get(note.doneOn);
    if (entries) entries.push(note);
    else pages.set(note.doneOn, [note]);
  }
  for (const entries of pages.values()) {
    entries.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  }
  return pages;
}

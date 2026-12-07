import { useMemo, type Ref } from "react";
import { SearchBar } from "../components/SearchBar";
import { useI18n } from "../i18n/useI18n";
import { getNoteHeading, matchExcerpt } from "../lib/noteDisplay";
import { findSearchMatch, normalizeSearchQuery } from "../lib/notesLogic";
import { pageDate, pageFormatter, type DoneEntry, type DonePage } from "./doneDays";
import { useEverydaySurface } from "./everyday";
import { tsuzuriMessages } from "./messages";

type Props = {
  pages: ReadonlyMap<string, DonePage<DoneEntry>>;
  query: string;
  onQuery: (value: string) => void;
  onDay: (day: string) => void;
  listRef: Ref<HTMLElement>;
  countLabel: (count: number) => string;
};

export function DoneHistory({ pages, query, onQuery, onDay, listRef, countLabel }: Props) {
  const { locale } = useI18n();
  const c = tsuzuriMessages[locale];
  const ink = useEverydaySurface(false, "done-history");
  const dates = useMemo(() => ({
    day: pageFormatter(locale, { dateStyle: "full" }),
    month: pageFormatter(locale, { year: "numeric", month: "long" }),
    weekday: pageFormatter(locale, { weekday: "short" }),
  }), [locale]);

  const months = useMemo(() => {
    const needle = normalizeSearchQuery(query);
    const groups = new Map<string, { day: string; page: DonePage<DoneEntry>; excerpts: DoneEntry[] }[]>();
    for (const day of [...pages.keys()].sort().reverse()) {
      const page = pages.get(day)!;
      const themeMatches = page.theme && findSearchMatch(page.theme.title, needle);
      const matches = needle ? page.entries.filter((entry) =>
        findSearchMatch(entry.title, needle) || findSearchMatch(entry.body, needle)) : page.entries;
      if (needle && !themeMatches && !matches.length) continue;
      const excerpts = (matches.length ? matches : page.entries).slice(0, 2);
      const month = day.slice(0, 7);
      const rows = groups.get(month) ?? [];
      rows.push({ day, page, excerpts });
      groups.set(month, rows);
    }
    return groups;
  }, [pages, query]);

  return (
    <section ref={listRef} className="dn-history" aria-label={c.doneHistory}>
      {pages.size > 0 && <SearchBar value={query} onChange={onQuery} label={c.doneSearch} />}
      {months.size === 0 && <p className="dn-history-empty" role="status">{pages.size > 0 ? c.doneNoResults : c.doneHistoryEmpty}</p>}
      {Array.from(months, ([month, rows]) => (
        <section key={month} className="dn-month">
          <h2><time dateTime={month}>{dates.month.format(pageDate(rows[0].day))}</time></h2>
          <ol {...ink} className="dn-sheet dn-history-pages">
            {rows.map(({ day, page, excerpts }) => (
              <li key={day}>
                <button type="button" className="dn-history-day" data-history-day={day} data-paper-touch="day"
                  onClick={() => onDay(day)}>
                  <time dateTime={day} className="dn-history-date">
                    <span className="sr-only">{dates.day.format(pageDate(day))}</span>
                    <span aria-hidden="true">{day.slice(-2)}</span>
                    <small aria-hidden="true">{dates.weekday.format(pageDate(day)).slice(0, 2)}</small>
                  </time>
                  <span className="dn-history-text">
                    {page.theme && <bdi className="dn-history-theme" lang={page.theme.id.startsWith("sample-") ? locale : ""}>
                      {matchExcerpt(page.theme.title, query)?.text ?? page.theme.title}
                    </bdi>}
                    {excerpts.map((entry) => {
                      const excerpt = matchExcerpt(entry.title, query) ?? matchExcerpt(entry.body, query);
                      const preview = excerpt?.text ?? getNoteHeading(entry).text;
                      return <bdi className="dn-history-excerpt" key={entry.id}
                        lang={entry.id.startsWith("sample-") || !preview ? locale : ""}>
                        {excerpt?.directionSource && <span hidden>{excerpt.directionSource}</span>}{preview ?? c.untitled}
                      </bdi>;
                    })}
                    <span className="dn-history-count">{countLabel(page.entries.length)}</span>
                  </span>
                  <span className="dn-arrow dn-next" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </section>
  );
}

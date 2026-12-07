import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CopyTextButton } from "../components/CopyTextButton";
import { pieceText } from "./model";
import { useI18n } from "../i18n/useI18n";
import type { Note } from "../types/note";
import {
  donePages, isPageDay, localPageDay, offsetPageDay, pageDate, pageFormatter, pageWeek,
  type DoneEntry, type DonePage, type ThemeSaveFailure,
} from "./doneDays";
import { DoneHistory } from "./DoneHistory";
import { DoneThemeEditor } from "./DoneThemeEditor";
import { useEverydaySurface } from "./everyday";
import { useEntitlement } from "./entitlements";
import { tsuzuriMessages, type TsuzuriCopy, type TsuzuriMessage } from "./messages";
import { PurchasePanel } from "./PurchasePanel";
import "./doneNotebook.css";

interface Props {
  notes: Note[];
  active: boolean;
  ready: boolean;
  onClose: () => void;
  onWrite: (day: string) => void;
  onSaveTheme: (day: string, title: string, previous: Note | undefined) => ThemeSaveFailure | null;
  onRead: (id: string) => void;
}

type TrialEntry = DoneEntry & { day: string };

function Arrow({ next = false }: { next?: boolean }) {
  return <span className={next ? "dn-arrow dn-next" : "dn-arrow"} aria-hidden="true" />;
}

function NotebookPurchase({ c, onOpen, onResult, onFinish }: {
  c: TsuzuriCopy; onOpen: () => void; onResult: (notice: TsuzuriMessage) => void; onFinish: () => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    requestAnimationFrame(() => {
      if (trigger.current) trigger.current.focus();
      else onFinish();
    });
  }
  return <>
    <button type="button" ref={trigger} aria-expanded={open} onClick={() => {
      if (open) close();
      else { onOpen(); setOpen(true); }
    }}>{c.purchaseInfo}</button>
    {open && <div className="ts-inner dn-purchase"><PurchasePanel c={c} onResult={onResult} onClose={close} /></div>}
  </>;
}

function DoneNotebook({ notes, active, ready, onClose, onWrite, onSaveTheme, onRead }: Props) {
  const { locale, copy } = useI18n();
  const c = tsuzuriMessages[locale];
  const entitlement = useEntitlement();
  const owned = entitlement.state === "verified";
  const personalPages = useMemo(() => donePages(notes), [notes]);
  const [sampleAnchor] = useState(localPageDay);
  const [day, setDay] = useState(sampleAnchor);
  const [mode, setMode] = useState<"sample" | "personal" | null>(null);
  const sample = mode === "sample" || (mode === null && !owned && !personalPages.size);
  const [trials, setTrials] = useState<TrialEntry[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [trialThemes, setTrialThemes] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<TsuzuriMessage | null>(null);
  const [history, setHistory] = useState(false);
  const [query, setQuery] = useState("");
  const [themeEdit, setThemeEdit] = useState<{ title: string; previous?: Note } | null>(null);
  const notebook = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const returnTo = useRef<HTMLButtonElement | null>(null);
  const tryButton = useRef<HTMLButtonElement>(null);
  const trialField = useRef<HTMLTextAreaElement>(null);
  const historyList = useRef<HTMLElement>(null);
  const historyDay = useRef<string | null>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const themeButton = useRef<HTMLButtonElement>(null);
  const ink = useEverydaySurface(false, day);

  const pages = useMemo((): Map<string, DonePage<DoneEntry>> => {
    if (!sample) return personalPages;
    const samples = new Map<string, DonePage<DoneEntry>>();
    const examples = [
      { title: c.doneSampleTheme, lines: [c.doneSampleTea, c.doneSampleLetter] },
      { title: "", lines: [c.doneSampleWalk] },
      { title: c.doneSampleDeskTheme, lines: [c.doneSampleDesk] },
    ];
    for (const [index, { title, lines }] of examples.entries()) {
      const sampleDay = offsetPageDay(sampleAnchor, -index);
      if (!sampleDay) continue;
      const entries = lines.map((body, line) => ({ id: `sample-${index}-${line}`, title: "", body }));
      samples.set(sampleDay, { entries, theme: title ? { id: `sample-theme-${index}`, title, body: "" } : undefined });
    }
    for (const entry of trials) {
      const page = samples.get(entry.day);
      if (page) page.entries.push(entry);
      else samples.set(entry.day, { entries: [entry] });
    }
    for (const [day, title] of Object.entries(trialThemes)) {
      const entries = samples.get(day)?.entries ?? [];
      const theme = title ? { id: `trial-theme-${day}`, title, body: "" } : undefined;
      if (theme || entries.length) samples.set(day, { entries, theme });
      else samples.delete(day);
    }
    return samples;
  }, [sample, personalPages, c, sampleAnchor, trials, trialThemes]);

  const dates = useMemo(() => {
    const make = (options: Intl.DateTimeFormatOptions) =>
      pageFormatter(locale, options);
    return {
      full: make({ dateStyle: "full" }), month: make({ month: "long", year: "numeric" }),
      weekday: make({ weekday: "long" }), shortWeekday: make({ weekday: "short" }),
    };
  }, [locale]);
  const page = pages.get(day);
  const entries = page?.entries ?? [];
  const theme = page?.theme;
  const today = localPageDay();
  const week = pageWeek(day);
  const date = pageDate(day);
  const draft = drafts[day];
  const editing = sample && draft !== undefined;
  const canEditTheme = sample || owned || !!page;
  const themeEditorOpen = themeEdit !== null;
  const countLabel = (n: number) => n === 1 ? c.doneSingle : c.doneCount.replace("{count}", n.toLocaleString(locale));

  useLayoutEffect(() => {
    if (!active) return;
    const target = returnTo.current;
    if (target?.isConnected) target.focus();
    else heading.current?.focus();
  }, [active]);

  useLayoutEffect(() => {
    if (editing && !history) trialField.current?.focus();
  }, [editing, history]);

  useLayoutEffect(() => {
    notebook.current?.toggleAttribute("inert", themeEditorOpen);
  }, [themeEditorOpen]);

  function chooseDay(value: string | null) {
    if (!isPageDay(value)) return;
    setDay(value);
    setNotice(null);
  }

  function openHistory() {
    if (history) return;
    setHistory(true);
    const value = historyDay.current;
    if (value) requestAnimationFrame(() => {
      historyList.current?.querySelector<HTMLButtonElement>(`[data-history-day="${value}"]`)?.focus();
    });
  }

  function openHistoryDay(value: string) {
    historyDay.current = value;
    chooseDay(value);
    setHistory(false);
    requestAnimationFrame(() => pageHeading.current?.focus());
  }

  function closeTheme() {
    setThemeEdit(null);
    requestAnimationFrame(() => {
      const trigger = themeButton.current;
      if (trigger && !trigger.disabled) trigger.focus();
      else pageHeading.current?.focus();
    });
  }

  function closeTrial() {
    setDrafts((current) => {
      const next = { ...current };
      delete next[day];
      return next;
    });
    requestAnimationFrame(() => tryButton.current?.focus());
  }

  function finishTrial(event: React.FormEvent) {
    event.preventDefault();
    if (!draft?.trim()) return;
    const entry = { day, title: "", body: draft };
    setTrials((items) => [...items, { ...entry, id: `trial-${items.length}` }]);
    closeTrial();
    setNotice("doneTrialAdded");
  }

  return (<>
    <section ref={notebook} className="dn" aria-labelledby="dn-heading" aria-hidden={themeEditorOpen || undefined}>
      <header className="dn-bar">
        <button type="button" className="dn-back" onClick={onClose}><Arrow />{c.doneHome}</button>
        <span className="dn-brand" aria-hidden="true" />
      </header>
      <div className="dn-title">
        <h1 id="dn-heading" ref={heading} tabIndex={-1}>{c.doneNotebook}</h1>
        {sample && <span className="dn-sample-label">{c.doneSample}</span>}
      </div>
      <div className="dn-views">
        <button type="button" aria-pressed={!history} onClick={() => setHistory(false)}>{c.doneDaily}</button>
        <button type="button" aria-pressed={history} onClick={openHistory}>{c.doneHistory}</button>
      </div>
      {history ? <DoneHistory pages={pages} query={query} onQuery={setQuery} onDay={openHistoryDay}
        listRef={historyList} countLabel={countLabel} /> : <>
      <nav className="dn-calendar" aria-label={c.doneWeek}>
        <div className="dn-calendar-bar">
          <label className="dn-pick">
            <span>{dates.month.format(date)}</span><span className="dn-caret" aria-hidden="true" />
            <input type="date" aria-label={c.donePickDate} min="0001-01-01" max="9999-12-31"
              value={day} onChange={(event) => chooseDay(event.target.value)} />
          </label>
          <div className="dn-calendar-actions">
            <button type="button" aria-label={c.donePreviousWeek} disabled={!offsetPageDay(day, -7)} onClick={() => chooseDay(offsetPageDay(day, -7))}><Arrow /></button>
            <button type="button" onClick={() => chooseDay(localPageDay())}>{c.doneToday}</button>
            <button type="button" aria-label={c.doneNextWeek} disabled={!offsetPageDay(day, 7)} onClick={() => chooseDay(offsetPageDay(day, 7))}><Arrow next /></button>
          </div>
        </div>
        <div className="dn-week">
          {week.map((value, i) => {
            if (!value) return <span key={i} />;
            const weekday = pages.get(value);
            const count = weekday?.entries.length ?? 0;
            return <button type="button" key={value} data-paper-touch="day" aria-pressed={value === day}
              aria-current={value === today ? "date" : undefined}
              aria-label={[dates.full.format(pageDate(value)), countLabel(count), weekday?.theme?.title].filter(Boolean).join(" · ")}
              onClick={() => chooseDay(value)}>
              <span className="dn-week-name">{dates.shortWeekday.format(pageDate(value)).slice(0, 2)}</span>
              <span className="dn-week-date">{Number(value.slice(-2))}</span>
              <span className="dn-dot" data-filled={!!weekday || undefined} aria-hidden="true" />
            </button>;
          })}
        </div>
      </nav>
      <article className="dn-sheet" {...ink} aria-labelledby="dn-page-heading">
        <div className="dn-ribbon" aria-hidden="true" />
        <header className="dn-page-head">
          <h2 id="dn-page-heading" ref={pageHeading} tabIndex={-1} aria-label={dates.full.format(date)}>
            <time dateTime={day}>
              <span className="dn-numeral">{day.slice(-2)}</span>
              <span className="dn-date-words"><span>{dates.weekday.format(date)}</span><small>{dates.month.format(date)}</small></span>
            </time>
          </h2>
          <span className="dn-count">{countLabel(entries.length)}</span>
        </header>
        {(theme || canEditTheme) && <div className="dn-theme">
          {theme && <h3 className="dn-theme-heading" dir="auto" lang={theme.id.startsWith("sample-") ? locale : ""}>{theme.title}</h3>}
          {canEditTheme && <button type="button" ref={themeButton} className="dn-theme-action" aria-haspopup="dialog" data-paper-touch="theme"
            disabled={!sample && !ready} onClick={() => {
              setMode(sample ? "sample" : "personal");
              setThemeEdit({ title: theme?.title ?? "", previous: sample ? undefined : personalPages.get(day)?.theme });
            }}>
            {theme ? c.doneEditTheme : c.doneAddTheme}
          </button>}
        </div>}
        {entries.length ? <ul className="dn-entries">
          {entries.map((entry) => {
            const words = <>
              <span className="dn-mark" aria-hidden="true" />
              <span className="dn-words" dir="auto" lang={sample && entry.id.startsWith("sample-") ? locale : ""}>
                {entry.title && <strong>{entry.title}</strong>}
                {entry.body || (!entry.title && c.untitled)}
              </span>
            </>;
            return <li key={entry.id}>{sample ? <div className="dn-line">{words}</div> :
              <button type="button" className="dn-line" data-paper-touch="entry" onClick={(event) => {
                returnTo.current = event.currentTarget;
                setMode("personal");
                onRead(entry.id);
              }}>{words}<Arrow next /></button>}</li>;
          })}
        </ul> : <p className="dn-empty">{c.doneEmpty}</p>}
        {editing ? <form className="dn-form" onSubmit={finishTrial}>
          <label htmlFor="dn-trial">{c.doneTrialLabel}</label>
          <textarea id="dn-trial" ref={trialField} dir="auto" lang="" rows={3} placeholder={c.donePrompt}
            aria-describedby="dn-trial-note" value={draft} onChange={(event) => {
              const body = event.target.value;
              setDrafts((current) => ({ ...current, [day]: body }));
            }} />
          <p id="dn-trial-note">{c.doneTrialHint}</p>
          <div className="dn-form-actions">
            <button type="submit" className="dn-write" disabled={!draft.trim()}>{c.doneTrialAdd}</button>
            <button type="button" onClick={closeTrial}>{c.cancel}</button>
          </div>
        </form> : (sample || owned) && <button type="button" ref={tryButton} className="dn-write" data-paper-touch="write"
          disabled={!sample && !ready} onClick={(event) => {
            if (sample) {
              setMode("sample");
              setNotice(null);
              setDrafts((current) => ({ ...current, [day]: "" }));
            } else {
              returnTo.current = event.currentTarget;
              setMode("personal");
              onWrite(day);
            }
          }}><span className="dn-plus" aria-hidden="true">＋</span>{sample ? c.doneTry : c.doneWrite}</button>}
        {!sample && page && <div className="dn-day-copy">
          <CopyTextButton label={c.doneCopyDay} feedback={copy}
            text={[day, ...(theme ? [theme.title] : []), ...entries.map(pieceText)].join("\n\n")} />
        </div>}
      </article>
      {!editing && <div className="dn-access">
        {!owned && !sample && <p>{c.doneKeep}</p>}
        {!owned && sample && ready && <p>{entitlement.salesAvailable ? c.doneIncluded : c.doneSampleOnly}</p>}
        {sample && ready && entitlement.salesAvailable && !owned && <NotebookPurchase c={c}
          onOpen={() => { setMode("sample"); setNotice(null); }}
          onResult={setNotice} onFinish={() => heading.current?.focus()} />}
        {(!sample || owned || personalPages.size > 0) && <button type="button" onClick={() => {
          setMode(sample ? "personal" : "sample");
          setQuery("");
          historyDay.current = null;
          setNotice(null);
          heading.current?.focus();
        }}>{sample ? c.donePersonal : c.donePreview}</button>}
      </div>}
      <p role="status" className={notice && notice !== "doneTrialAdded" ? "dn-notice" : "sr-only"}>{notice && c[notice]}</p>
      </>}
    </section>
    {themeEdit && <DoneThemeEditor day={day} title={themeEdit.title} onClose={closeTheme} onSave={(title) => {
      if (!sample) return onSaveTheme(day, title, themeEdit.previous);
      setTrialThemes((current) => ({ ...current, [day]: title }));
      return null;
    }} />}
  </>);
}

// Keep the open page and focus target without rebuilding the archive on every editor keystroke.
export default memo(DoneNotebook, (previous, next) => !previous.active && !next.active);

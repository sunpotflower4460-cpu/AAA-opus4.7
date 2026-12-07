import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CopyTextButton } from "../components/CopyTextButton";
import { pieceText } from "./model";
import { useI18n } from "../i18n/useI18n";
import type { Note } from "../types/note";
import { donePages, isPageDay, localPageDay, offsetPageDay, pageDate, pageFormatter, pageWeek } from "./doneDays";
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
  onRead: (id: string) => void;
}

type Entry = Pick<Note, "id" | "title" | "body">;
type TrialEntry = Entry & { day: string };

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

function DoneNotebook({ notes, active, ready, onClose, onWrite, onRead }: Props) {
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
  const [notice, setNotice] = useState<TsuzuriMessage | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const returnTo = useRef<HTMLButtonElement | null>(null);
  const tryButton = useRef<HTMLButtonElement>(null);
  const trialField = useRef<HTMLTextAreaElement>(null);
  const [indexOpen, setIndexOpen] = useState(false);
  const dateIndex = useRef<HTMLDetailsElement>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const ink = useEverydaySurface(false, day);

  const pages = useMemo((): Map<string, Entry[]> => {
    if (!sample) return personalPages;
    const samples = new Map<string, Entry[]>();
    for (const [index, lines] of [[c.doneSampleTea, c.doneSampleLetter], [c.doneSampleWalk], [c.doneSampleDesk]].entries()) {
      const sampleDay = offsetPageDay(sampleAnchor, -index);
      if (sampleDay) samples.set(sampleDay, lines.map((body, line) => ({ id: `sample-${index}-${line}`, title: "", body })));
    }
    for (const entry of trials) {
      const entries = samples.get(entry.day);
      if (entries) entries.push(entry);
      else samples.set(entry.day, [entry]);
    }
    return samples;
  }, [sample, personalPages, c, sampleAnchor, trials]);

  const dates = useMemo(() => {
    const make = (options: Intl.DateTimeFormatOptions) =>
      pageFormatter(locale, options);
    return {
      full: make({ dateStyle: "full" }), month: make({ month: "long", year: "numeric" }),
      weekday: make({ weekday: "long" }), shortWeekday: make({ weekday: "short" }),
    };
  }, [locale]);
  const entries = pages.get(day) ?? [];
  const today = localPageDay();
  const week = pageWeek(day);
  const date = pageDate(day);
  const draft = drafts[day];
  const editing = sample && draft !== undefined;
  const countLabel = (n: number) => n === 1 ? c.doneSingle : c.doneCount.replace("{count}", n.toLocaleString(locale));

  useLayoutEffect(() => {
    if (!active) return;
    const target = returnTo.current;
    if (target?.isConnected) target.focus();
    else heading.current?.focus();
  }, [active]);

  useLayoutEffect(() => {
    if (editing) trialField.current?.focus();
  }, [editing]);

  function chooseDay(value: string | null) {
    if (!isPageDay(value)) return;
    setDay(value);
    setNotice(null);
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

  return (
    <section className="dn" aria-labelledby="dn-heading">
      <header className="dn-bar">
        <button type="button" className="dn-back" onClick={onClose}><Arrow />{c.doneHome}</button>
        <span className="dn-brand" aria-hidden="true" />
      </header>
      <div className="dn-title">
        <h1 id="dn-heading" ref={heading} tabIndex={-1}>{c.doneNotebook}</h1>
        {sample && <span className="dn-sample-label">{c.doneSample}</span>}
      </div>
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
            const count = pages.get(value)?.length ?? 0;
            return <button type="button" key={value} data-paper-touch="day" aria-pressed={value === day}
              aria-current={value === today ? "date" : undefined} aria-label={`${dates.full.format(pageDate(value))} · ${countLabel(count)}`}
              onClick={() => chooseDay(value)}>
              <span className="dn-week-name">{dates.shortWeekday.format(pageDate(value)).slice(0, 2)}</span>
              <span className="dn-week-date">{Number(value.slice(-2))}</span>
              <span className="dn-dot" data-filled={count > 0 || undefined} aria-hidden="true" />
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
        {!sample && entries.length > 0 && <div className="dn-day-copy">
          <CopyTextButton label={c.doneCopyDay} feedback={copy} text={[day, ...entries.map(pieceText)].join("\n\n")} />
        </div>}
      </article>
      {pages.size > 0 && <details className="dn-index" ref={dateIndex} onToggle={(event) => setIndexOpen(event.currentTarget.open)}>
        <summary>{c.doneIndex}<span className="dn-caret" aria-hidden="true" /></summary>
        {indexOpen && <ul>{Array.from(pages.keys()).sort().reverse().map((value) => <li key={value}>
          <button type="button" onClick={() => {
            chooseDay(value);
            if (dateIndex.current) dateIndex.current.open = false;
            requestAnimationFrame(() => pageHeading.current?.focus());
          }}><span>{dates.full.format(pageDate(value))}</span><span>{countLabel(pages.get(value)!.length)}</span></button>
        </li>)}</ul>}
      </details>}
      {!editing && <div className="dn-access">
        {!owned && !sample && <p>{c.doneKeep}</p>}
        {!owned && sample && ready && <p>{entitlement.salesAvailable ? c.doneIncluded : c.doneSampleOnly}</p>}
        {sample && ready && entitlement.salesAvailable && !owned && <NotebookPurchase c={c}
          onOpen={() => { setMode("sample"); setNotice(null); }}
          onResult={setNotice} onFinish={() => heading.current?.focus()} />}
        {(!sample || owned || personalPages.size > 0) && <button type="button" onClick={() => {
          setMode(sample ? "personal" : "sample");
          setNotice(null);
          heading.current?.focus();
        }}>{sample ? c.donePersonal : c.donePreview}</button>}
      </div>}
      <p role="status" className={notice && notice !== "doneTrialAdded" ? "dn-notice" : "sr-only"}>{notice && c[notice]}</p>
    </section>
  );
}

// Keep the selected page and focus target without rebuilding its index on every editor keystroke.
export default memo(DoneNotebook, (previous, next) => !previous.active && !next.active);

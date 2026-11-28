import { useState } from "react";
import type { UiLocale } from "../i18n/locales";
import { BookPage } from "./BookPage";
import { PRESETS, SAMPLE_BOOKS, type SAMPLE_IDS } from "./catalog";
import { blankDraft, type Appearance } from "./model";
import type { TsuzuriCopy } from "./messages";
import { MaterialFields, StylePicker } from "./StylePicker";

export function SampleStudio({ id, locale, c, startLabel, canStart, onTry, onHide }: {
  id: (typeof SAMPLE_IDS)[number];
  locale: UiLocale;
  c: TsuzuriCopy;
  startLabel: string;
  canStart: boolean;
  onTry: () => void;
  onHide: () => void;
}) {
  const sample = SAMPLE_BOOKS[id];
  const name = c[sample.title];
  const [cover] = useState(() => ({ ...blankDraft(locale === "ja" ? "vertical" : "horizontal").cover, title: name }));
  const [appearance, update] = useState<Appearance>(() => ({
    ...blankDraft(locale === "ja" ? "vertical" : "horizontal").appearance,
    ...PRESETS[sample.preset],
  }));
  const [index, setIndex] = useState(0);
  const [overview, setOverview] = useState(false);
  const text = sample.passages[locale].map((body) => ({ title: "", body }));
  return (
    <>
      <div className="ts-intro"><h1>{name}</h1><p>{c.sampleLabel}</p></div>
      <div className="ts-sample-navigation">
        {appearance.format === "BK02" && <button type="button" onClick={() => setOverview(!overview)}>{overview ? c.reading : c.overview}</button>}
        {(appearance.format !== "BK02" || !overview) && <div className="ts-row ts-paging">
          <button type="button" disabled={index === 0} onClick={() => setIndex(index - 1)}>{c.previousPage}</button>
          <span aria-live="polite">{index + 1} / {text.length}</span>
          <button type="button" disabled={index >= text.length - 1} onClick={() => setIndex(index + 1)}>{c.nextPage}</button>
        </div>}
      </div>
      {appearance.format === "BK02" && overview ? (
        <div className="ts-fold-overview">
          {text.map((piece, n) => <button type="button" key={n} onClick={() => { setIndex(n); setOverview(false); }}>
            <span>{n + 1}</span><span lang="">{piece.body}</span></button>)}
        </div>
      ) : <BookPage text={text[index]} appearance={appearance} cover={index === 0 ? cover : undefined} />}
      <button className="ts-primary ts-shelf-create" type="button" disabled={!canStart} onClick={onTry}>{startLabel}</button>
      <StylePicker appearance={appearance} cover={cover} text={text[index]} presets={[]} c={c} owned={false} update={update} />
      <details><summary>{c.options}</summary><MaterialFields value={appearance} c={c} update={update} /></details>
      <button type="button" onClick={onHide}>{c.hideSample}</button>
    </>
  );
}

import { useState } from "react";
import type { UiLocale } from "../i18n/locales";
import { BookPage } from "./BookPage";
import { sampleBook, type SampleId } from "./catalog";
import type { TsuzuriCopy } from "./messages";
import type { OutputRequest } from "./OutputStudio";
import { MaterialFields, StylePicker } from "./StylePicker";

export function SampleStudio({ id, locale, c, basicOnly, startLabel, canStart, onTry, onHide, onPdf }: {
  id: SampleId;
  locale: UiLocale;
  c: TsuzuriCopy;
  basicOnly: boolean;
  startLabel: string;
  canStart: boolean;
  onTry: () => void;
  onHide: () => void;
  onPdf: (request: OutputRequest, trigger: HTMLButtonElement) => void;
}) {
  const sample = sampleBook(id, locale, c, basicOnly);
  const { cover, pieces: text } = sample;
  const [appearance, update] = useState(sample.appearance);
  const [index, setIndex] = useState(0);
  const [overview, setOverview] = useState(false);
  return (
    <>
      <div className="ts-view-heading">
        <h1>{cover.title}</h1>
        <button type="button" onClick={(event) => onPdf({
          edition: { cover, appearance }, pieces: text, kind: "basic", index: 0, example: true,
        }, event.currentTarget)}>{c.samplePdf}</button>
      </div>
      <div className="ts-sample-navigation">
        {appearance.format === "BK02" && <button type="button" onClick={() => setOverview(!overview)}>{overview ? c.reading : c.overview}</button>}
        {(appearance.format !== "BK02" || !overview) && <div className="ts-row ts-paging">
          <button type="button" data-paper-touch="page" disabled={index === 0} onClick={() => setIndex(index - 1)}>{c.previousPage}</button>
          <span aria-live="polite">{index + 1} / {text.length}</span>
          <button type="button" data-paper-touch="page" disabled={index >= text.length - 1} onClick={() => setIndex(index + 1)}>{c.nextPage}</button>
        </div>}
      </div>
      {appearance.format === "BK02" && overview ? (
        <div className="ts-fold-overview">
          {text.map((piece, n) => <button type="button" key={n} onClick={() => { setIndex(n); setOverview(false); }}>
            <span>{n + 1}</span><span lang="">{piece.body}</span></button>)}
        </div>
      ) : <BookPage text={text[index]} appearance={appearance} pageIndex={index} cover={index === 0 ? cover : undefined} />}
      <button className="ts-primary ts-shelf-create" type="button" disabled={!canStart} onClick={onTry}>{startLabel}</button>
      {!basicOnly && <>
        <StylePicker appearance={appearance} cover={cover} text={text[index]} presets={[]} c={c} owned={false} update={update} />
        <details><summary>{c.options}</summary><MaterialFields value={appearance} c={c} update={update} /></details>
      </>}
      <button type="button" onClick={onHide}>{c.hideSample}</button>
    </>
  );
}

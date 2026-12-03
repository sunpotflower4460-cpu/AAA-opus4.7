import type { CSSProperties, RefObject } from "react";
import { ReadingText } from "../components/ReadingText";
import { brushFamily, paperGrain, paperGrainOffset, paperId, paperTexture, PAPERS } from "./catalog";
import type { Appearance, Cover, TextSnapshot } from "./model";

function paperStyle(appearance: Appearance, pageIndex = 0) {
  const paper = PAPERS[paperId(appearance.paper)];
  const texture = paperTexture(appearance.paper);
  const [x, y] = paperGrainOffset(pageIndex);
  return {
    "--book-ground": paper.ground, "--book-ink": paper.ink,
    "--book-fibers": `url("${paperGrain(appearance.paper)}")`, "--book-fiber-position": `${x}px ${y}px`,
    "--book-brush": brushFamily(appearance.brush), "--book-texture": texture ? `url("${texture}")` : undefined,
  } as CSSProperties;
}

export function BookCoverButton({ appearance, title, label, lang, onOpen }: {
  appearance: Appearance; title: string; label: string; lang: string; onOpen: () => void;
}) {
  const vertical = appearance.direction === "vertical" && (lang === "ja" || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(title));
  return (
    <button className="ts-cover-card" type="button" data-paper-touch="cover" aria-label={label} style={paperStyle(appearance)}
      data-cover={appearance.cover} data-paper={paperId(appearance.paper)} data-binding={appearance.binding} onClick={onOpen}>
      <span className="ts-cover-board">
        <span className="paper-contact" aria-hidden="true" />
        <span className="ts-cover-card-title" dir="auto" lang={lang}
          data-vertical={vertical ? "" : undefined}>{title}</span>
      </span>
    </button>
  );
}

export function BookPage({ appearance, text, cover, viewport, pageIndex }: {
  appearance: Appearance;
  text: Pick<TextSnapshot, "title" | "body">;
  cover?: Cover;
  viewport?: RefObject<HTMLDivElement>;
  pageIndex?: number;
}) {
  function content(value: string) {
    return <ReadingText text={value} />;
  }
  return (
    <article className="ts-paper" data-paper={paperId(appearance.paper)} data-cover={cover ? appearance.cover : undefined}
      data-book-format={appearance.format} data-ink={appearance.ink} data-binding={appearance.binding} data-cover-direction={appearance.direction} style={paperStyle(appearance, pageIndex)}>
      <div className="ts-paper-texture" aria-hidden="true" />
      {cover && (cover.title || cover.author || cover.date || cover.detail || cover.address || appearance.cover !== "plain") && (
        <header className="ts-cover" dir="auto" lang="">
          {cover.title && <h2>{cover.title}</h2>}
          {cover.author && <p>{cover.author}</p>}
          {cover.date && <p>{cover.date}</p>}
          {cover.address && <p>{cover.address}</p>}
          {cover.detail && <p className="ts-cover-detail">{cover.detail}</p>}
        </header>
      )}
      <div className="ts-reading" data-direction={appearance.direction} ref={viewport} tabIndex={viewport ? 0 : undefined}>
        {text.title && <h3 dir="auto" lang="">{content(text.title)}</h3>}
        <pre dir="auto" lang="">{content(text.body)}{text.body.endsWith("\n") && <span aria-hidden="true" className="ts-last-line" />}</pre>
      </div>
    </article>
  );
}

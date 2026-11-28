import { useI18n } from "../i18n/useI18n";
import { PoeticLines } from "./PoeticLines";

type Props = {
  /** 検索結果としての空状態か */
  searching?: boolean;
};

export function EmptyState({ searching = false }: Props) {
  const { copy } = useI18n();
  if (searching) {
    return (
      <div className="flex flex-col items-center gap-gr-3 py-gr-7 text-center animate-fadeIn">
        <span
          aria-hidden="true"
          className="block h-px w-gr-5 bg-gradient-to-r from-transparent via-ink-muted/40 to-transparent"
        />
        <p className="font-mincho text-base tracking-mincho text-ink-muted jp-text-discipline">
          {copy.noSearchResult}
        </p>
        <p className="text-[14px] leading-ample text-ink-muted">{copy.noSearchResultHint}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-gr-3 py-gr-3 text-center animate-fadeIn">
      <PoeticLines
        as="p"
        lines={copy.emptyTitleLines}
        className="zanshin-empty-title max-w-[15em] font-mincho text-base leading-[1.82] tracking-[0.02em] jp-poetic-copy"
      />
      <PoeticLines
        as="p"
        lines={copy.emptySubtitleLines}
        className="max-w-[24em] font-mincho text-[0.75rem] leading-[1.7] text-ink-muted jp-poetic-copy"
      />
    </div>
  );
}

export default EmptyState;

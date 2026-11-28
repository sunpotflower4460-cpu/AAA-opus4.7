import { useI18n } from "../i18n/useI18n";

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
    <p className="py-gr-3 text-center font-mincho text-[0.75rem] leading-[1.7] text-ink-muted">
      {copy.localOnly}
    </p>
  );
}

export default EmptyState;

import { pageDate, pageFormatter } from "../tsuzuri/doneDays";
import { tsuzuriMessages } from "../tsuzuri/messages";
import { useI18n } from "../i18n/useI18n";
import { formatZanshinDate, makeNoteDateFormatter } from "../lib/zanshinDate";

type ZanshinDateStampProps = {
  isoString: string;
  /** true のとき、横並びコンパクト表示 */
  compact?: boolean;
  /** 保存後、紙に定着する短い余韻を出す */
  isSettling?: boolean;
  decorative?: boolean;
};

/**
 * 残心の日付印コンポーネント。
 * 日付を管理情報ではなく、紙に残ったしるしとして表示する。
 */
export function ZanshinDateStamp({
  isoString,
  compact = false,
  isSettling = false,
  decorative = false,
}: ZanshinDateStampProps) {
  const { copy, locale } = useI18n();
  const date = formatZanshinDate(isoString);
  if (!date) return null;
  const displayDate = decorative ? null : makeNoteDateFormatter({ formatLocale: locale })(isoString);

  return (
    <div
      className={[
        "zanshin-date-stamp",
        compact ? "zanshin-date-stamp--compact" : "",
        isSettling ? "settling" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-hidden={decorative || undefined}
    >
      <span className="zanshin-moon-seal" aria-hidden="true" />
      <span className="zanshin-date-stamp__text">
        <time className="zanshin-date" dateTime={isoString} aria-label={displayDate ? copy.creationDate({ displayDate }) : undefined}>
          {date}
        </time>
      </span>
    </div>
  );
}

export function DonePageDateStamp({ day }: { day: string }) {
  const { locale } = useI18n();
  const date = pageFormatter(locale, { dateStyle: "full" });
  return <div className="dn-editor-day"><span>{tsuzuriMessages[locale].doneNotebook}</span>
    <time dateTime={day}>{date.format(pageDate(day))}</time></div>;
}

export default ZanshinDateStamp;

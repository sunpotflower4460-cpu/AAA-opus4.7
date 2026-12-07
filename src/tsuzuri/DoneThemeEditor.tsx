import { useLayoutEffect, useRef, useState } from "react";
import { CopyTextButton } from "../components/CopyTextButton";
import { handleModalKeyDown } from "../components/modalKeyboard";
import { useI18n } from "../i18n/useI18n";
import { hasVisibleText } from "../lib/noteDisplay";
import { pageDate, pageFormatter, type ThemeSaveFailure } from "./doneDays";
import { useEverydaySurface } from "./everyday";
import { tsuzuriMessages } from "./messages";

type Props = {
  day: string;
  title: string;
  onSave: (title: string) => ThemeSaveFailure | null;
  onClose: () => void;
};

const failureCopy = {
  blocked: "doneThemeBlocked",
  changed: "doneThemeChanged",
  purchaseRequired: "doneThemePurchase",
} as const;

export function DoneThemeEditor({ day, title, onSave, onClose }: Props) {
  const { locale, copy } = useI18n();
  const c = tsuzuriMessages[locale];
  const surface = useEverydaySurface(true, day);
  const field = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(title);
  const [failure, setFailure] = useState<ThemeSaveFailure | null>(null);
  const nextTitle = hasVisibleText(value) ? value : "";

  useLayoutEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    field.current?.focus({ preventScroll: true });
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  return (
    <div className="dn-theme-dialog" role="dialog" aria-modal="true" aria-labelledby="dn-theme-label"
      onKeyDown={(event) => {
        if (!event.nativeEvent.isComposing && event.keyCode !== 229) handleModalKeyDown(event, onClose);
      }}>
      <form {...surface} className="dn-sheet dn-theme-form" onSubmit={(event) => {
        event.preventDefault();
        if (nextTitle === title) return;
        const result = onSave(nextTitle);
        if (result) setFailure(result);
        else onClose();
      }}>
        <label htmlFor="dn-theme-text" id="dn-theme-label">{c.doneTheme}</label>
        <time dateTime={day}>{pageFormatter(locale, { dateStyle: "full" }).format(pageDate(day))}</time>
        <textarea id="dn-theme-text" ref={field} rows={2} lang="" dir="auto" value={value} onChange={(event) => setValue(event.target.value)} />
        {failure && <div className="dn-theme-error">
          <p role="alert">{c[failureCopy[failure]]}</p>
          {nextTitle && <CopyTextButton label={copy.copyTitle} text={value} feedback={copy} />}
        </div>}
        <div className="dn-form-actions">
          <button type="submit" className="dn-write" disabled={nextTitle === title}>
            {title && !nextTitle ? c.doneRemoveTheme : c.doneSaveTheme}
          </button>
          <button type="button" onClick={onClose}>{c.cancel}</button>
        </div>
      </form>
    </div>
  );
}

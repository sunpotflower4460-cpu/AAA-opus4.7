import { useId, useRef, useState, type PointerEvent } from "react";
import type { TsuzuriCopy } from "./messages";
import { PDF_PAGE_MARGIN, PDF_POINTS_PER_MM, type BookTypesetting } from "./pageLayout";

const adjustments = {
  fontSize: { label: "pdfFontSize", short: "pdfAdjustFont", min: 10, max: 22, step: 0.1, digits: 1, unit: "pt" },
  lineSpacing: { label: "pdfLineSpacing", short: "pdfAdjustSpacing", min: 1.4, max: 2, step: 0.01, digits: 2, unit: "×" },
  gutterMm: { label: "pdfGutter", short: "pdfAdjustGutter", min: 0, max: 15, step: 0.1, digits: 1, unit: "mm" },
} as const;

export type PdfAdjustment = keyof typeof adjustments;
const fields = Object.keys(adjustments) as PdfAdjustment[];

function normalizeValue(value: number, field: PdfAdjustment) {
  const { min, max, digits } = adjustments[field];
  return Number(Math.min(max, Math.max(min, value)).toFixed(digits));
}

function PdfAdjustmentValue({ field, value, c, onChange }: {
  field: PdfAdjustment; value: number; c: TsuzuriCopy; onChange: (value: number) => void;
}) {
  const unitId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const selectOnClick = useRef(false);
  const { label, min, max, unit } = adjustments[field];

  function readValue(text: string) {
    const normalized = text.normalize("NFKC").trim().replace(",", ".");
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
    const number = Number(normalized);
    return Number.isFinite(number) ? number : null;
  }

  return <div className="ts-pdf-value">
    <input type="text" inputMode="decimal" enterKeyHint="done" dir="ltr" aria-label={c[label]} aria-describedby={unitId}
      value={draft ?? String(value)}
      onFocus={(event) => event.currentTarget.select()}
      onPointerDown={(event) => { selectOnClick.current = document.activeElement !== event.currentTarget; }}
      onClick={(event) => {
        if (selectOnClick.current) event.currentTarget.select();
        selectOnClick.current = false;
      }}
      onChange={(event) => {
        const text = event.currentTarget.value;
        setDraft(text);
        const parsed = readValue(text);
        if (parsed !== null && parsed >= min && parsed <= max) onChange(normalizeValue(parsed, field));
      }}
      onBlur={() => {
        const parsed = draft === null ? null : readValue(draft);
        if (parsed !== null) onChange(normalizeValue(parsed, field));
        setDraft(null);
      }}
      onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur(); }} />
    <span id={unitId}>{unit}</span>
  </div>;
}

export function PdfPageAdjustments({ active, typesetting, c, busy, onSelect, onChange }: {
  active: PdfAdjustment; typesetting: BookTypesetting; c: TsuzuriCopy; busy: boolean;
  onSelect: (field: PdfAdjustment) => void; onChange: (field: PdfAdjustment, value: number) => void;
}) {
  const { label, min, max, step, unit } = adjustments[active];
  const value = typesetting[active];
  return <fieldset className="ts-pdf-adjustments" disabled={busy}>
    <legend className="sr-only">{c.pdfAdjustments}</legend>
    <div className="ts-pdf-adjustment-tabs">
      {fields.map((field) => (
        <button key={field} type="button" aria-pressed={active === field} onClick={() => onSelect(field)}>
          {c[adjustments[field].short]}
        </button>
      ))}
    </div>
    <div className="ts-pdf-adjustment-values">
      <input className="ts-pdf-range" type="range" aria-label={c[label]} aria-valuetext={`${value} ${unit}`}
        dir="ltr" min={min} max={max} step={step} value={value}
        onChange={(event) => onChange(active, normalizeValue(event.currentTarget.valueAsNumber, active))} />
      <PdfAdjustmentValue key={active} field={active} value={value} c={c} onChange={(number) => onChange(active, number)} />
    </div>
  </fieldset>;
}

export function PdfBindingGuide({ right, paperWidth, gutter, onChange }: {
  right: boolean; paperWidth: number; gutter: number; onChange: (number: number) => void;
}) {
  const [dragRight, setDragRight] = useState<boolean | null>(null);
  const drag = useRef<{ pointerId: number; x: number; start: number; pixelsPerMm: number } | null>(null);
  const distance = (PDF_PAGE_MARGIN + gutter * PDF_POINTS_PER_MM) / paperWidth * 100;

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const width = event.currentTarget.parentElement?.getBoundingClientRect().width;
    if (!width) return;
    drag.current = { pointerId: event.pointerId, x: event.clientX, start: gutter, pixelsPerMm: width * PDF_POINTS_PER_MM / paperWidth };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragRight(right);
  }

  return <div className="ts-pdf-binding-guide" aria-hidden="true"
    style={{ left: `${(dragRight ?? right) ? 100 - distance : distance}%` }}
    onPointerDown={startDrag}
    onPointerMove={(event) => {
      const start = drag.current;
      if (!start || start.pointerId !== event.pointerId) return;
      const delta = (event.clientX - start.x) / start.pixelsPerMm;
      onChange(normalizeValue(start.start + ((dragRight ?? right) ? -delta : delta), "gutterMm"));
    }}
    onLostPointerCapture={() => { drag.current = null; setDragRight(null); }}>
    <span>↔</span>
  </div>;
}

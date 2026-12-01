// @vitest-environment jsdom
/** 販売を止めている間は、追加の素材を画面に出さない。 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PRESETS, requiresPurchase, sampleBook, SAMPLE_IDS } from "../catalog";
import { tsuzuriMessages } from "../messages";
import { BASIC_APPEARANCE } from "../model";
import { MaterialFields } from "../StylePicker";
import { SampleStudio } from "../SampleStudio";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const c = tsuzuriMessages.ja;
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (node: ReactNode) => act(() => root.render(node));
const select = (label: string) => container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`);
const options = (label: string) => [...select(label)!.options].map((option) => option.value);

describe("basic style only", () => {
  it("offers only the included lettering", () => {
    render(<MaterialFields value={{ ...BASIC_APPEARANCE }} c={c} update={() => {}} basicOnly />);
    expect(options(c.brush)).toEqual(["mincho", "fude", "boku", "tegaki"]);
    for (const label of [c.paper, c.cover, c.format, c.ink]) expect(select(label)).toBeNull();
  });

  it("keeps the name of an extra lettering that a restored draft already uses", () => {
    render(<MaterialFields value={{ ...BASIC_APPEARANCE, brush: PRESETS.ST01.brush }} c={c} update={() => {}} basicOnly />);
    expect(select(c.brush)!.selectedOptions[0].textContent).toBe(c.brush04);
  });

  it("shows every material once sales are available", () => {
    render(<MaterialFields value={{ ...BASIC_APPEARANCE }} c={c} update={() => {}} />);
    expect(options(c.brush)).toHaveLength(8);
    for (const label of [c.paper, c.cover, c.format, c.ink]) expect(select(label)).not.toBeNull();
  });

  it("shows the samples in the basic style, without a style picker", () => {
    for (const id of SAMPLE_IDS) {
      expect(requiresPurchase(sampleBook(id, "ja", c, true).appearance)).toBe(false);
      expect(requiresPurchase(sampleBook(id, "ja", c).appearance)).toBe(true);
    }
    render(<SampleStudio id="scenes" locale="ja" c={c} basicOnly startLabel="開始" canStart
      onTry={() => {}} onHide={() => {}} onPdf={() => {}} />);
    expect(container.querySelector("select")).toBeNull();
    expect(container.textContent).not.toContain(c.appearance);
  });
});

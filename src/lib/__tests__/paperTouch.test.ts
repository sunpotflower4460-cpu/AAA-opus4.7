import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { observePaperTouch } from "../paperTouch";

const native = vi.hoisted(() => ({ prepare: vi.fn(), impact: vi.fn() }));

vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "ios" },
  registerPlugin: () => native,
}));

function pointer(target: EventTarget, type: string, options: PointerEventInit = {}) {
  const event = new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 44, clientY: 53,
    ...options,
  });
  target.dispatchEvent(event);
  return event;
}

function click(target: HTMLElement, detail = 1) {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, detail }));
}

describe("paper touch", () => {
  let root: HTMLDivElement;
  let button: HTMLButtonElement;
  let title: HTMLSpanElement;
  let stop: () => void;

  beforeEach(() => {
    native.prepare.mockReset().mockResolvedValue(undefined);
    native.impact.mockReset().mockResolvedValue(undefined);
    root = document.createElement("div");
    root.innerHTML = '<button type="button" data-paper-touch="note"><span>Page</span></button><textarea></textarea>';
    document.body.append(root);
    stop = observePaperTouch(root);
    button = root.querySelector("button")!;
    title = button.querySelector("span")!;
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 30, 130, 84));
  });

  afterEach(() => {
    stop();
    root.remove();
    vi.restoreAllMocks();
  });

  it("shades the touch point immediately and pulses only on the corresponding click", () => {
    const activated = vi.fn();
    button.addEventListener("click", activated);
    expect(pointer(title, "pointerdown").defaultPrevented).toBe(false);
    expect(button.hasAttribute("data-paper-pressed")).toBe(true);
    expect(button.style.getPropertyValue("--paper-contact-x")).toBe("24px");
    expect(button.style.getPropertyValue("--paper-contact-y")).toBe("23px");
    expect(native.prepare).toHaveBeenCalledOnce();
    pointer(title, "pointerup");
    expect(button.hasAttribute("data-paper-pressed")).toBe(false);
    expect(native.impact).not.toHaveBeenCalled();
    click(title);
    expect(native.impact).toHaveBeenCalledOnce();
    expect(activated).toHaveBeenCalledOnce();
  });

  it.each(["drag", "cancel", "scroll", "second finger"])("clears the press during %s without a pulse", (gesture) => {
    pointer(title, "pointerdown");
    switch (gesture) {
      case "drag": pointer(title, "pointermove", { clientY: 69 }); break;
      case "cancel": pointer(title, "pointercancel"); break;
      case "scroll": button.dispatchEvent(new Event("scroll")); break;
      case "second finger": pointer(title, "pointerdown", { pointerId: 2, isPrimary: false }); break;
    }
    expect(button.hasAttribute("data-paper-pressed")).toBe(false);
    pointer(title, "pointerup");
    click(title);
    expect(native.impact).not.toHaveBeenCalled();
  });

  it("keeps the response out of text editing, disabled buttons, keyboard activation, and outside releases", () => {
    const field = root.querySelector("textarea")!;
    expect(pointer(field, "pointerdown").defaultPrevented).toBe(false);
    button.disabled = true;
    pointer(title, "pointerdown");
    expect(native.prepare).not.toHaveBeenCalled();
    expect(button.hasAttribute("data-paper-pressed")).toBe(false);

    button.disabled = false;
    click(title, 0);
    pointer(title, "pointerdown");
    pointer(field, "pointerup");
    click(title);
    expect(native.impact).not.toHaveBeenCalled();
    expect(button.hasAttribute("data-paper-pressed")).toBe(false);
  });
});

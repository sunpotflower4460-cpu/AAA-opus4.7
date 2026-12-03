import { Capacitor, registerPlugin } from "@capacitor/core";

type PaperHaptics = { prepare(): Promise<void>; impact(): Promise<void> };
type Contact = { button: HTMLButtonElement; pointer: number; x: number; y: number; direct: boolean };

const paperButton = "button[data-paper-touch]";
const tapSlop = 9;
let haptics: PaperHaptics | undefined;

function tactileFeedback(method: keyof PaperHaptics) {
  if (Capacitor.getPlatform() !== "ios") return;
  haptics ??= registerPlugin<PaperHaptics>("ZanshinPaperTouch");
  void haptics[method]().catch(() => {});
}

function buttonAt(event: Event) {
  return event.target instanceof Element ? event.target.closest<HTMLButtonElement>(paperButton) : null;
}

function movedPastTap(event: PointerEvent, contact: Contact) {
  return Math.hypot(event.clientX - contact.x, event.clientY - contact.y) > tapSlop;
}

/** The paper follows a press without taking ownership of the browser's gesture or click. */
export function observePaperTouch(root: HTMLElement) {
  let contact: Contact | undefined;
  let released: HTMLButtonElement | undefined;

  function clearPress() {
    contact?.button.removeAttribute("data-paper-pressed");
    contact = undefined;
  }

  function cancel() {
    clearPress();
    released = undefined;
  }

  function press(event: PointerEvent) {
    cancel();
    if (!event.isPrimary || event.button !== 0) return;
    const button = buttonAt(event);
    if (!button || button.matches(":disabled")) return;
    const rect = button.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    const direct = event.pointerType === "touch" || event.pointerType === "pen";
    contact = { button, pointer: event.pointerId, x, y, direct };
    button.style.setProperty("--paper-contact-x", `${x - rect.left}px`);
    button.style.setProperty("--paper-contact-y", `${y - rect.top}px`);
    button.setAttribute("data-paper-pressed", "");
    if (direct) tactileFeedback("prepare");
  }

  function move(event: PointerEvent) {
    if (contact?.pointer === event.pointerId && movedPastTap(event, contact)) cancel();
  }

  function release(event: PointerEvent) {
    if (contact?.pointer !== event.pointerId) return;
    if (contact.direct && !movedPastTap(event, contact) && buttonAt(event) === contact.button) {
      released = contact.button;
    }
    clearPress();
  }

  function activate(event: MouseEvent) {
    if (released && event.detail > 0 && buttonAt(event) === released && !released.matches(":disabled")) {
      tactileFeedback("impact");
    }
    released = undefined;
  }

  const passive = { capture: true, passive: true };
  root.addEventListener("pointerdown", press, passive);
  root.addEventListener("click", activate, passive);
  root.addEventListener("contextmenu", cancel, passive);
  window.addEventListener("pointermove", move, passive);
  window.addEventListener("pointerup", release, passive);
  window.addEventListener("pointercancel", cancel, passive);
  window.addEventListener("scroll", cancel, passive);
  window.addEventListener("blur", cancel);

  return () => {
    cancel();
    root.removeEventListener("pointerdown", press, true);
    root.removeEventListener("click", activate, true);
    root.removeEventListener("contextmenu", cancel, true);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", release, true);
    window.removeEventListener("pointercancel", cancel, true);
    window.removeEventListener("scroll", cancel, true);
    window.removeEventListener("blur", cancel);
  };
}

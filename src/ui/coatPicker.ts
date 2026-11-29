import { buildCoatRadios } from "./coatOptions";
import type { CoatKey } from "../scene/coat";

export interface CoatPicker {
  /** Open the picker; `onPick` fires with the chosen coat after a save. */
  open(current: CoatKey, onPick: (coat: CoatKey) => void | Promise<void>): void;
  readonly isOpen: boolean;
}

/** Small modal to 补选毛色 on your own legacy ('unknown') plaque. */
export function createCoatPicker(): CoatPicker {
  const modal = document.getElementById("coat-modal") as HTMLDivElement;
  const optionsEl = document.getElementById("coat-edit-options") as HTMLDivElement;
  const errorEl = document.getElementById("coat-edit-error") as HTMLParagraphElement;
  const saveBtn = document.getElementById("coat-save-btn") as HTMLButtonElement;
  const cancelBtn = document.getElementById("coat-cancel-btn") as HTMLButtonElement;

  let open = false;
  let getCoat: () => CoatKey = () => "orange";
  let onPick: (coat: CoatKey) => void | Promise<void> = () => {};
  let prevFocus: HTMLElement | null = null;

  function close(): void {
    modal.hidden = true;
    open = false;
    prevFocus?.focus?.();
  }

  async function save(): Promise<void> {
    saveBtn.disabled = true;
    errorEl.textContent = "";
    try {
      await onPick(getCoat());
      close();
    } catch (err) {
      errorEl.textContent = err instanceof Error ? err.message : "保存失败";
    } finally {
      saveBtn.disabled = false;
    }
  }

  saveBtn.addEventListener("click", save);
  cancelBtn.addEventListener("click", close);
  modal.querySelector("[data-coat-close]")?.addEventListener("click", close);
  modal.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });

  return {
    open(current, cb) {
      onPick = cb;
      getCoat = buildCoatRadios(optionsEl, "coat-edit", current === "unknown" ? "orange" : current);
      errorEl.textContent = "";
      saveBtn.disabled = false;
      prevFocus = document.activeElement as HTMLElement | null;
      modal.hidden = false;
      open = true;
      setTimeout(() => saveBtn.focus(), 30);
    },
    get isOpen() {
      return open;
    },
  };
}

import { makeToriiCard, downloadCard } from "./shareCard";
import { postEvent } from "../api";
import { sessionId } from "../storage";
import { t } from "../i18n";

export interface CeremonyCard {
  open(opts: { toriiIdx: number; blessing: string; date: string; title: string }): void;
  readonly isOpen: boolean;
}

/** Card shown after a torii is completed (and to returning owners). */
export function createCeremonyCard(): CeremonyCard {
  const modal = document.getElementById("ceremony-modal") as HTMLDivElement;
  const titleEl = document.getElementById("ceremony-title") as HTMLHeadingElement;
  const blessingEl = document.getElementById("ceremony-blessing") as HTMLParagraphElement;
  const dateEl = document.getElementById("ceremony-date") as HTMLParagraphElement;
  const closeBtn = document.getElementById("ceremony-close-btn") as HTMLButtonElement;
  const saveBtn = document.getElementById("ceremony-save-btn") as HTMLButtonElement;

  let open = false;
  let prevFocus: HTMLElement | null = null;
  let current: { toriiIdx: number; blessing: string; date: string } | null = null;

  function close(): void {
    modal.hidden = true;
    open = false;
    prevFocus?.focus?.();
  }

  closeBtn.addEventListener("click", close);
  modal.querySelector("[data-ceremony-close]")?.addEventListener("click", close);
  modal.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  saveBtn.addEventListener("click", () => {
    if (!current) return;
    const url = makeToriiCard(current);
    downloadCard(url, `neko-shrine-torii-${current.toriiIdx}.png`);
    void postEvent("ceremony_share", sessionId());
  });

  return {
    open(opts) {
      current = { toriiIdx: opts.toriiIdx, blessing: opts.blessing, date: opts.date };
      titleEl.textContent = opts.title;
      blessingEl.textContent = opts.blessing;
      dateEl.textContent = opts.date.slice(0, 10);
      prevFocus = document.activeElement as HTMLElement | null;
      modal.hidden = false;
      open = true;
      void postEvent("ceremony_view", sessionId());
      setTimeout(() => saveBtn.focus(), 30);
    },
    get isOpen() {
      return open;
    },
  };
}

/** Convenience title for a just-completed gate. */
export function completedTitle(idx: number): string {
  return t("ceremony.toast", { n: idx });
}

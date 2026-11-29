import { drawCat } from "../scene/coat";
import { t } from "../i18n";
import type { PlaqueData } from "../scene/plaque";

export interface PlaqueCardOpts {
  data: PlaqueData;
  toriiIdx: number;
  /** Ring a bell; resolves with whether it was already rung today. Omit for own plaques. */
  onBell?: () => Promise<{ already: boolean }>;
  /** Offer 补选毛色 (own plaque whose coat is still 'unknown'). */
  onCoatEdit?: () => void;
}

export interface PlaqueCard {
  open(opts: PlaqueCardOpts): void;
  close(): void;
  readonly isOpen: boolean;
}

/**
 * A small card shown when you tap a hung plaque — the cat's silhouette, name,
 * owner and status. Other people's plaques get a 摇铃 button on the bottom row.
 */
export function createPlaqueCard(): PlaqueCard {
  const modal = el<HTMLDivElement>("plaque-modal");
  const canvas = el<HTMLCanvasElement>("plaque-cat");
  const nameEl = el<HTMLHeadingElement>("plaque-name");
  const ownerEl = el<HTMLParagraphElement>("plaque-owner");
  const statusEl = el<HTMLParagraphElement>("plaque-status");
  const whereEl = el<HTMLParagraphElement>("plaque-where");
  const msgEl = el<HTMLParagraphElement>("plaque-msg");
  const closeBtn = el<HTMLButtonElement>("plaque-close-btn");
  const coatBtn = el<HTMLButtonElement>("plaque-coat-btn");
  const bellBtn = el<HTMLButtonElement>("plaque-bell-btn");

  let open = false;
  let prevFocus: HTMLElement | null = null;
  let onBell: PlaqueCardOpts["onBell"];
  let onCoatEdit: PlaqueCardOpts["onCoatEdit"];

  function close(): void {
    modal.hidden = true;
    open = false;
    prevFocus?.focus?.();
  }

  closeBtn.addEventListener("click", close);
  modal.querySelector("[data-plaque-close]")?.addEventListener("click", close);
  modal.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });

  coatBtn.addEventListener("click", () => {
    close();
    onCoatEdit?.();
  });

  bellBtn.addEventListener("click", async () => {
    if (!onBell) return;
    bellBtn.disabled = true;
    bellBtn.classList.remove("ring");
    void bellBtn.offsetWidth; // restart wobble
    bellBtn.classList.add("ring");
    try {
      const { already } = await onBell();
      msgEl.textContent = already ? t("card.already") : t("card.blessed");
      if (!already) bellBtn.disabled = true; // one per day; keep disabled
      else bellBtn.disabled = false;
    } catch (err) {
      msgEl.textContent = err instanceof Error ? err.message : t("card.bellFail");
      bellBtn.disabled = false;
    }
  });

  return {
    open(opts) {
      onBell = opts.onBell;
      onCoatEdit = opts.onCoatEdit;
      const { data } = opts;

      // Cat silhouette.
      const ctx = canvas.getContext("2d")!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawCat(
        ctx,
        { x: 6, y: 6, w: canvas.width - 12, h: canvas.height - 12 },
        data.coat,
        data.status === "passed",
        data.id ?? `${data.petName}:${data.slot}`
      );

      nameEl.textContent = data.petName;
      ownerEl.textContent = data.ownerName ? `·${data.ownerName}` : "";
      statusEl.textContent = t(`status.${data.status}`);
      whereEl.textContent = t("card.where", { torii: opts.toriiIdx, pos: data.slot + 1 });
      msgEl.textContent = "";

      bellBtn.hidden = !opts.onBell;
      bellBtn.disabled = false;
      bellBtn.classList.remove("ring");
      coatBtn.hidden = !opts.onCoatEdit;

      prevFocus = document.activeElement as HTMLElement | null;
      modal.hidden = false;
      open = true;
      setTimeout(() => (opts.onBell ? bellBtn : closeBtn).focus(), 30);
    },
    close,
    get isOpen() {
      return open;
    },
  };
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing #${id}`);
  return node as T;
}

import { createPlaque, type CreatedPlaque } from "../api";
import { randomBlessing } from "../blessings";
import { makeShareCard, downloadCard } from "./shareCard";
import { saveMyPlaque, sessionId } from "../storage";
import { buildCoatRadios } from "./coatOptions";
import { t, onLangChange } from "../i18n";
import type { PetStatus } from "../scene/plaque";

export interface SubmitModal {
  /** Open the form for a chosen slot; `onPlaced` hangs it in the scene. */
  open(toriiIdx: number, slot: number, onPlaced: (r: CreatedPlaque) => void): void;
  readonly isOpen: boolean;
}

/**
 * Accessible modal for submitting a plaque and showing the success state
 * (blessing, delete code, save-card). Keyboard-operable: Esc closes, Tab is
 * trapped inside the card, focus is restored on close.
 */
export function createSubmitModal(): SubmitModal {
  const modal = el<HTMLDivElement>("modal");
  const formView = el<HTMLDivElement>("form-view");
  const successView = el<HTMLDivElement>("success-view");
  const petName = el<HTMLInputElement>("pet-name");
  const ownerName = el<HTMLInputElement>("owner-name");
  const errorEl = el<HTMLParagraphElement>("form-error");
  const submitBtn = el<HTMLButtonElement>("submit-btn");
  const cancelBtn = el<HTMLButtonElement>("cancel-btn");
  const blessingEl = el<HTMLParagraphElement>("blessing");
  const deleteCodeEl = el<HTMLDivElement>("delete-code");
  const saveCardBtn = el<HTMLButtonElement>("save-card-btn");
  const doneBtn = el<HTMLButtonElement>("done-btn");
  const coatOptions = el<HTMLDivElement>("coat-options");
  let getCoat = buildCoatRadios(coatOptions, "coat", "orange");
  // Rebuild coat labels/previews when the language changes.
  onLangChange(() => {
    getCoat = buildCoatRadios(coatOptions, "coat", getCoat());
  });

  let open = false;
  let slot = 0;
  let toriiIdx = 1;
  let onPlaced: (r: CreatedPlaque) => void = () => {};
  let lastResult: CreatedPlaque | null = null;
  let lastBlessing = "";
  let prevFocus: HTMLElement | null = null;

  function show(): void {
    prevFocus = document.activeElement as HTMLElement | null;
    modal.hidden = false;
    open = true;
    formView.hidden = false;
    successView.hidden = true;
    errorEl.textContent = "";
    petName.value = "";
    ownerName.value = "";
    (modal.querySelector<HTMLInputElement>('input[value="with_me"]')!).checked = true;
    (coatOptions.querySelector<HTMLInputElement>('input[value="orange"]')!).checked = true;
    submitBtn.disabled = false;
    setTimeout(() => petName.focus(), 30);
  }

  function close(): void {
    modal.hidden = true;
    open = false;
    prevFocus?.focus?.();
  }

  function selectedStatus(): PetStatus {
    const checked = modal.querySelector<HTMLInputElement>(
      'input[name="pet-status"]:checked'
    );
    return checked?.value === "passed" ? "passed" : "with_me";
  }

  async function submit(): Promise<void> {
    const pet = petName.value.trim();
    const owner = ownerName.value.trim(); // optional
    if (pet.length < 1) {
      errorEl.textContent = t("submit.needName");
      return;
    }
    const status = selectedStatus();
    submitBtn.disabled = true;
    errorEl.textContent = "";
    try {
      const result = await createPlaque({
        petName: pet,
        ownerName: owner,
        petStatus: status,
        coat: getCoat(),
        toriiIdx,
        slot,
        sessionId: sessionId(),
      });
      lastResult = result;
      lastBlessing = randomBlessing(status);

      // Remember locally so the visitor can delete it later.
      saveMyPlaque({
        id: result.plaque.id,
        deleteCode: result.deleteCode,
        toriiIdx: result.toriiIdx,
        slot: result.slot,
        petName: pet,
        ownerName: owner,
        status,
        createdAt: new Date().toISOString(),
      });

      onPlaced(result); // hang it in the 3D scene now
      showSuccess();
    } catch (err) {
      submitBtn.disabled = false;
      errorEl.textContent = err instanceof Error ? err.message : "提交失败，请稍后再试。";
    }
  }

  function showSuccess(): void {
    formView.hidden = true;
    successView.hidden = false;
    blessingEl.textContent = lastBlessing;
    deleteCodeEl.textContent = lastResult?.deleteCode ?? "";
    setTimeout(() => doneBtn.focus(), 30);
  }

  function saveCard(): void {
    if (!lastResult) return;
    const url = makeShareCard({
      petName: lastResult.plaque.petName,
      ownerName: lastResult.plaque.ownerName,
      status: lastResult.plaque.status,
      coat: lastResult.plaque.coat,
      blessing: lastBlessing,
      toriiIdx: lastResult.toriiIdx,
      slot: lastResult.slot,
      id: lastResult.plaque.id,
    });
    downloadCard(url, `neko-shrine-${lastResult.plaque.petName}.png`);
  }

  // --- Wiring ---
  submitBtn.addEventListener("click", submit);
  cancelBtn.addEventListener("click", close);
  doneBtn.addEventListener("click", close);
  saveCardBtn.addEventListener("click", saveCard);
  modal.querySelector("[data-close]")?.addEventListener("click", () => {
    if (!successView.hidden) close(); // backdrop closes only on success view
  });
  ownerName.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submit();
  });

  modal.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      close();
      return;
    }
    if (e.key === "Tab") trapFocus(e, modal);
  });

  return {
    open(idx, s, cb) {
      toriiIdx = idx;
      slot = s;
      onPlaced = cb;
      show();
    },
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

/** Keep Tab focus inside the currently visible view of the modal. */
function trapFocus(e: KeyboardEvent, modal: HTMLElement): void {
  const focusables = [
    ...modal.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
    ),
  ].filter((n) => n.offsetParent !== null); // visible only
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

import type { PetStatus } from "./scene/plaque";

// Local record of the plaques this browser created, so the visitor can delete
// them later with their saved code. No account, no server-side link to person.
const KEY = "neko.myPlaques";

export interface MyPlaque {
  id: string;
  deleteCode: string;
  toriiIdx: number;
  slot: number;
  petName: string;
  ownerName: string;
  status: PetStatus;
  createdAt: string;
}

export function loadMyPlaques(): MyPlaque[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as MyPlaque[]) : [];
  } catch {
    return [];
  }
}

export function saveMyPlaque(p: MyPlaque): void {
  const all = loadMyPlaques();
  all.push(p);
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage full / blocked — non-fatal */
  }
}

/** Whether the completion ceremony for a torii has already been shown here. */
export function ceremonySeen(idx: number): boolean {
  try {
    return localStorage.getItem(`neko.ceremony.${idx}`) === "1";
  } catch {
    return false;
  }
}
export function markCeremonySeen(idx: number): void {
  try {
    localStorage.setItem(`neko.ceremony.${idx}`, "1");
  } catch {
    /* ignore */
  }
}

// --- Paw-print book (find-the-cat): one stamp per day, kept locally ------
const PAW_KEY = "neko.paws";

export function loadPaws(): string[] {
  try {
    const raw = localStorage.getItem(PAW_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

/** Award today's paw print if not already earned. Returns the new state. */
export function awardPaw(day: string): { awarded: boolean; count: number } {
  const paws = loadPaws();
  if (paws.includes(day)) return { awarded: false, count: paws.length };
  paws.push(day);
  try {
    localStorage.setItem(PAW_KEY, JSON.stringify(paws));
  } catch {
    /* ignore */
  }
  return { awarded: true, count: paws.length };
}

/** A random anonymous session id (for 埋点), persisted in localStorage. */
export function sessionId(): string {
  const k = "neko.session";
  let s = localStorage.getItem(k);
  if (!s) {
    s = Math.random().toString(36).slice(2) + Date.now().toString(36);
    try {
      localStorage.setItem(k, s);
    } catch {
      /* ignore */
    }
  }
  return s;
}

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

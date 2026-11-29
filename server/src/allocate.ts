import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { DB } from "./db";
import { nowIso } from "./db";

const __dirname = dirname(fileURLToPath(import.meta.url));
// Completion blessings assigned to a torii when its 50th slot fills.
const TORII_BLESSINGS: string[] = JSON.parse(
  readFileSync(join(__dirname, "toriiBlessings.json"), "utf8")
);

export type Coat =
  | "unknown"
  | "orange"
  | "black"
  | "white"
  | "cow"
  | "calico"
  | "tabby"
  | "gray"
  | "point";

export interface AllocateInput {
  petName: string;
  ownerName: string;
  petStatus: "with_me" | "passed";
  coat: Coat;
  deleteHash: string;
  ipHash: string;
}

export interface PlaqueRow {
  id: string;
  torii_id: number;
  slot: number;
  pet_name: string;
  owner_name: string;
  pet_status: "with_me" | "passed";
  coat: Coat;
  status: "visible" | "hidden" | "removed";
  created_at: string;
}

export interface AllocateResult {
  plaque: PlaqueRow;
  toriiIdx: number;
  slot: number;
  completed: boolean; // did this submission fill (complete) the torii?
  blessingText: string | null; // the torii's completion blessing, if completed
}

/** The visitor asked for a specific slot that was already taken. */
export class SlotTakenError extends Error {
  constructor() {
    super("这个位置刚被挂上了，换一个空位吧");
    this.name = "SlotTakenError";
  }
}

/** The requested torii/slot doesn't exist or is out of range. */
export class BadSlotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BadSlotError";
  }
}

const MAX_RETRIES = 6;

/**
 * Atomically place a plaque on the current torii:
 *   - lock the write inside a transaction
 *   - find the smallest free slot on the current (highest-idx) torii
 *   - if that torii is full, create the next one and use slot 0
 *
 * Concurrency safety rests on unique(torii_id, slot): if two writers pick the
 * same slot, one insert throws a UNIQUE violation and we retry with a fresh
 * read — never trusting the client for slot numbers.
 */
export function allocatePlaque(db: DB, input: AllocateInput): AllocateResult {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      return runAllocation(db, input);
    } catch (err) {
      if (isUniqueViolation(err) && attempt < MAX_RETRIES - 1) continue;
      throw err;
    }
  }
  // Unreachable: the loop either returns or rethrows on the last attempt.
  throw new Error("slot allocation failed after retries");
}

/**
 * Place a plaque at an exact slot the visitor chose. No auto-reassignment: if
 * the slot is taken (UNIQUE violation), throw SlotTakenError so the UI can ask
 * them to pick another — the clicked block is where it must go, or nowhere.
 */
export function placePlaqueAtSlot(
  db: DB,
  input: AllocateInput,
  toriiIdx: number,
  slot: number
): AllocateResult {
  if (!Number.isInteger(slot) || slot < 0 || slot > 49) {
    throw new BadSlotError("slot 超出范围");
  }
  const tx = db.transaction((): AllocateResult => {
    const torii = db
      .prepare("select id, idx, capacity from torii where idx = ?")
      .get(toriiIdx) as { id: number; idx: number; capacity: number } | undefined;
    if (!torii) throw new BadSlotError("鸟居不存在");
    const plaque = insertPlaque(db, torii.id, slot, input);
    const fin = finalizeAfterInsert(db, torii.id, torii.idx, torii.capacity);
    return { plaque, toriiIdx: torii.idx, slot, ...fin };
  });
  try {
    return tx();
  } catch (err) {
    if (isUniqueViolation(err)) throw new SlotTakenError();
    throw err;
  }
}

function runAllocation(db: DB, input: AllocateInput): AllocateResult {
  const tx = db.transaction((): AllocateResult => {
    // Current torii = highest idx.
    const current = db
      .prepare("select id, idx, capacity from torii order by idx desc limit 1")
      .get() as { id: number; idx: number; capacity: number } | undefined;

    let toriiId: number;
    let toriiIdx: number;
    let capacity: number;
    if (!current) {
      const info = db
        .prepare("insert into torii (idx, capacity, created_at) values (1, 50, ?)")
        .run(nowIso());
      toriiId = Number(info.lastInsertRowid);
      toriiIdx = 1;
      capacity = 50;
    } else {
      toriiId = current.id;
      toriiIdx = current.idx;
      capacity = current.capacity;
    }

    // Smallest free slot on this torii.
    const taken = new Set(
      (db.prepare("select slot from plaque where torii_id = ?").all(toriiId) as {
        slot: number;
      }[]).map((r) => r.slot)
    );
    let slot = -1;
    for (let s = 0; s < capacity; s++) {
      if (!taken.has(s)) {
        slot = s;
        break;
      }
    }

    // Full → extend the 参道 with the next torii.
    if (slot === -1) {
      const nextIdx = toriiIdx + 1;
      const info = db
        .prepare("insert into torii (idx, capacity, created_at) values (?, 50, ?)")
        .run(nextIdx, nowIso());
      toriiId = Number(info.lastInsertRowid);
      toriiIdx = nextIdx;
      slot = 0;
    }

    const plaque = insertPlaque(db, toriiId, slot, input);
    const fin = finalizeAfterInsert(db, toriiId, toriiIdx, capacity);
    return { plaque, toriiIdx, slot, ...fin };
  });

  return tx();
}

/**
 * Called inside the insert transaction. If this torii's occupied slots now
 * equal its capacity, mark it completed (assign the least-used blessing), set
 * completed_at, and create the next (open) torii — all atomically, so the 50th
 * submission and only that one triggers completion exactly once.
 *
 * Occupancy counts ALL plaque rows for the torii regardless of status: slots
 * are never reused, so hidden/removed plaques still hold their slot.
 */
function finalizeAfterInsert(
  db: DB,
  toriiId: number,
  toriiIdx: number,
  capacity: number
): { completed: boolean; blessingText: string | null } {
  const filled = (
    db.prepare("select count(*) as c from plaque where torii_id = ?").get(toriiId) as {
      c: number;
    }
  ).c;
  if (filled < capacity) return { completed: false, blessingText: null };

  const blessing = pickLeastUsedBlessing(db);
  db.prepare(
    "update torii set status = 'completed', completed_at = ?, blessing_text = ? where id = ? and status = 'open'"
  ).run(nowIso(), blessing, toriiId);

  // Extend the 参道 with the next torii (unique(idx) guards against dupes).
  const exists = db
    .prepare("select 1 from torii where idx = ?")
    .get(toriiIdx + 1);
  if (!exists) {
    db.prepare(
      "insert into torii (idx, capacity, created_at) values (?, ?, ?)"
    ).run(toriiIdx + 1, capacity, nowIso());
  }
  return { completed: true, blessingText: blessing };
}

/** Choose the completion blessing currently used by the fewest toriis. */
function pickLeastUsedBlessing(db: DB): string {
  const rows = db
    .prepare(
      "select blessing_text as t, count(*) as c from torii where blessing_text is not null group by blessing_text"
    )
    .all() as { t: string; c: number }[];
  const used = new Map(rows.map((r) => [r.t, r.c]));
  let best = TORII_BLESSINGS[0];
  let bestCount = Infinity;
  for (const b of TORII_BLESSINGS) {
    const c = used.get(b) ?? 0;
    if (c < bestCount) {
      bestCount = c;
      best = b;
    }
  }
  return best;
}

/** Insert one plaque row and return it (throws UNIQUE on slot collision). */
function insertPlaque(
  db: DB,
  toriiId: number,
  slot: number,
  input: AllocateInput
): PlaqueRow {
  const id = randomUUID();
  db.prepare(
    `insert into plaque
       (id, torii_id, slot, pet_name, owner_name, pet_status, coat, delete_hash, ip_hash, status, created_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'visible', ?)`
  ).run(
    id,
    toriiId,
    slot,
    input.petName,
    input.ownerName,
    input.petStatus,
    input.coat,
    input.deleteHash,
    input.ipHash,
    nowIso()
  );
  return db
    .prepare(
      "select id, torii_id, slot, pet_name, owner_name, pet_status, coat, status, created_at from plaque where id = ?"
    )
    .get(id) as PlaqueRow;
}

function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Error &&
    "code" in err &&
    (err as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE"
  );
}

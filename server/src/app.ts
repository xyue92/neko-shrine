import express, { type Request } from "express";
import type { DB } from "./db";
import { nowIso, dayStr } from "./db";
import { clientIp, hashIp, genDeleteCode, hashDeleteCode, visitorHash } from "./crypto";
import { validateField, validateOptionalField, isBlocked } from "./moderation";
import {
  allowPerMinute,
  dailyPlaqueCount,
  DAILY_PLAQUE_LIMIT,
} from "./rateLimit";
import {
  allocatePlaque,
  placePlaqueAtSlot,
  SlotTakenError,
  BadSlotError,
  type PlaqueRow,
} from "./allocate";

const EVENT_NAMES = new Set([
  "enter",
  "wash_done",
  "plaque_created",
  "omikuji_draw",
  "amulet_click",
  "share_card",
  "ceremony_view",
  "ceremony_share",
  "cat_found",
  "cat_hint_used",
]);

const PET_STATUSES = new Set(["with_me", "passed"]);
// Coats a user may submit/select (8 — 'unknown' is only for legacy rows).
const COATS = new Set([
  "orange",
  "black",
  "white",
  "cow",
  "calico",
  "tabby",
  "gray",
  "point",
]);

/** Build the Express app around an open database. */
export function createApp(db: DB) {
  const app = express();
  app.use(express.json({ limit: "8kb" }));

  const ipHashOf = (req: Request) =>
    hashIp(clientIp(req.headers as Record<string, unknown>, req.socket.remoteAddress ?? ""));

  const recordEvent = (name: string, sessionId: string) => {
    db.prepare(
      "insert into event (name, session_id, created_at) values (?, ?, ?)"
    ).run(name, sessionId.slice(0, 64), nowIso());
  };

  app.get("/api/health", (_req, res) => res.json({ ok: true }));

  // --- Current torii + its occupied slots ---------------------------------
  app.get("/api/torii/current", (_req, res) => {
    const torii = db
      .prepare(
        "select id, idx, capacity, status from torii order by idx desc limit 1"
      )
      .get() as { id: number; idx: number; capacity: number; status: string };
    const occupied = (
      db
        .prepare("select slot from plaque where torii_id = ? order by slot")
        .all(torii.id) as { slot: number }[]
    ).map((r) => r.slot);
    res.json({
      torii: {
        idx: torii.idx,
        capacity: torii.capacity,
        status: torii.status,
        filled: occupied.length,
      },
      occupiedSlots: occupied,
    });
  });

  // --- One torii's completion status --------------------------------------
  app.get("/api/torii/:idx", (req, res) => {
    const idx = Number.parseInt(req.params.idx, 10);
    if (!Number.isInteger(idx)) return res.status(400).json({ error: "bad idx" });
    const torii = db
      .prepare(
        "select id, idx, capacity, status, completed_at, blessing_text from torii where idx = ?"
      )
      .get(idx) as
      | {
          id: number;
          idx: number;
          capacity: number;
          status: string;
          completed_at: string | null;
          blessing_text: string | null;
        }
      | undefined;
    if (!torii) return res.status(404).json({ error: "torii not found" });
    const filled = (
      db
        .prepare("select count(*) as c from plaque where torii_id = ?")
        .get(torii.id) as { c: number }
    ).c;
    res.json({
      idx: torii.idx,
      status: torii.status,
      filled,
      capacity: torii.capacity,
      completedAt: torii.completed_at,
      blessingText: torii.blessing_text,
    });
  });

  // --- Visible plaques on one torii (paged) -------------------------------
  app.get("/api/torii/:idx/plaques", (req, res) => {
    const idx = Number.parseInt(req.params.idx, 10);
    if (!Number.isInteger(idx)) return res.status(400).json({ error: "bad idx" });
    const torii = db.prepare("select id from torii where idx = ?").get(idx) as
      | { id: number }
      | undefined;
    if (!torii) return res.status(404).json({ error: "torii not found" });

    const limit = clamp(Number.parseInt(String(req.query.limit), 10) || 50, 1, 50);
    const offset = Math.max(0, Number.parseInt(String(req.query.offset), 10) || 0);

    const rows = db
      .prepare(
        `select id, slot, pet_name, owner_name, pet_status, coat, created_at
           from plaque
          where torii_id = ? and status = 'visible'
          order by slot limit ? offset ?`
      )
      .all(torii.id, limit, offset) as (PlaqueRow & { pet_name: string })[];

    // Belt-and-suspenders: filter blocklist at display time too.
    const plaques = rows
      .filter((r) => !isBlocked(r.pet_name) && !isBlocked(r.owner_name))
      .map(toPublicPlaque);

    const total = (
      db
        .prepare(
          "select count(*) as c from plaque where torii_id = ? and status = 'visible'"
        )
        .get(torii.id) as { c: number }
    ).c;

    res.json({ plaques, total });
  });

  // --- Create a plaque (validate → rate limit → atomic allocation) --------
  app.post("/api/plaques", (req, res) => {
    const ipHash = ipHashOf(req);

    if (!allowPerMinute(ipHash)) {
      return res.status(429).json({ error: "操作太频繁，请稍后再试" });
    }

    const pet = validateField("猫咪名字", req.body?.petName);
    if (!pet.ok) return res.status(400).json({ error: pet.reason });
    const owner = validateOptionalField("主人昵称", req.body?.ownerName);
    if (!owner.ok) return res.status(400).json({ error: owner.reason });

    const petStatus = req.body?.petStatus;
    if (!PET_STATUSES.has(petStatus)) {
      return res.status(400).json({ error: "猫咪状态无效" });
    }

    const coat = req.body?.coat;
    if (!COATS.has(coat)) {
      return res.status(400).json({ error: "请选择猫咪毛色" });
    }

    if (dailyPlaqueCount(db, ipHash) >= DAILY_PLAQUE_LIMIT) {
      return res.status(429).json({ error: "今天挂牌已达上限，明天再来吧" });
    }

    const deleteCode = genDeleteCode();
    const allocInput = {
      petName: pet.value,
      ownerName: owner.value,
      petStatus,
      coat,
      deleteHash: hashDeleteCode(deleteCode),
      ipHash,
    };

    // If the visitor picked a specific block, honor it; otherwise auto-fill.
    const wantsSlot =
      req.body?.slot !== undefined && req.body?.slot !== null;
    let result;
    try {
      if (wantsSlot) {
        const slot = Number(req.body.slot);
        const toriiIdx = Number(req.body?.toriiIdx);
        if (!Number.isInteger(toriiIdx)) {
          return res.status(400).json({ error: "缺少 toriiIdx" });
        }
        result = placePlaqueAtSlot(db, allocInput, toriiIdx, slot);
      } else {
        result = allocatePlaque(db, allocInput);
      }
    } catch (err) {
      if (err instanceof SlotTakenError) return res.status(409).json({ error: err.message });
      if (err instanceof BadSlotError) return res.status(400).json({ error: err.message });
      throw err;
    }

    recordEvent("plaque_created", String(req.body?.sessionId ?? ""));
    if (result.completed) {
      // Server-side completion event, carrying the torii index in session_id.
      recordEvent("torii_completed", `torii#${result.toriiIdx}`);
    }

    res.json({
      plaque: toPublicPlaque(result.plaque),
      toriiIdx: result.toriiIdx,
      slot: result.slot,
      deleteCode, // plaintext — returned exactly once
      completed: result.completed,
      blessingText: result.blessingText,
    });
  });

  // --- Delete with code (soft delete — slot is never reused) --------------
  app.delete("/api/plaques/:id", (req, res) => {
    const id = req.params.id;
    const row = db.prepare("select id, delete_hash from plaque where id = ?").get(id) as
      | { id: string; delete_hash: string }
      | undefined;
    if (!row) return res.status(404).json({ error: "名牌不存在" });

    const code = String(req.body?.deleteCode ?? "");
    if (hashDeleteCode(code) !== row.delete_hash) {
      return res.status(403).json({ error: "删除码不正确" });
    }
    // Soft delete: keep the row (slot stays occupied), hide the content.
    // The board renders blank; the torii's filled-count is unaffected.
    db.prepare("update plaque set status = 'removed' where id = ?").run(id);
    res.json({ ok: true });
  });

  // --- Edit coat with code (mainly for legacy 'unknown' plaques) -----------
  app.patch("/api/plaques/:id", (req, res) => {
    const id = req.params.id;
    const row = db.prepare("select id, delete_hash from plaque where id = ?").get(id) as
      | { id: string; delete_hash: string }
      | undefined;
    if (!row) return res.status(404).json({ error: "名牌不存在" });

    const code = String(req.body?.deleteCode ?? req.body?.delete_code ?? "");
    if (hashDeleteCode(code) !== row.delete_hash) {
      return res.status(403).json({ error: "删除码不正确" });
    }
    const coat = req.body?.coat;
    if (!COATS.has(coat)) {
      return res.status(400).json({ error: "请选择有效的毛色" });
    }
    db.prepare("update plaque set coat = ? where id = ?").run(coat, id);
    res.json({ ok: true, coat });
  });

  // --- Report (auto-hide at 3) --------------------------------------------
  app.post("/api/plaques/:id/report", (req, res) => {
    const id = req.params.id;
    const row = db.prepare("select id, status from plaque where id = ?").get(id) as
      | { id: string; status: string }
      | undefined;
    if (!row) return res.status(404).json({ error: "名牌不存在" });

    db.prepare(
      "insert into report (plaque_id, reason, created_at) values (?, ?, ?)"
    ).run(id, typeof req.body?.reason === "string" ? req.body.reason.slice(0, 200) : null, nowIso());

    const count = (
      db.prepare("select count(*) as c from report where plaque_id = ?").get(id) as {
        c: number;
      }
    ).c;

    let hidden = row.status === "hidden";
    if (count >= 3 && !hidden) {
      db.prepare("update plaque set status = 'hidden' where id = ?").run(id);
      hidden = true;
    }
    res.json({ ok: true, reports: count, hidden });
  });

  // --- Ring a bell for someone's plaque (anonymous, once/day/visitor) -----
  app.post("/api/plaques/:id/bell", (req, res) => {
    const id = req.params.id;
    const plaque = db
      .prepare("select id from plaque where id = ? and status = 'visible'")
      .get(id) as { id: string } | undefined;
    if (!plaque) return res.status(404).json({ error: "名牌不存在" });

    const sessionId = String(req.body?.sessionId ?? "");
    const vhash = visitorHash(
      clientIp(req.headers as Record<string, unknown>, req.socket.remoteAddress ?? ""),
      sessionId
    );
    const today = dayStr(0);

    // Already rang this plaque today → idempotent success, no rate impact.
    const already = db
      .prepare(
        "select 1 from bell_ring where plaque_id = ? and visitor_hash = ? and ring_date = ?"
      )
      .get(id, vhash, today);
    if (already) return res.json({ ok: true, already: true });

    // Anti-abuse: at most 30 new rings per visitor per day.
    const todayCount = (
      db
        .prepare("select count(*) as c from bell_ring where visitor_hash = ? and ring_date = ?")
        .get(vhash, today) as { c: number }
    ).c;
    if (todayCount >= 30) {
      return res.status(429).json({ error: "今天的祝福送得太多啦，明天再来" });
    }

    db.prepare(
      "insert into bell_ring (plaque_id, visitor_hash, ring_date, created_at) values (?, ?, ?, ?)"
    ).run(id, vhash, today, nowIso());
    recordEvent("bell_ring", sessionId);
    res.json({ ok: true, already: false });
  });

  // --- Owner-only bell counts (requires each plaque's delete code) --------
  app.post("/api/my/bells", (req, res) => {
    const items = Array.isArray(req.body?.plaques) ? req.body.plaques : req.body;
    if (!Array.isArray(items)) return res.status(400).json({ error: "bad body" });

    const today = dayStr(0);
    const yesterday = dayStr(-1);
    const countFor = db.prepare(
      "select count(*) as c from bell_ring where plaque_id = ?"
    );
    const countForDate = db.prepare(
      "select count(*) as c from bell_ring where plaque_id = ? and ring_date = ?"
    );

    const out: { id: string; today: number; yesterday: number; total: number }[] = [];
    for (const item of items.slice(0, 50)) {
      const id = String(item?.id ?? "");
      const code = String(item?.deleteCode ?? item?.delete_code ?? "");
      const row = db.prepare("select delete_hash from plaque where id = ?").get(id) as
        | { delete_hash: string }
        | undefined;
      if (!row || hashDeleteCode(code) !== row.delete_hash) continue; // code must match
      out.push({
        id,
        today: (countForDate.get(id, today) as { c: number }).c,
        yesterday: (countForDate.get(id, yesterday) as { c: number }).c,
        total: (countFor.get(id) as { c: number }).c,
      });
    }
    recordEvent("my_bells_view", String(req.body?.sessionId ?? ""));
    res.json({ bells: out });
  });

  // --- Which torii each of my plaques is on (public: status only) ---------
  app.post("/api/my/torii-status", (req, res) => {
    const items = Array.isArray(req.body?.plaques) ? req.body.plaques : req.body;
    if (!Array.isArray(items)) return res.status(400).json({ error: "bad body" });
    const stmt = db.prepare(
      `select t.idx as idx, t.status as status, t.completed_at as completed_at
         from plaque p join torii t on t.id = p.torii_id
        where p.id = ?`
    );
    const out: {
      id: string;
      toriiIdx: number;
      status: string;
      completedAt: string | null;
    }[] = [];
    for (const item of items.slice(0, 50)) {
      const id = String(item?.id ?? item?.plaque_id ?? "");
      const row = stmt.get(id) as
        | { idx: number; status: string; completed_at: string | null }
        | undefined;
      if (row) {
        out.push({ id, toriiIdx: row.idx, status: row.status, completedAt: row.completed_at });
      }
    }
    res.json({ toriis: out });
  });

  // --- Analytics events ----------------------------------------------------
  app.post("/api/events", (req, res) => {
    const name = req.body?.name;
    if (typeof name !== "string" || !EVENT_NAMES.has(name)) {
      return res.status(400).json({ error: "未知事件" });
    }
    recordEvent(name, String(req.body?.sessionId ?? ""));
    res.json({ ok: true });
  });

  return app;
}

function toPublicPlaque(row: {
  id: string;
  slot: number;
  pet_name: string;
  owner_name: string;
  pet_status: string;
  coat?: string;
  status?: string;
  created_at: string;
}) {
  return {
    id: row.id,
    slot: row.slot,
    petName: row.pet_name,
    ownerName: row.owner_name,
    status: row.pet_status, // 'with_me' | 'passed' (board color)
    coat: row.coat ?? "unknown",
    createdAt: row.created_at,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

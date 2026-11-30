/**
 * 猫の神社 backend on Cloudflare Workers + D1.
 * A rewrite of the Node/Express/SQLite server with the same REST API.
 */

export interface Env {
  DB: D1Database;
  NEKO_SALT?: string;
}

// ---- constants ----------------------------------------------------------
const DAILY_PLAQUE_LIMIT = 3;
const PER_MINUTE_LIMIT = 5;
const DAILY_BELL_LIMIT = 30;
const DAY_TZ = "Asia/Shanghai";

const PET_STATUSES = new Set(["with_me", "passed"]);
const COATS = new Set(["orange", "black", "white", "cow", "calico", "tabby", "gray", "point"]);
const EVENT_NAMES = new Set([
  "enter", "wash_done", "plaque_created", "omikuji_draw", "amulet_click",
  "share_card", "ceremony_view", "ceremony_share", "cat_found", "cat_hint_used",
]);

const BLOCKLIST = ["加微信", "加vx", "代购", "刷单", "fuck", "shit", "傻逼", "垃圾", "广告", "赌博"];

const TORII_BLESSINGS = [
  "五十个名字，一同住进了这座门。",
  "风穿过这里时，会轻轻念出每一个名字。",
  "这座鸟居记得所有来过的温柔。",
  "愿这扇门下，走过的脚步都被善待。",
  "五十份想念，凑成了一个暖和的屋檐。",
  "它们的名字并肩挂着，像晒在一起的被子。",
  "这里的花，会替所有人记得。",
  "愿每一个被挂上的名字，夜里都不孤单。",
  "五十盏小小的光，连成了一条回家的路。",
  "门成了，愿你们想念的都安好。",
];

// ---- small helpers ------------------------------------------------------
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,DELETE,PATCH,OPTIONS",
  "access-control-allow-headers": "content-type",
};
function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", ...CORS },
  });
}

function nowIso(): string {
  return new Date().toISOString();
}
function dayStr(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: DAY_TZ }).format(d);
}

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(s: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
}
function salt(env: Env): string {
  return env.NEKO_SALT ?? "neko-shrine-dev-salt";
}
const hashIp = (env: Env, ip: string) => sha256(`ip:${salt(env)}:${ip}`);
const hashDeleteCode = (env: Env, code: string) => sha256(`del:${salt(env)}:${code}`);
const visitorHash = (env: Env, ip: string, session: string) =>
  sha256(`v:${salt(env)}:${ip}:${session}`);
function genDeleteCode(): string {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(a[0] % 1_000_000).padStart(6, "0");
}
function clientIp(req: Request): string {
  return req.headers.get("CF-Connecting-IP") || req.headers.get("x-forwarded-for") || "local";
}

// ---- moderation ---------------------------------------------------------
const ALLOWED =
  /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}a-zA-Z0-9·・ー—\-_.．。，,、！!？?～~\s]+$/u;
const URL_RE = /(https?:\/\/|www\.|\.(com|cn|net|org|io|co|me|xyz|top|vip|shop|wang)\b)/i;
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_RE = /\d[\d\s-]{5,}\d/;
const CONTACT_RE = /(微信|weixin|wechat|vx|v信|＋v|加v|扣扣|telegram|whatsapp|\bline\b)/i;

interface FieldResult {
  ok: boolean;
  value: string;
  reason?: string;
}
function isBlocked(text: string): boolean {
  const t = text.toLowerCase();
  return BLOCKLIST.some((w) => t.includes(w));
}
function validateField(label: string, raw: unknown): FieldResult {
  if (typeof raw !== "string") return { ok: false, value: "", reason: `${label}缺失` };
  const value = raw.trim();
  const len = [...value].length;
  if (len < 1) return { ok: false, value, reason: `${label}不能为空` };
  if (len > 10) return { ok: false, value, reason: `${label}最多 10 个字符` };
  if (!ALLOWED.test(value)) return { ok: false, value, reason: `${label}含有不允许的字符` };
  if (URL_RE.test(value) || EMAIL_RE.test(value) || PHONE_RE.test(value) || CONTACT_RE.test(value))
    return { ok: false, value, reason: `${label}不能包含网址、电话或联系方式` };
  if (isBlocked(value)) return { ok: false, value, reason: `${label}含有屏蔽词` };
  return { ok: true, value };
}
function validateOptionalField(label: string, raw: unknown): FieldResult {
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === ""))
    return { ok: true, value: "" };
  return validateField(label, raw);
}

// ---- DB helpers ---------------------------------------------------------
function isUnique(e: unknown): boolean {
  return e instanceof Error && /UNIQUE/i.test(e.message);
}
async function recordEvent(env: Env, name: string, sessionId: string): Promise<void> {
  await env.DB.prepare("insert into event (name, session_id, created_at) values (?, ?, ?)")
    .bind(name, String(sessionId).slice(0, 64), nowIso())
    .run();
}

function toPublicPlaque(row: Record<string, unknown>) {
  return {
    id: row.id,
    slot: row.slot,
    petName: row.pet_name,
    ownerName: row.owner_name,
    status: row.pet_status, // 'with_me' | 'passed'
    coat: row.coat ?? "unknown",
    createdAt: row.created_at,
  };
}

// ---- plaque creation (atomic via UNIQUE + retry) ------------------------
interface AllocInput {
  petName: string;
  ownerName: string;
  petStatus: string;
  coat: string;
  deleteHash: string;
  ipHash: string;
}
class SlotTaken extends Error {}
class BadSlot extends Error {}

async function finalize(env: Env, toriiId: number, toriiIdx: number, capacity: number) {
  const cnt = (await env.DB.prepare("select count(*) as c from plaque where torii_id = ?")
    .bind(toriiId)
    .first<{ c: number }>())!.c;
  if (cnt < capacity) return { completed: false, blessingText: null as string | null };

  const rows = (
    await env.DB.prepare(
      "select blessing_text as t, count(*) as c from torii where blessing_text is not null group by blessing_text"
    ).all<{ t: string; c: number }>()
  ).results;
  const used = new Map(rows.map((r) => [r.t, r.c]));
  let blessing = TORII_BLESSINGS[0];
  let best = Infinity;
  for (const b of TORII_BLESSINGS) {
    const c = used.get(b) ?? 0;
    if (c < best) { best = c; blessing = b; }
  }
  await env.DB.prepare(
    "update torii set status='completed', completed_at=?, blessing_text=? where id=? and status='open'"
  ).bind(nowIso(), blessing, toriiId).run();
  await env.DB.prepare("insert or ignore into torii (idx, capacity, status, created_at) values (?, ?, 'open', ?)")
    .bind(toriiIdx + 1, capacity, nowIso())
    .run();
  return { completed: true, blessingText: blessing };
}

async function createPlaque(env: Env, input: AllocInput, chosen?: { toriiIdx: number; slot: number }) {
  for (let attempt = 0; attempt < 8; attempt++) {
    let toriiId: number, toriiIdx: number, capacity: number, slot: number;

    if (chosen) {
      if (!Number.isInteger(chosen.slot) || chosen.slot < 0 || chosen.slot > 49) throw new BadSlot("slot 超出范围");
      const t = await env.DB.prepare("select id, idx, capacity from torii where idx = ?")
        .bind(chosen.toriiIdx)
        .first<{ id: number; idx: number; capacity: number }>();
      if (!t) throw new BadSlot("鸟居不存在");
      toriiId = t.id; toriiIdx = t.idx; capacity = t.capacity; slot = chosen.slot;
    } else {
      const cur = await env.DB.prepare("select id, idx, capacity from torii order by idx desc limit 1")
        .first<{ id: number; idx: number; capacity: number }>();
      if (!cur) throw new Error("no torii");
      const taken = new Set(
        (await env.DB.prepare("select slot from plaque where torii_id = ?").bind(cur.id).all<{ slot: number }>())
          .results.map((r) => r.slot)
      );
      slot = -1;
      for (let s = 0; s < cur.capacity; s++) if (!taken.has(s)) { slot = s; break; }
      if (slot === -1) {
        // Current torii full → add the next one and retry against it.
        await env.DB.prepare("insert or ignore into torii (idx, capacity, status, created_at) values (?, 50, 'open', ?)")
          .bind(cur.idx + 1, nowIso())
          .run();
        continue;
      }
      toriiId = cur.id; toriiIdx = cur.idx; capacity = cur.capacity;
    }

    const id = crypto.randomUUID();
    try {
      await env.DB.prepare(
        `insert into plaque (id, torii_id, slot, pet_name, owner_name, pet_status, coat, delete_hash, ip_hash, status, created_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'visible', ?)`
      ).bind(id, toriiId, slot, input.petName, input.ownerName, input.petStatus, input.coat, input.deleteHash, input.ipHash, nowIso())
        .run();
    } catch (e) {
      if (isUnique(e)) {
        if (chosen) throw new SlotTaken("这个位置刚被挂上了，换一个空位吧");
        continue; // someone took our auto slot — re-read and retry
      }
      throw e;
    }

    const fin = await finalize(env, toriiId, toriiIdx, capacity);
    const plaque = await env.DB.prepare(
      "select id, slot, pet_name, owner_name, pet_status, coat, created_at from plaque where id = ?"
    ).bind(id).first<Record<string, unknown>>();
    return { plaque: plaque!, toriiIdx, slot, ...fin };
  }
  throw new Error("slot allocation failed after retries");
}

// ---- rate limits (via D1, since Workers has no shared memory) -----------
async function dailyPlaqueCount(env: Env, ipHash: string): Promise<number> {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const row = await env.DB.prepare("select count(*) as c from plaque where ip_hash = ? and created_at >= ?")
    .bind(ipHash, start.toISOString())
    .first<{ c: number }>();
  return row?.c ?? 0;
}
async function perMinuteCount(env: Env, ipHash: string): Promise<number> {
  const since = new Date(Date.now() - 60_000).toISOString();
  const row = await env.DB.prepare("select count(*) as c from plaque where ip_hash = ? and created_at >= ?")
    .bind(ipHash, since)
    .first<{ c: number }>();
  return row?.c ?? 0;
}

// ---- router -------------------------------------------------------------
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const body = async () => {
      try { return (await request.json()) as Record<string, any>; } catch { return {}; }
    };

    try {
      if (path === "/api/health") return json({ ok: true });

      if (path === "/api/torii/current" && method === "GET") {
        const torii = (await env.DB.prepare("select id, idx, capacity, status from torii order by idx desc limit 1")
          .first<{ id: number; idx: number; capacity: number; status: string }>())!;
        const occupied = (await env.DB.prepare("select slot from plaque where torii_id = ? order by slot")
          .bind(torii.id).all<{ slot: number }>()).results.map((r) => r.slot);
        return json({
          torii: { idx: torii.idx, capacity: torii.capacity, status: torii.status, filled: occupied.length },
          occupiedSlots: occupied,
        });
      }

      let m = path.match(/^\/api\/torii\/(\d+)$/);
      if (m && method === "GET") {
        const idx = Number(m[1]);
        const t = await env.DB.prepare(
          "select id, idx, capacity, status, completed_at, blessing_text from torii where idx = ?"
        ).bind(idx).first<Record<string, unknown>>();
        if (!t) return json({ error: "torii not found" }, 404);
        const filled = (await env.DB.prepare("select count(*) as c from plaque where torii_id = ?")
          .bind(t.id).first<{ c: number }>())!.c;
        return json({
          idx: t.idx, status: t.status, filled, capacity: t.capacity,
          completedAt: t.completed_at, blessingText: t.blessing_text,
        });
      }

      m = path.match(/^\/api\/torii\/(\d+)\/plaques$/);
      if (m && method === "GET") {
        const idx = Number(m[1]);
        const t = await env.DB.prepare("select id from torii where idx = ?").bind(idx).first<{ id: number }>();
        if (!t) return json({ error: "torii not found" }, 404);
        const limit = clampInt(url.searchParams.get("limit"), 50, 1, 50);
        const offset = Math.max(0, clampInt(url.searchParams.get("offset"), 0, 0, 1e9));
        const rows = (await env.DB.prepare(
          `select id, slot, pet_name, owner_name, pet_status, coat, created_at
             from plaque where torii_id = ? and status = 'visible' order by slot limit ? offset ?`
        ).bind(t.id, limit, offset).all<Record<string, unknown>>()).results;
        const plaques = rows
          .filter((r) => !isBlocked(String(r.pet_name)) && !isBlocked(String(r.owner_name)))
          .map(toPublicPlaque);
        const total = (await env.DB.prepare(
          "select count(*) as c from plaque where torii_id = ? and status = 'visible'"
        ).bind(t.id).first<{ c: number }>())!.c;
        return json({ plaques, total });
      }

      if (path === "/api/plaques" && method === "POST") {
        const b = await body();
        const ipHash = await hashIp(env, clientIp(request));
        if ((await perMinuteCount(env, ipHash)) >= PER_MINUTE_LIMIT)
          return json({ error: "操作太频繁，请稍后再试" }, 429);
        const pet = validateField("猫咪名字", b.petName);
        if (!pet.ok) return json({ error: pet.reason }, 400);
        const owner = validateOptionalField("主人昵称", b.ownerName);
        if (!owner.ok) return json({ error: owner.reason }, 400);
        if (!PET_STATUSES.has(b.petStatus)) return json({ error: "猫咪状态无效" }, 400);
        if (!COATS.has(b.coat)) return json({ error: "请选择猫咪毛色" }, 400);
        if ((await dailyPlaqueCount(env, ipHash)) >= DAILY_PLAQUE_LIMIT)
          return json({ error: "今天挂牌已达上限，明天再来吧" }, 429);

        const deleteCode = genDeleteCode();
        const input: AllocInput = {
          petName: pet.value, ownerName: owner.value, petStatus: b.petStatus, coat: b.coat,
          deleteHash: await hashDeleteCode(env, deleteCode), ipHash,
        };
        const wantsSlot = b.slot !== undefined && b.slot !== null;
        let result;
        try {
          result = wantsSlot
            ? await createPlaque(env, input, { toriiIdx: Number(b.toriiIdx), slot: Number(b.slot) })
            : await createPlaque(env, input);
        } catch (e) {
          if (e instanceof SlotTaken) return json({ error: e.message }, 409);
          if (e instanceof BadSlot) return json({ error: e.message }, 400);
          throw e;
        }
        await recordEvent(env, "plaque_created", String(b.sessionId ?? ""));
        if (result.completed) await recordEvent(env, "torii_completed", `torii#${result.toriiIdx}`);
        return json({
          plaque: toPublicPlaque(result.plaque),
          toriiIdx: result.toriiIdx, slot: result.slot, deleteCode,
          completed: result.completed, blessingText: result.blessingText,
        });
      }

      m = path.match(/^\/api\/plaques\/([^/]+)$/);
      if (m && method === "DELETE") {
        const id = m[1];
        const row = await env.DB.prepare("select delete_hash from plaque where id = ?").bind(id)
          .first<{ delete_hash: string }>();
        if (!row) return json({ error: "名牌不存在" }, 404);
        if ((await hashDeleteCode(env, String((await body()).deleteCode ?? ""))) !== row.delete_hash)
          return json({ error: "删除码不正确" }, 403);
        await env.DB.prepare("update plaque set status = 'removed' where id = ?").bind(id).run();
        return json({ ok: true });
      }
      if (m && method === "PATCH") {
        const id = m[1];
        const b = await body();
        const row = await env.DB.prepare("select delete_hash from plaque where id = ?").bind(id)
          .first<{ delete_hash: string }>();
        if (!row) return json({ error: "名牌不存在" }, 404);
        if ((await hashDeleteCode(env, String(b.deleteCode ?? b.delete_code ?? ""))) !== row.delete_hash)
          return json({ error: "删除码不正确" }, 403);
        if (!COATS.has(b.coat)) return json({ error: "请选择有效的毛色" }, 400);
        await env.DB.prepare("update plaque set coat = ? where id = ?").bind(b.coat, id).run();
        return json({ ok: true, coat: b.coat });
      }

      m = path.match(/^\/api\/plaques\/([^/]+)\/report$/);
      if (m && method === "POST") {
        const id = m[1];
        const b = await body();
        const row = await env.DB.prepare("select status from plaque where id = ?").bind(id)
          .first<{ status: string }>();
        if (!row) return json({ error: "名牌不存在" }, 404);
        await env.DB.prepare("insert into report (plaque_id, reason, created_at) values (?, ?, ?)")
          .bind(id, typeof b.reason === "string" ? b.reason.slice(0, 200) : null, nowIso())
          .run();
        const count = (await env.DB.prepare("select count(*) as c from report where plaque_id = ?")
          .bind(id).first<{ c: number }>())!.c;
        let hidden = row.status === "hidden";
        if (count >= 3 && !hidden) {
          await env.DB.prepare("update plaque set status = 'hidden' where id = ?").bind(id).run();
          hidden = true;
        }
        return json({ ok: true, reports: count, hidden });
      }

      m = path.match(/^\/api\/plaques\/([^/]+)\/bell$/);
      if (m && method === "POST") {
        const id = m[1];
        const b = await body();
        const plaque = await env.DB.prepare("select id from plaque where id = ? and status = 'visible'")
          .bind(id).first();
        if (!plaque) return json({ error: "名牌不存在" }, 404);
        const vhash = await visitorHash(env, clientIp(request), String(b.sessionId ?? ""));
        const today = dayStr(0);
        const already = await env.DB.prepare(
          "select 1 from bell_ring where plaque_id = ? and visitor_hash = ? and ring_date = ?"
        ).bind(id, vhash, today).first();
        if (already) return json({ ok: true, already: true });
        const todayCount = (await env.DB.prepare(
          "select count(*) as c from bell_ring where visitor_hash = ? and ring_date = ?"
        ).bind(vhash, today).first<{ c: number }>())!.c;
        if (todayCount >= DAILY_BELL_LIMIT) return json({ error: "今天的祝福送得太多啦，明天再来" }, 429);
        await env.DB.prepare(
          "insert into bell_ring (plaque_id, visitor_hash, ring_date, created_at) values (?, ?, ?, ?)"
        ).bind(id, vhash, today, nowIso()).run();
        await recordEvent(env, "bell_ring", String(b.sessionId ?? ""));
        return json({ ok: true, already: false });
      }

      if (path === "/api/my/bells" && method === "POST") {
        const b = await body();
        const items = Array.isArray(b.plaques) ? b.plaques : [];
        const today = dayStr(0);
        const yesterday = dayStr(-1);
        const out: { id: string; today: number; yesterday: number; total: number }[] = [];
        for (const item of items.slice(0, 50)) {
          const id = String(item?.id ?? "");
          const row = await env.DB.prepare("select delete_hash from plaque where id = ?").bind(id)
            .first<{ delete_hash: string }>();
          if (!row) continue;
          if ((await hashDeleteCode(env, String(item?.deleteCode ?? ""))) !== row.delete_hash) continue;
          const c = async (where: string, ...a: unknown[]) =>
            (await env.DB.prepare(`select count(*) as c from bell_ring where ${where}`).bind(...a).first<{ c: number }>())!.c;
          out.push({
            id,
            today: await c("plaque_id = ? and ring_date = ?", id, today),
            yesterday: await c("plaque_id = ? and ring_date = ?", id, yesterday),
            total: await c("plaque_id = ?", id),
          });
        }
        return json({ bells: out });
      }

      if (path === "/api/my/torii-status" && method === "POST") {
        const b = await body();
        const items = Array.isArray(b.plaques) ? b.plaques : [];
        const out: { id: string; toriiIdx: number; status: string; completedAt: string | null }[] = [];
        for (const item of items.slice(0, 50)) {
          const id = String(item?.id ?? "");
          const row = await env.DB.prepare(
            `select t.idx as idx, t.status as status, t.completed_at as completed_at
               from plaque p join torii t on t.id = p.torii_id where p.id = ?`
          ).bind(id).first<{ idx: number; status: string; completed_at: string | null }>();
          if (row) out.push({ id, toriiIdx: row.idx, status: row.status, completedAt: row.completed_at });
        }
        return json({ toriis: out });
      }

      if (path === "/api/events" && method === "POST") {
        const b = await body();
        if (typeof b.name !== "string" || !EVENT_NAMES.has(b.name)) return json({ error: "未知事件" }, 400);
        await recordEvent(env, b.name, String(b.sessionId ?? ""));
        return json({ ok: true });
      }

      return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : "server error" }, 500);
    }
  },
};

function clampInt(v: string | null, dflt: number, lo: number, hi: number): number {
  const n = v == null ? NaN : parseInt(v, 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, n));
}

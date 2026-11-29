/**
 * End-to-end checks for the M4 backend. Each scenario spins up a fresh
 * in-memory DB + server so slot numbering is isolated. Run: `npm test`.
 */
import type { AddressInfo } from "node:net";
import { openDb } from "./db";
import { createApp } from "./app";
import { resetRateLimits } from "./rateLimit";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.error(`  ✗ ${name} ${detail}`);
  }
}

function freshServer() {
  resetRateLimits();
  const db = openDb(":memory:");
  const app = createApp(db);
  const server = app.listen(0);
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;
  return { base, close: () => new Promise<void>((r) => server.close(() => r())) };
}

// Each distinct `ip` becomes a distinct X-Forwarded-For (distinct ip-hash).
/* eslint-disable @typescript-eslint/no-explicit-any */
async function post(base: string, path: string, body: unknown, ip = "1.1.1.1") {
  const res = await fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as any };
}
async function del(base: string, path: string, body: unknown) {
  const res = await fetch(base + path, {
    method: "DELETE",
    headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as any };
}
async function get(base: string, path: string) {
  const res = await fetch(base + path);
  return { status: res.status, json: (await res.json().catch(() => ({}))) as any };
}

const valid = { petName: "小鱼", ownerName: "阿年", petStatus: "with_me" };

async function run() {
  // 1. First torii + allocation starts at slot 0.
  {
    const { base, close } = freshServer();
    const cur = await get(base, "/api/torii/current");
    check("current torii is #1, empty", cur.json.torii?.idx === 1 && cur.json.occupiedSlots.length === 0);

    const r = await post(base, "/api/plaques", valid, "10.0.0.1");
    check("first plaque → torii 1, slot 0", r.status === 200 && r.json.toriiIdx === 1 && r.json.slot === 0, JSON.stringify(r.json));
    check("delete code is 6 digits", /^\d{6}$/.test(r.json.deleteCode ?? ""), r.json.deleteCode);
    await close();
  }

  // 1b. Chosen slot is honored; a taken slot returns 409.
  {
    const { base, close } = freshServer();
    const r = await post(base, "/api/plaques", { ...valid, toriiIdx: 1, slot: 37 }, "10.9.0.1");
    check("chosen slot 37 is honored", r.status === 200 && r.json.slot === 37, JSON.stringify(r.json));
    const dup = await post(base, "/api/plaques", { ...valid, toriiIdx: 1, slot: 37 }, "10.9.0.2");
    check("re-choosing a taken slot → 409", dup.status === 409, JSON.stringify(dup.json));
    const bad = await post(base, "/api/plaques", { ...valid, toriiIdx: 1, slot: 99 }, "10.9.0.3");
    check("out-of-range slot → 400", bad.status === 400, JSON.stringify(bad.json));
    await close();
  }

  // 2. Moderation rejects URLs / phones / blocklist / bad length.
  {
    const { base, close } = freshServer();
    const url = await post(base, "/api/plaques", { ...valid, petName: "see cat.com" }, "10.0.1.1");
    check("URL in name rejected (400)", url.status === 400, JSON.stringify(url.json));
    const phone = await post(base, "/api/plaques", { ...valid, petName: "13800138", }, "10.0.1.2");
    check("phone-like name rejected (400)", phone.status === 400, JSON.stringify(phone.json));
    const blocked = await post(base, "/api/plaques", { ...valid, ownerName: "加微信" }, "10.0.1.3");
    check("blocklist word rejected (400)", blocked.status === 400, JSON.stringify(blocked.json));
    const long = await post(base, "/api/plaques", { ...valid, petName: "超过十个字符的名字啦啦" }, "10.0.1.4");
    check("too-long name rejected (400)", long.status === 400, JSON.stringify(long.json));
    const badStatus = await post(base, "/api/plaques", { ...valid, petStatus: "???" }, "10.0.1.5");
    check("bad pet_status rejected (400)", badStatus.status === 400);
    await close();
  }

  // 3. Concurrency: two parallel submits never share a slot.
  {
    const { base, close } = freshServer();
    const [a, b] = await Promise.all([
      post(base, "/api/plaques", valid, "10.0.2.1"),
      post(base, "/api/plaques", valid, "10.0.2.2"),
    ]);
    check("concurrent submits get distinct slots", a.json.slot !== b.json.slot, `${a.json.slot} vs ${b.json.slot}`);
    await close();
  }

  // 4. Torii auto-extends: the 51st plaque lands on torii 2, slot 0.
  {
    const { base, close } = freshServer();
    let last: Awaited<ReturnType<typeof post>> | null = null;
    for (let i = 0; i < 51; i++) {
      last = await post(base, "/api/plaques", valid, `11.0.${Math.floor(i / 250)}.${i % 250}`);
      if (last.status !== 200) {
        check(`fill submit #${i} ok`, false, JSON.stringify(last.json));
        break;
      }
    }
    check("51st plaque → torii 2, slot 0", last?.json.toriiIdx === 2 && last?.json.slot === 0, JSON.stringify(last?.json));
    const cur = await get(base, "/api/torii/current");
    check("current torii advanced to #2", cur.json.torii?.idx === 2);
    await close();
  }

  // 5. Daily per-ip limit (3) then 429.
  {
    const { base, close } = freshServer();
    const ip = "12.0.0.9";
    const r1 = await post(base, "/api/plaques", valid, ip);
    const r2 = await post(base, "/api/plaques", valid, ip);
    const r3 = await post(base, "/api/plaques", valid, ip);
    const r4 = await post(base, "/api/plaques", valid, ip);
    check("3 plaques allowed, 4th blocked (429)", r1.status === 200 && r2.status === 200 && r3.status === 200 && r4.status === 429, `${r1.status}${r2.status}${r3.status}${r4.status}`);
    await close();
  }

  // 6. Delete with wrong vs right code; slot frees.
  {
    const { base, close } = freshServer();
    const made = await post(base, "/api/plaques", valid, "13.0.0.1");
    const id = made.json.plaque.id;
    const wrong = await del(base, `/api/plaques/${id}`, { deleteCode: "000000" });
    check("wrong delete code rejected (403)", wrong.status === 403, JSON.stringify(wrong.json));
    const right = await del(base, `/api/plaques/${id}`, { deleteCode: made.json.deleteCode });
    check("correct delete code deletes (200)", right.status === 200);
    const cur = await get(base, "/api/torii/current");
    check("slot freed after delete", !cur.json.occupiedSlots.includes(made.json.slot));
    await close();
  }

  // 7. Three reports auto-hide; hidden plaque not shown.
  {
    const { base, close } = freshServer();
    const made = await post(base, "/api/plaques", valid, "14.0.0.1");
    const id = made.json.plaque.id;
    await post(base, `/api/plaques/${id}/report`, { reason: "test" }, "a");
    await post(base, `/api/plaques/${id}/report`, { reason: "test" }, "b");
    const third = await post(base, `/api/plaques/${id}/report`, { reason: "test" }, "c");
    check("auto-hidden after 3 reports", third.json.hidden === true, JSON.stringify(third.json));
    const list = await get(base, "/api/torii/1/plaques");
    check("hidden plaque excluded from listing", !list.json.plaques.some((p: { id: string }) => p.id === id));
    await close();
  }

  // 8. Events endpoint validates the name.
  {
    const { base, close } = freshServer();
    const ok = await post(base, "/api/events", { name: "amulet_click", sessionId: "s1" }, "15.0.0.1");
    const bad = await post(base, "/api/events", { name: "free_text_hax" }, "15.0.0.2");
    check("valid event accepted, unknown rejected", ok.status === 200 && bad.status === 400);
    await close();
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

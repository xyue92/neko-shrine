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
async function patch(base: string, path: string, body: unknown) {
  const res = await fetch(base + path, {
    method: "PATCH",
    headers: { "content-type": "application/json", "x-forwarded-for": "8.8.8.8" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as any };
}
async function get(base: string, path: string) {
  const res = await fetch(base + path);
  return { status: res.status, json: (await res.json().catch(() => ({}))) as any };
}

const valid = { petName: "小鱼", ownerName: "阿年", petStatus: "with_me", coat: "orange" };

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
    // Owner nickname is optional.
    const noOwner = await post(base, "/api/plaques", { petName: "无名", petStatus: "with_me", coat: "white" }, "10.0.1.6");
    check("missing owner accepted (owner optional)", noOwner.status === 200 && noOwner.json.plaque.ownerName === "", JSON.stringify(noOwner.json));
    const emptyOwner = await post(base, "/api/plaques", { ...valid, ownerName: "   " }, "10.0.1.7");
    check("blank owner accepted", emptyOwner.status === 200 && emptyOwner.json.plaque.ownerName === "");
    await close();
  }

  // 2c. Duplicate name/owner/coat is fine — only the slot must differ.
  {
    const { base, close } = freshServer();
    const dup = { petName: "豆豆", ownerName: "阿年", petStatus: "with_me", coat: "orange" };
    const a = await post(base, "/api/plaques", dup, "17.0.0.1");
    const b = await post(base, "/api/plaques", dup, "17.0.0.2");
    check("identical plaques both succeed", a.status === 200 && b.status === 200, `${a.status}/${b.status}`);
    check("identical plaques land on different slots", a.json.slot !== b.json.slot, `${a.json.slot} vs ${b.json.slot}`);
    const list = await get(base, "/api/torii/1/plaques");
    const sameName = list.json.plaques.filter((p: { petName: string }) => p.petName === "豆豆");
    check("both duplicates are listed", sameName.length === 2, `found ${sameName.length}`);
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

  // 4b. The 50th plaque completes the torii (status + blessing) & creates next.
  {
    const { base, close } = freshServer();
    let fiftieth: Awaited<ReturnType<typeof post>> | null = null;
    for (let i = 0; i < 50; i++) {
      fiftieth = await post(base, "/api/plaques", valid, `20.0.${Math.floor(i / 250)}.${i % 250}`);
    }
    check("50th submission reports completed:true", fiftieth?.json.completed === true, JSON.stringify(fiftieth?.json));
    check("50th submission carries a blessing", typeof fiftieth?.json.blessingText === "string" && fiftieth.json.blessingText.length > 0);
    const t1 = await get(base, "/api/torii/1");
    check("torii 1 is completed with completedAt + blessing", t1.json.status === "completed" && !!t1.json.completedAt && !!t1.json.blessingText, JSON.stringify(t1.json));
    check("torii 1 filled = 50", t1.json.filled === 50);
    const cur = await get(base, "/api/torii/current");
    check("next torii (#2) auto-created and open", cur.json.torii?.idx === 2 && cur.json.torii?.status === "open");
    // my/torii-status reports the completed gate for a plaque on it.
    const firstId = (await get(base, "/api/torii/1/plaques")).json.plaques[0].id;
    const ts = await post(base, "/api/my/torii-status", { plaques: [{ id: firstId }] }, "20.9.9.9");
    check("my/torii-status shows completed gate", ts.json.toriis?.[0]?.status === "completed" && ts.json.toriis?.[0]?.toriiIdx === 1, JSON.stringify(ts.json));
    await close();
  }

  // 4c. Two concurrent submits for the last two slots → completes exactly once.
  {
    const { base, close } = freshServer();
    for (let i = 0; i < 48; i++) {
      await post(base, "/api/plaques", valid, `21.0.${Math.floor(i / 250)}.${i % 250}`);
    }
    const [a, b] = await Promise.all([
      post(base, "/api/plaques", valid, "21.9.0.1"),
      post(base, "/api/plaques", valid, "21.9.0.2"),
    ]);
    check("last two slots are distinct", a.json.slot !== b.json.slot, `${a.json.slot} vs ${b.json.slot}`);
    const completions = [a, b].filter((r) => r.json.completed === true).length;
    check("completion fires exactly once", completions === 1, `fired ${completions}`);
    const toriiCount = await get(base, "/api/torii/2");
    check("exactly one next torii created", toriiCount.status === 200);
    const t3 = await get(base, "/api/torii/3");
    check("no extra torii beyond #2", t3.status === 404);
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

  // 6. Delete with wrong vs right code; SOFT delete keeps the slot occupied.
  {
    const { base, close } = freshServer();
    const made = await post(base, "/api/plaques", valid, "13.0.0.1");
    const id = made.json.plaque.id;
    const wrong = await del(base, `/api/plaques/${id}`, { deleteCode: "000000" });
    check("wrong delete code rejected (403)", wrong.status === 403, JSON.stringify(wrong.json));
    const right = await del(base, `/api/plaques/${id}`, { deleteCode: made.json.deleteCode });
    check("correct delete code soft-deletes (200)", right.status === 200);
    const cur = await get(base, "/api/torii/current");
    check("slot stays occupied after soft delete", cur.json.occupiedSlots.includes(made.json.slot));
    const list = await get(base, "/api/torii/1/plaques");
    check("removed plaque excluded from listing", !list.json.plaques.some((p: { id: string }) => p.id === id));
    // The freed slot must NOT be reused by a new auto-allocated plaque.
    const next = await post(base, "/api/plaques", valid, "13.0.0.2");
    check("removed slot is never reused", next.json.slot !== made.json.slot, `reused ${next.json.slot}`);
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

  // 7b. Coat: stored + returned; missing/illegal rejected; PATCH edits it.
  {
    const { base, close } = freshServer();
    const made = await post(base, "/api/plaques", { ...valid, coat: "calico" }, "16.0.0.1");
    check("coat stored & returned on create", made.json.plaque.coat === "calico", JSON.stringify(made.json.plaque));
    const list = await get(base, "/api/torii/1/plaques");
    check("coat present in listing", list.json.plaques[0]?.coat === "calico");

    const noCoat = await post(base, "/api/plaques", { petName: "无毛", ownerName: "甲", petStatus: "with_me" }, "16.0.0.2");
    check("missing coat rejected (400)", noCoat.status === 400, JSON.stringify(noCoat.json));
    const badCoat = await post(base, "/api/plaques", { ...valid, coat: "rainbow" }, "16.0.0.3");
    check("illegal coat rejected (400)", badCoat.status === 400);
    const unknownCoat = await post(base, "/api/plaques", { ...valid, coat: "unknown" }, "16.0.0.4");
    check("'unknown' not accepted on submit (400)", unknownCoat.status === 400);

    // PATCH coat with the delete code (补选毛色).
    const id = made.json.plaque.id;
    const badPatch = await patch(base, `/api/plaques/${id}`, { deleteCode: "000000", coat: "tabby" });
    check("PATCH with wrong code rejected (403)", badPatch.status === 403);
    const okPatch = await patch(base, `/api/plaques/${id}`, { deleteCode: made.json.deleteCode, coat: "tabby" });
    check("PATCH coat with correct code (200)", okPatch.status === 200 && okPatch.json.coat === "tabby", JSON.stringify(okPatch.json));
    const list2 = await get(base, "/api/torii/1/plaques");
    check("coat updated after PATCH", list2.json.plaques[0]?.coat === "tabby");
    await close();
  }

  // 7c. Bell: once/day idempotent, owner-only counts, 30/day limit.
  {
    const { base, close } = freshServer();
    const made = await post(base, "/api/plaques", valid, "18.0.0.1");
    const id = made.json.plaque.id;

    const r1 = await post(base, `/api/plaques/${id}/bell`, { sessionId: "visA" }, "40.0.0.1");
    check("first ring ok, not already", r1.status === 200 && r1.json.already === false, JSON.stringify(r1.json));
    const r2 = await post(base, `/api/plaques/${id}/bell`, { sessionId: "visA" }, "40.0.0.1");
    check("same visitor same day → already:true", r2.status === 200 && r2.json.already === true);
    const r3 = await post(base, `/api/plaques/${id}/bell`, { sessionId: "visB" }, "40.0.0.2");
    check("different visitor rings again (not already)", r3.json.already === false);

    // Owner-only counts.
    const mine = await post(base, "/api/my/bells", { plaques: [{ id, deleteCode: made.json.deleteCode }] }, "18.0.0.1");
    check("owner sees today's count (2)", mine.json.bells?.[0]?.today === 2, JSON.stringify(mine.json));
    const bad = await post(base, "/api/my/bells", { plaques: [{ id, deleteCode: "000000" }] }, "18.0.0.9");
    check("wrong code → no counts returned", (bad.json.bells ?? []).length === 0);

    // There is no public per-plaque count endpoint (only owner-gated above).
    await close();
  }

  // 7d. 30 rings/day/visitor, then 429.
  {
    const { base, close } = freshServer();
    const ids: string[] = [];
    for (let i = 0; i < 31; i++) {
      const m = await post(base, "/api/plaques", valid, `41.0.${Math.floor(i / 250)}.${i % 250}`);
      ids.push(m.json.plaque.id);
    }
    let lastStatus = 0;
    for (let i = 0; i < 31; i++) {
      const r = await post(base, `/api/plaques/${ids[i]}/bell`, { sessionId: "heavy" }, "42.0.0.1");
      lastStatus = r.status;
    }
    check("31st ring from one visitor is blocked (429)", lastStatus === 429, `last=${lastStatus}`);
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

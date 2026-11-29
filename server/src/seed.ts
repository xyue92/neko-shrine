/**
 * Seed the dev database with a handful of sample plaques so the frontend has
 * something to render. Usage: `npm run seed` (writes to NEKO_DB / neko.db).
 */
import { openDb } from "./db";
import { allocatePlaque, type Coat } from "./allocate";
import { hashDeleteCode, hashIp, genDeleteCode } from "./crypto";

const DB_PATH = process.env.NEKO_DB ?? "neko.db";
const db = openDb(DB_PATH);

const samples: [string, string, "with_me" | "passed", Coat][] = [
  ["小鱼", "阿年", "with_me", "orange"],
  ["大白", "小林", "passed", "white"],
  ["咪咪", "yue", "with_me", "calico"],
  ["モカ", "阿布", "with_me", "point"],
  ["布丁", "喵妈", "passed", "cow"],
  ["阿橘", "老王", "with_me", "tabby"],
  ["糯米", "七七", "with_me", "gray"],
  ["Momo", "木子", "passed", "black"],
  ["奶盖", "", "with_me", "orange"], // 昵称留空
  ["煤球", "阿远", "passed", "black"],
  ["元宝", "糖糖", "with_me", "calico"],
  ["雪球", "小西", "with_me", "white"],
  ["虎子", "大熊", "with_me", "tabby"],
  ["灰灰", "阿橙", "passed", "gray"],
];

for (const [petName, ownerName, petStatus, coat] of samples) {
  const r = allocatePlaque(db, {
    petName,
    ownerName,
    petStatus,
    coat,
    deleteHash: hashDeleteCode(genDeleteCode()),
    ipHash: hashIp("seed"),
  });
  console.log(`seeded ${petName} → torii ${r.toriiIdx} slot ${r.slot}`);
}
console.log("done.");

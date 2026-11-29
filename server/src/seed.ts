/**
 * Seed the dev database with a handful of sample plaques so the frontend has
 * something to render. Usage: `npm run seed` (writes to NEKO_DB / neko.db).
 */
import { openDb } from "./db";
import { allocatePlaque } from "./allocate";
import { hashDeleteCode, hashIp, genDeleteCode } from "./crypto";

const DB_PATH = process.env.NEKO_DB ?? "neko.db";
const db = openDb(DB_PATH);

const samples: [string, string, "with_me" | "passed"][] = [
  ["小鱼", "阿年", "with_me"],
  ["大白", "小林", "passed"],
  ["咪咪", "yue", "with_me"],
  ["モカ", "阿布", "with_me"],
  ["布丁", "喵妈", "passed"],
  ["阿橘", "老王", "with_me"],
  ["糯米", "七七", "with_me"],
  ["Momo", "木子", "passed"],
];

for (const [petName, ownerName, petStatus] of samples) {
  const r = allocatePlaque(db, {
    petName,
    ownerName,
    petStatus,
    deleteHash: hashDeleteCode(genDeleteCode()),
    ipHash: hashIp("seed"),
  });
  console.log(`seeded ${petName} → torii ${r.toriiIdx} slot ${r.slot}`);
}
console.log("done.");

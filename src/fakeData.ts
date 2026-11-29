import type { PlaqueData } from "./scene/plaque";
import { COAT_KEYS } from "./scene/coat";

// Local test plaques for M3 (no backend yet). Fills ~30 of 50 slots so you can
// see both the pink "with_me" and white "passed" boards, pillars + lintel,
// and leftover empty glowing slots.
const NAMES = [
  "小鱼", "大白", "咪咪", "奈奈", "モカ", "布丁", "阿橘", "云朵",
  "糯米", "三花", "豆豆", "team", "可乐", "多多", "雪球", "八公",
  "小七", "橘右京", "泡芙", "汤圆", "花卷", "noir", "momo", "狸花",
  "灰灰", "元宝", "虎妞", "妹妹", "肥肥", "乖乖",
];
const OWNERS = [
  "阿年", "小林", "yue", "阿布", "喵妈", "老王", "七七", "木子",
  "阿橙", "糖糖", "小西", "大熊",
];

// Deterministic-ish spread of filled slots (leaves gaps for empty markers).
const FILLED_SLOTS = [
  0, 1, 2, 3, 4, 5, 7, 8, 10, 12, 13, 15, 18, 19,
  20, 21, 22, 24, 25, 27, 28, 30, 33, 36, 39,
  40, 41, 43, 45, 48,
];

export function makeFakePlaques(): PlaqueData[] {
  return FILLED_SLOTS.map((slot, i) => ({
    slot,
    petName: NAMES[i % NAMES.length],
    ownerName: OWNERS[i % OWNERS.length],
    status: i % 3 === 0 ? "passed" : "with_me",
    coat: COAT_KEYS[i % COAT_KEYS.length],
    id: `fake-${slot}`, // stable seed for the coat pattern
  }));
}

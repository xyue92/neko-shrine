import type { PetStatus } from "./scene/plaque";

// 祝福语 — 写给猫咪的温柔话（需求「八、文案」）。
const BLESSINGS = [
  "愿它今天也有一块刚刚好的阳光。",
  "愿它走过的每一个窗台，都是暖的。",
  "愿它在你看不见的地方，也被温柔对待。",
  "愿它的胡须沾着花瓣，睡一个很长的午觉。",
  "谢谢它来过，也谢谢你一直记得。",
];

// 「已离开」再多加一句。
const PASSED_SUFFIX = "它的名字，会一直挂在这里。";

export function randomBlessing(status: PetStatus): string {
  const line = BLESSINGS[Math.floor(Math.random() * BLESSINGS.length)];
  return status === "passed" ? `${line}\n${PASSED_SUFFIX}` : line;
}

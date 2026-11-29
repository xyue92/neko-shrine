import type { PetStatus } from "./scene/plaque";
import { getLang, type Lang } from "./i18n";

// 祝福语 — gentle words for the cat (需求「八、文案」), per language.
const BLESSINGS: Record<Lang, string[]> = {
  zh: [
    "愿它今天也有一块刚刚好的阳光。",
    "愿它走过的每一个窗台，都是暖的。",
    "愿它在你看不见的地方，也被温柔对待。",
    "愿它的胡须沾着花瓣，睡一个很长的午觉。",
    "谢谢它来过，也谢谢你一直记得。",
  ],
  en: [
    "May it find a patch of just-right sunlight today.",
    "May every windowsill it walks be warm.",
    "May it be treated gently, even where you can't see.",
    "May its whiskers catch petals through a long afternoon nap.",
    "Thank it for coming, and thank you for remembering.",
  ],
  ja: [
    "今日もちょうどいい陽だまりがありますように。",
    "歩く窓辺が、どこも暖かくありますように。",
    "あなたの見えない所でも、優しくされますように。",
    "ひげに花びらをつけて、長いお昼寝をしますように。",
    "来てくれてありがとう、覚えていてくれてありがとう。",
  ],
};

// Extra line for the "passed on" status.
const PASSED_SUFFIX: Record<Lang, string> = {
  zh: "它的名字，会一直挂在这里。",
  en: "Its name will always hang here.",
  ja: "その名前は、ずっとここに掛かっています。",
};

export function randomBlessing(status: PetStatus): string {
  const lang = getLang();
  const lines = BLESSINGS[lang];
  const line = lines[Math.floor(Math.random() * lines.length)];
  return status === "passed" ? `${line}\n${PASSED_SUFFIX[lang]}` : line;
}

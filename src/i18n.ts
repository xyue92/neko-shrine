// Lightweight i18n: a string table + t(), plus helpers to translate static
// DOM (via data-i18n attributes) and to react to language changes.

export type Lang = "zh" | "en" | "ja";
export const LANGS: { key: Lang; label: string }[] = [
  { key: "zh", label: "中文" },
  { key: "en", label: "English" },
  { key: "ja", label: "日本語" },
];

type Dict = Record<string, Record<Lang, string>>;

const STRINGS: Dict = {
  // Brand (kept the same across languages).
  "app.name": { zh: "猫の神社", en: "猫の神社", ja: "猫の神社" },

  // HUD hints.
  "hint.walk": {
    zh: "点击地面，带小人走走",
    en: "Tap the ground to walk",
    ja: "地面をタップして歩こう",
  },
  "hint.wash": {
    zh: "长按水池 3 秒，净手",
    en: "Press & hold the basin 3s to purify",
    ja: "水盤を3秒長押しでお清め",
  },
  "hint.washDone": {
    zh: "净手完成 · 沿参道往里走，给猫咪挂一块名牌吧",
    en: "Purified — walk the path and hang a plaque for your cat",
    ja: "お清め完了 — 参道を進んで猫の名札を掛けよう",
  },
  "progress.wash": { zh: "净手", en: "Purify", ja: "お清め" },

  // Submit form.
  "submit.title": {
    zh: "把名字挂在这里",
    en: "Hang a name here",
    ja: "名前をここに掛ける",
  },
  "submit.petName": { zh: "猫咪名字", en: "Cat's name", ja: "猫の名前" },
  "submit.petNamePh": { zh: "1–10 个字符", en: "1–10 characters", ja: "1〜10文字" },
  "submit.coatQuestion": { zh: "它是什么毛色？", en: "What's its coat?", ja: "毛色は？" },
  "submit.owner": {
    zh: "主人昵称（可留空）",
    en: "Your nickname (optional)",
    ja: "飼い主のニックネーム（任意）",
  },
  "submit.ownerPh": { zh: "不填也可以", en: "Optional", ja: "空欄でもOK" },
  "submit.statusLegend": { zh: "猫咪状态", en: "Status", ja: "猫の状態" },
  "submit.cancel": { zh: "取消", en: "Cancel", ja: "キャンセル" },
  "submit.submit": { zh: "挂上名牌", en: "Hang the plaque", ja: "名札を掛ける" },
  "submit.needName": {
    zh: "给猫咪起个名字吧。",
    en: "Please give your cat a name.",
    ja: "猫の名前を入力してください。",
  },

  // Cat status.
  "status.with_me": {
    zh: "在身边，祝它平安",
    en: "By my side — wishing it well",
    ja: "そばにいる — 健やかに",
  },
  "status.passed": {
    zh: "已经离开，想念它",
    en: "Passed on — missing it",
    ja: "もういない — 会いたい",
  },

  // Success view.
  "success.title": { zh: "挂好了 🌸", en: "Done 🌸", ja: "掛けました 🌸" },
  "success.deleteLabel": {
    zh: "删除码 · 请自行保存，用它可以删除这块名牌",
    en: "Delete code · save it to remove this plaque later",
    ja: "削除コード · 保存してください（後で削除に使えます）",
  },
  "success.saveCard": { zh: "保存卡片", en: "Save card", ja: "カードを保存" },
  "success.done": { zh: "完成", en: "Done", ja: "完了" },

  // Coat labels.
  "coat.unknown": { zh: "未知", en: "Unknown", ja: "不明" },
  "coat.orange": { zh: "橘猫", en: "Orange", ja: "茶トラ" },
  "coat.black": { zh: "黑猫", en: "Black", ja: "黒猫" },
  "coat.white": { zh: "白猫", en: "White", ja: "白猫" },
  "coat.cow": { zh: "奶牛猫", en: "Tuxedo / cow", ja: "白黒（牛柄）" },
  "coat.calico": { zh: "三花", en: "Calico", ja: "三毛" },
  "coat.tabby": { zh: "狸花", en: "Tabby", ja: "キジトラ" },
  "coat.gray": { zh: "蓝猫/灰猫", en: "Gray", ja: "グレー" },
  "coat.point": { zh: "重点色", en: "Point", ja: "ポイント" },

  // Coat edit modal.
  "coatEdit.title": { zh: "给它补选毛色", en: "Choose its coat", ja: "毛色を選ぶ" },
  "coatEdit.save": { zh: "保存毛色", en: "Save coat", ja: "毛色を保存" },
  "coatEdit.saveFail": { zh: "保存失败", en: "Save failed", ja: "保存に失敗" },

  // Plaque detail card.
  "card.where": {
    zh: "第 {torii} 座 · 第 {pos} 个位置",
    en: "Gate {torii} · spot {pos}",
    ja: "{torii}番目の鳥居 · {pos}番目",
  },
  "card.close": { zh: "关闭", en: "Close", ja: "閉じる" },
  "card.coatEdit": { zh: "补选毛色", en: "Choose coat", ja: "毛色を選ぶ" },
  "card.bell": { zh: "摇铃 · 送上祝福", en: "Ring the bell · bless", ja: "鈴を鳴らす · 祈る" },
  "card.blessed": { zh: "祝福送到了 🔔", en: "Blessing sent 🔔", ja: "祈りを届けました 🔔" },
  "card.already": {
    zh: "今天的心意它已经收到啦 🌸",
    en: "It already has your warmth today 🌸",
    ja: "今日のやさしさは届いています 🌸",
  },
  "card.bellFail": { zh: "送祝福失败", en: "Couldn't send blessing", ja: "送れませんでした" },

  // Owner card.
  "owner.today": {
    zh: "{name} 今天收到了 {n} 次铃声。",
    en: "{name} received {n} bell(s) today.",
    ja: "{name} は今日 {n} 回の鈴を受け取りました。",
  },
  "owner.yesterday": {
    zh: "{name} 昨天收到了 {n} 次铃声。",
    en: "{name} received {n} bell(s) yesterday.",
    ja: "{name} は昨日 {n} 回の鈴を受け取りました。",
  },
  "owner.quiet": {
    zh: "它的名牌一直在这里。",
    en: "Its plaque is always here.",
    ja: "名札はずっとここにあります。",
  },
  // Placard (扁額).
  "placard.gateN": { zh: "第 {n} 座", en: "Gate {n}", ja: "{n}番目の鳥居" },
  "placard.progress": { zh: "{filled} / {cap}", en: "{filled} / {cap}", ja: "{filled} / {cap}" },
  "placard.almost": {
    zh: "还差 {n} 位，就落成了",
    en: "{n} more to complete",
    ja: "あと {n} 人で落成",
  },
  "placard.completedOn": {
    zh: "落成于 {date}",
    en: "Completed {date}",
    ja: "{date} 落成",
  },

  // Completion ceremony / card.
  "ceremony.toast": {
    zh: "第 {n} 座鸟居落成了 🎉",
    en: "Gate {n} is complete 🎉",
    ja: "{n}番目の鳥居が落成しました 🎉",
  },
  "ceremony.saveCard": {
    zh: "保存这座鸟居的卡片",
    en: "Save this gate's card",
    ja: "この鳥居のカードを保存",
  },
  "ceremony.returning": {
    zh: "你所在的第 {n} 座鸟居落成了。",
    en: "Your gate (no. {n}) is now complete.",
    ja: "あなたの {n}番目の鳥居が落成しました。",
  },
  "ceremony.withOthers": {
    zh: "与另外 49 位一起",
    en: "together with 49 others",
    ja: "ほか49人とともに",
  },
  "ceremony.gateN": {
    zh: "第 {n} 座鸟居",
    en: "Gate {n}",
    ja: "{n}番目の鳥居",
  },

  // Shrine cat.
  "hint.catAt": {
    zh: "今天它好像在{place}。",
    en: "Today it seems to be {place}.",
    ja: "今日は{place}にいるみたい。",
  },
  "place.chozuya": { zh: "手水舍附近", en: "near the purification basin", ja: "手水舎のそば" },
  "place.sakura": { zh: "樱花树下", en: "under a cherry tree", ja: "桜の木の下" },
  "place.lantern": { zh: "石灯笼旁", en: "by a stone lantern", ja: "石灯籠のそば" },
  "place.path": { zh: "参道的某处", en: "somewhere along the path", ja: "参道のどこか" },
  "place.toriiFoot": { zh: "鸟居脚下", en: "at the foot of the gate", ja: "鳥居の足元" },
  "place.entrance": { zh: "入口附近", en: "near the entrance", ja: "入口の近く" },
  "cat.hintBtn": { zh: "找找猫", en: "Find the cat", ja: "猫を探す" },
  "cat.hintCooldown": {
    zh: "它刚刚还在这附近，等一会儿再找找。",
    en: "It was just nearby — try again in a bit.",
    ja: "さっきまで近くにいたよ。少し待ってね。",
  },
  "cat.pawsAria": { zh: "肉球印册", en: "Paw-print book", ja: "肉球スタンプ帳" },
  "cat.pawsCount": {
    zh: "你已经集到 {n} 枚肉球印 🐾",
    en: "You've collected {n} paw prints 🐾",
    ja: "肉球スタンプを {n} 個集めました 🐾",
  },
  "cat.foundClose": { zh: "揉揉它", en: "Give it a pat", ja: "なでる" },
  "cat.newPaw": { zh: "+1 枚肉球印 🐾", en: "+1 paw print 🐾", ja: "+1 肉球スタンプ 🐾" },

  "welcome.greeting": {
    zh: "欢迎来到猫の神社 · 走到参道深处，给你的猫咪挂一块名牌吧。",
    en: "Welcome to 猫の神社 · walk down the path and hang a plaque for your cat.",
    ja: "猫の神社へようこそ · 参道を進んで、猫の名札を掛けましょう。",
  },

  // Share card.
  "card.gateSpot": {
    zh: "第 {torii} 座鸟居 · 第 {pos} 个位置",
    en: "Gate {torii} · spot {pos}",
    ja: "{torii}番目の鳥居 · {pos}番目",
  },
  "card.footer": {
    zh: "这里没有账号，只留下名字。",
    en: "No accounts here — only names.",
    ja: "アカウントはなく、名前だけ。",
  },

  // Misc.
  "err.network": {
    zh: "连接服务器失败，请确认后端已启动（server/ npm run dev）",
    en: "Couldn't reach the server — is the backend running?",
    ja: "サーバーに接続できません — バックエンドは起動していますか？",
  },
  "mute.aria": { zh: "开启或关闭铃声", en: "Toggle sound", ja: "音のオン/オフ" },
  "lang.aria": { zh: "选择语言", en: "Choose language", ja: "言語を選択" },
};

const KEY = "neko.lang";

function detectDefault(): Lang {
  const n = (navigator.language || "zh").toLowerCase();
  if (n.startsWith("ja")) return "ja";
  if (n.startsWith("en")) return "en";
  return "zh";
}

let current: Lang = (() => {
  try {
    const saved = localStorage.getItem(KEY) as Lang | null;
    if (saved === "zh" || saved === "en" || saved === "ja") return saved;
  } catch {
    /* ignore */
  }
  return detectDefault();
})();

export function getLang(): Lang {
  return current;
}

export function t(key: string, params?: Record<string, string | number>): string {
  const entry = STRINGS[key];
  let s = entry ? entry[current] : key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      s = s.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
    }
  }
  return s;
}

/** Translate static DOM: [data-i18n] text, [data-i18n-ph] placeholder, [data-i18n-aria] aria-label. */
export function applyStaticI18n(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n!);
  });
  root.querySelectorAll<HTMLInputElement>("[data-i18n-ph]").forEach((el) => {
    el.placeholder = t(el.dataset.i18nPh!);
  });
  root.querySelectorAll<HTMLElement>("[data-i18n-aria]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.i18nAria!));
  });
}

export function setLang(l: Lang): void {
  current = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* ignore */
  }
  document.documentElement.lang = l === "zh" ? "zh-CN" : l;
  applyStaticI18n();
  window.dispatchEvent(new CustomEvent("neko:lang", { detail: l }));
}

/** Run `fn` now and whenever the language changes. */
export function onLangChange(fn: () => void): void {
  window.addEventListener("neko:lang", fn);
}

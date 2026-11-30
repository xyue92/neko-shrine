# 猫の神社 · neko-shrine 🐱🌸

A tiny 3D sakura shrine on the web, for people who love cats.

**[English](#english) · [中文](#中文) · [日本語](#日本語)**

---

## English

> **neko-shrine is a gentle little web shrine made for people who love cats.**
> I hope it can be a quiet corner where you leave your cat's name, send a soft
> blessing, and feel — just for a moment — that they are remembered and treated
> kindly, whether they're curled up beside you or somewhere you can no longer see.

No account. No photos. No chatting. You only ever leave a *name*.

### Run it locally

You need [Node.js](https://nodejs.org) 18 or newer. Open two terminals:

```bash
# 1) backend (Cloudflare Worker + D1, run locally with Wrangler)
cd worker
npm install
npm run db:init:local      # create the local database tables (first time only)
npm run dev                # runs on http://localhost:8787

# 2) frontend (in another terminal)
npm install
npm run dev        # runs on http://localhost:5173
```

Then open **http://localhost:5173** in your browser.
Phone: the frontend also prints a `http://192.168.x.x:5173` address — open that
on a phone connected to the same Wi-Fi.

### How to play

1. **Walk around.** Tap or click the ground to send the little figure there.
   Drag to look around, scroll / pinch to zoom.
2. **Purify your hands (净手).** Walk to the stone water basin and **press and
   hold it for 3 seconds**. The lanterns light up and guide you down the path.
3. **Hang a plaque for your cat.** Walk up to the torii gate. Tap a softly
   **glowing empty slot**, then fill in the little form — your cat's name, its
   coat, an optional nickname, and whether it's *by your side* or *passed on*.
   The plaque swings into place, petals gather, and a blessing appears.
   - You get a **6-digit delete code** — save it. It's the only way to remove
     your plaque later.
   - Tap **Save card** to download a little keepsake image.
4. **Read other plaques.** Tap any hung plaque to zoom in. On someone else's
   plaque, a **bell** appears — tap it to send a quiet, anonymous blessing
   (once per cat per day). Coming back later, you'll see how many bells your own
   cat received.
5. **Find the shrine cat.** A cat naps somewhere in the grounds each day. Walk
   close and it wakes up and comes to rub against you; tap it to say hello and
   collect a **paw print**. Stuck? Use the **Find the cat** hint.
6. **A finished gate.** When a torii's 50 spots are all filled, it's complete —
   the plaques glow warm and a blessing appears on its tablet.

Top-left: **language**. Bottom-right: **sound** (off by default). The app
follows your system's *reduce motion* setting.

---

## 中文

> **这是一个献给爱猫人士的治愈系小网页神社。**
> 我希望它能成为一个安静的角落——在这里留下猫咪的名字，送上一份轻轻的祝福，
> 让它被温柔地记得、被温柔地对待，无论它正蜷在你身边，还是在你再也看不见的地方。

没有账号，不放照片，不能聊天。你留下的，只有一个**名字**。

### 本地运行

需要 [Node.js](https://nodejs.org) 18 或更新版本。开两个终端：

```bash
# 1) 后端（Cloudflare Worker + D1，用 Wrangler 本地跑）
cd worker
npm install
npm run db:init:local      # 建本地数据库表（仅首次）
npm run dev                # 运行在 http://localhost:8787

# 2) 前端（另一个终端）
npm install
npm run dev        # 运行在 http://localhost:5173
```

然后在浏览器打开 **http://localhost:5173**。
手机：前端还会打印一个 `http://192.168.x.x:5173` 地址，手机连同一个 Wi-Fi
打开那个地址即可。

### 怎么玩

1. **走一走。** 点击地面，小人就会走过去；拖动旋转视角，滚轮 / 双指缩放。
2. **净手。** 走到石水池前，**长按 3 秒**。路灯会依次亮起，引你走向参道。
3. **给猫咪挂一块名牌。** 走到鸟居下，点一个**微微发亮的空位**，填写小表单——
   猫咪名字、毛色、主人昵称（可留空）、以及它是「在身边」还是「已经离开」。
   名牌会轻轻挂上，花瓣聚拢，出现一句祝福。
   - 你会拿到一个 **6 位删除码**，请自行保存——以后只有用它才能删除这块名牌。
   - 点「**保存卡片**」可以下载一张留念图。
4. **看看别人的名牌。** 点任意一块名牌可以放大看。别人的名牌上会出现一个**铃铛**，
   点它可以**匿名送上一份祝福**（每只猫每天一次）。下次回来，你能看到自己的猫
   当天收到了几次铃声。
5. **找找神社猫。** 每天都有一只猫在神社里某处打盹。走近它会醒来、跑过来蹭你；
   点它打个招呼，收集一枚**肉球印**。找不到？用「**找找猫**」提示。
6. **落成的鸟居。** 当一座鸟居的 50 个位置全部挂满，它就「落成」了——名牌亮起
   暖光，扁额上浮现一句祝词。

左上角切换**语言**，右下角开关**声音**（默认关闭）。应用会跟随系统的
「**减少动效**」设置。

---

## 日本語

> **猫を愛する人のための、やさしい小さなウェブの神社です。**
> 猫の名前をそっと残し、やわらかな祈りを届け、その子が優しく覚えられ、
> 優しく扱われている——そばで丸くなっていても、もう見えない場所にいても。
> そんな静かな居場所になればと願っています。

アカウントなし、写真なし、チャットなし。残すのは「**名前**」だけ。

### ローカルで動かす

[Node.js](https://nodejs.org) 18 以上が必要です。ターミナルを2つ開きます：

```bash
# 1) バックエンド（Cloudflare Worker + D1、Wrangler でローカル起動）
cd worker
npm install
npm run db:init:local      # ローカルDBのテーブル作成（初回のみ）
npm run dev                # http://localhost:8787 で起動

# 2) フロントエンド（別のターミナル）
npm install
npm run dev        # http://localhost:5173 で起動
```

ブラウザで **http://localhost:5173** を開きます。
スマホ：フロントエンドは `http://192.168.x.x:5173` のアドレスも表示します。
同じ Wi-Fi につないだスマホでそのアドレスを開いてください。

### 遊び方

1. **歩く。** 地面をタップ／クリックすると、小さな人形がそこへ歩きます。
   ドラッグで視点回転、スクロール／ピンチでズーム。
2. **お清め（净手）。** 石の水盤まで歩き、**3秒長押し**します。灯籠が順に灯り、
   参道へと導いてくれます。
3. **猫の名札を掛ける。** 鳥居まで進み、**ほんのり光る空きマス**をタップして、
   小さなフォームを記入します——猫の名前、毛色、飼い主のニックネーム（任意）、
   そして「そばにいる」か「もういない」か。名札がゆれて掛かり、花びらが舞い、
   祈りの言葉が現れます。
   - **6桁の削除コード**が表示されます。保存してください——あとで名札を消せるのは
     このコードだけです。
   - 「**カードを保存**」で記念の画像をダウンロードできます。
4. **ほかの名札を見る。** 掛かっている名札をタップするとズームできます。
   他の人の名札には**鈴**が出ます。タップすると、静かに匿名の祈りを届けられます
   （猫ごとに1日1回）。また来たとき、自分の猫が今日いくつ鈴を受け取ったか分かります。
5. **神社の猫を探す。** 毎日、境内のどこかで猫が昼寝しています。近づくと起きて
   すり寄ってきます。タップして挨拶すると**肉球スタンプ**が集まります。
   見つからない時は「**猫を探す**」ヒントを。
6. **落成した鳥居。** 鳥居の50のマスがすべて埋まると「落成」です——名札が暖かく
   灯り、扁額に祝いの言葉が浮かびます。

左上で**言語**、右下で**音**（初期設定はオフ）を切り替えられます。
システムの「**視差効果を減らす／アニメーション軽減**」設定にも対応しています。

---

🤖 Built with [Claude Code](https://claude.com/claude-code)

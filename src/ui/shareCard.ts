import type { PetStatus } from "../scene/plaque";
import { drawCat, type CoatKey } from "../scene/coat";
import { t } from "../i18n";

interface CardInput {
  petName: string;
  ownerName: string;
  status: PetStatus;
  coat: CoatKey;
  blessing: string;
  toriiIdx: number;
  slot: number; // 0-based slot index
  id?: string; // coat-pattern seed
}

/**
 * Draw a shareable card (ema plaque + torii silhouette + blessing) to a canvas
 * and return it as a PNG data URL. No personal data beyond the names typed.
 */
export function makeShareCard(input: CardInput): string {
  const W = 720;
  const H = 1080;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;

  // Sky gradient background.
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#d8eefb");
  sky.addColorStop(0.65, "#eaf4fb");
  sky.addColorStop(1, "#f6e9ec");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  drawToriiSilhouette(ctx, W, H);
  drawPetals(ctx, W, H);

  // Title.
  ctx.fillStyle = "#3a2e2a";
  ctx.textAlign = "center";
  ctx.font = `700 54px "PingFang SC","Hiragino Sans",sans-serif`;
  ctx.fillText(t("app.name"), W / 2, 110);
  ctx.font = `400 24px "PingFang SC","Hiragino Sans",sans-serif`;
  ctx.fillStyle = "#6b5a52";
  ctx.fillText(
    t("card.gateSpot", { torii: input.toriiIdx, pos: input.slot + 1 }),
    W / 2,
    150
  );

  // The ema plaque in the middle.
  drawPlaque(ctx, W / 2, 330, input);

  // Blessing text (may contain a newline).
  ctx.fillStyle = "#4a3b34";
  ctx.font = `500 30px "PingFang SC","Hiragino Sans",sans-serif`;
  const lines = input.blessing.split("\n");
  let y = 760;
  for (const line of lines) {
    ctx.fillText(line, W / 2, y);
    y += 46;
  }

  // Footer.
  ctx.fillStyle = "#9a8a82";
  ctx.font = `400 22px "PingFang SC","Hiragino Sans",sans-serif`;
  ctx.fillText(t("card.footer"), W / 2, H - 70);

  return c.toDataURL("image/png");
}

/**
 * A completion card for a finished torii: gate silhouette + "第 N 座鸟居" +
 * blessing + date + "与另外 49 位一起". No other people's names appear.
 */
export function makeToriiCard(input: {
  toriiIdx: number;
  blessing: string;
  date: string;
}): string {
  const W = 720;
  const H = 1080;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;

  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#d8eefb");
  sky.addColorStop(0.6, "#f3ece3");
  sky.addColorStop(1, "#f6e9ec");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Large, glowing torii silhouette.
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = "#d8452e";
  const cx = W / 2;
  const top = 250;
  const bottom = 760;
  const pw = 34;
  const span = 250;
  ctx.fillRect(cx - span - pw / 2, top, pw, bottom - top);
  ctx.fillRect(cx + span - pw / 2, top, pw, bottom - top);
  ctx.fillRect(cx - span - 24, top + 170, span * 2 + 48, 28);
  ctx.fillRect(cx - span - 90, top - 8, span * 2 + 180, 36);
  ctx.fillRect(cx - span - 54, top + 44, span * 2 + 108, 26);
  ctx.restore();
  drawPetals(ctx, W, H);

  ctx.fillStyle = "#3a2e2a";
  ctx.textAlign = "center";
  ctx.font = `700 54px "PingFang SC","Hiragino Sans",sans-serif`;
  ctx.fillText(t("app.name"), W / 2, 110);
  ctx.font = `700 40px "PingFang SC","Hiragino Sans",sans-serif`;
  ctx.fillText(t("ceremony.gateN", { n: input.toriiIdx }), W / 2, 180);

  // Blessing (wrapped).
  ctx.fillStyle = "#4a3b34";
  ctx.font = `500 34px "PingFang SC","Hiragino Sans",sans-serif`;
  wrapCardText(ctx, input.blessing, W / 2, 850, W - 140, 50);

  ctx.fillStyle = "#7a5a3a";
  ctx.font = `400 26px "PingFang SC","Hiragino Sans",sans-serif`;
  ctx.fillText(t("ceremony.withOthers"), W / 2, H - 120);
  ctx.fillStyle = "#9a8a82";
  ctx.font = `400 22px "PingFang SC","Hiragino Sans",sans-serif`;
  ctx.fillText(input.date.slice(0, 10), W / 2, H - 76);

  return c.toDataURL("image/png");
}

function wrapCardText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  top: number,
  maxWidth: number,
  lineHeight: number
): void {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
    lines.push(line);
  }
  let y = top;
  for (const l of lines) {
    ctx.fillText(l, cx, y);
    y += lineHeight;
  }
}

/** Trigger a browser download of the card. */
export function downloadCard(dataUrl: string, filename: string): void {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function drawToriiSilhouette(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = "#d8452e";
  const cx = W / 2;
  const top = 200;
  const bottom = H - 40;
  const pw = 26; // pillar width
  const span = 230; // half distance between pillars
  // pillars
  ctx.fillRect(cx - span - pw / 2, top, pw, bottom - top);
  ctx.fillRect(cx + span - pw / 2, top, pw, bottom - top);
  // tie beam
  ctx.fillRect(cx - span - 20, top + 150, span * 2 + 40, 24);
  // top beams
  ctx.fillRect(cx - span - 70, top - 6, span * 2 + 140, 30);
  ctx.fillRect(cx - span - 40, top + 36, span * 2 + 80, 22);
  ctx.restore();
}

function drawPetals(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save();
  ctx.fillStyle = "#f7c8d0";
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    ctx.globalAlpha = 0.25 + Math.random() * 0.3;
    ctx.beginPath();
    ctx.ellipse(x, y, 5, 8, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlaque(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  input: CardInput
) {
  const w = 230;
  const h = 300;
  const left = cx - w / 2;
  const shoulder = topY + 44;
  ctx.save();
  // Board.
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.lineTo(left + w, shoulder);
  ctx.lineTo(left + w, topY + h);
  ctx.lineTo(left, topY + h);
  ctx.lineTo(left, shoulder);
  ctx.closePath();
  ctx.fillStyle = input.status === "passed" ? "#f3efe7" : "#f7c8d0";
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = input.status === "passed" ? "#d9cfc0" : "#dfa3b0";
  ctx.stroke();

  // Coat silhouette at the top of the board.
  const catH = 128;
  drawCat(
    ctx,
    { x: cx - 70, y: shoulder + 10, w: 140, h: catH },
    input.coat,
    input.status === "passed",
    input.id ?? `${input.petName}:${input.slot}`
  );

  // Horizontal cat name + ·owner (below the cat).
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const name = [...input.petName].slice(0, 10).join("");
  const ownerRaw = [...(input.ownerName ?? "")].slice(0, 10).join("").trim();
  const owner = ownerRaw ? `·${ownerRaw}` : "";
  const maxW = w - 36;

  let big = 54;
  ctx.font = `700 ${big}px "PingFang SC","Hiragino Sans",sans-serif`;
  while (big > 20 && ctx.measureText(name).width > maxW) {
    big -= 2;
    ctx.font = `700 ${big}px "PingFang SC","Hiragino Sans",sans-serif`;
  }
  let y = shoulder + 24 + catH + big / 2 + 6;
  ctx.fillStyle = "#3a2e2a";
  ctx.fillText(name, cx, y);

  if (owner) {
    let small = Math.min(28, big * 0.52);
    ctx.font = `500 ${small}px "PingFang SC","Hiragino Sans",sans-serif`;
    while (small > 12 && ctx.measureText(owner).width > maxW) {
      small -= 1;
      ctx.font = `500 ${small}px "PingFang SC","Hiragino Sans",sans-serif`;
    }
    y += big / 2 + small / 2 + 8;
    ctx.fillStyle = "#6b5a52";
    ctx.fillText(owner, cx, y);
  }
  ctx.restore();
}

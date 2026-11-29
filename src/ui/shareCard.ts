import type { PetStatus } from "../scene/plaque";

interface CardInput {
  petName: string;
  ownerName: string;
  status: PetStatus;
  blessing: string;
  toriiIdx: number;
  slot: number; // 0-based slot index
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
  ctx.fillText("猫の神社", W / 2, 110);
  ctx.font = `400 24px "PingFang SC","Hiragino Sans",sans-serif`;
  ctx.fillStyle = "#6b5a52";
  ctx.fillText(
    `第 ${input.toriiIdx} 座鸟居 · 第 ${input.slot + 1} 个位置`,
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
  ctx.fillText("这里没有账号，只留下名字。", W / 2, H - 70);

  return c.toDataURL("image/png");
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

  // Vertical cat name + ·owner.
  ctx.fillStyle = "#3a2e2a";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const name = [...input.petName].slice(0, 10);
  let y = shoulder + 20;
  const big = 48;
  ctx.font = `700 ${big}px "PingFang SC","Hiragino Sans",sans-serif`;
  for (const ch of name) {
    ctx.fillText(ch, cx, y);
    y += big * 1.02;
  }
  y += 10;
  ctx.fillStyle = "#6b5a52";
  const small = 24;
  ctx.font = `500 ${small}px "PingFang SC","Hiragino Sans",sans-serif`;
  for (const ch of ["·", ...[...input.ownerName].slice(0, 10)]) {
    ctx.fillText(ch, cx, y);
    y += small * 1.05;
  }
  ctx.restore();
}

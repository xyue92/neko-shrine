// Original sitting-cat silhouette + procedural coat patterns, drawn with
// canvas 2D. Patterns are seeded by the plaque id so a given plaque always
// looks the same. No external art / brand / character is used.

export type CoatKey =
  | "unknown"
  | "orange"
  | "black"
  | "white"
  | "cow"
  | "calico"
  | "tabby"
  | "gray"
  | "point";

export const COAT_KEYS: CoatKey[] = [
  "orange",
  "black",
  "white",
  "cow",
  "calico",
  "tabby",
  "gray",
  "point",
];

export const COAT_LABELS: Record<CoatKey, string> = {
  unknown: "未知",
  orange: "橘猫",
  black: "黑猫",
  white: "白猫",
  cow: "奶牛猫",
  calico: "三花",
  tabby: "狸花",
  gray: "蓝猫/灰猫",
  point: "重点色",
};

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

// --- Seeded RNG (mulberry32) ---------------------------------------------
function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Color helpers --------------------------------------------------------
function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToCss([r, g, b]: [number, number, number]): string {
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
/** Reduce saturation toward the color's own luma (for "passed" plaques). */
function desat(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const mix = (c: number) => c + (luma - c) * amount;
  return rgbToCss([mix(r), mix(g), mix(b)]);
}

// --- Cat silhouette (front-facing sitting cat, symmetric for legibility) --
function catPath(): Path2D {
  const p = new Path2D();
  // Chonky sitting body (kept small so the big head reads as cute).
  p.moveTo(35, 54);
  p.bezierCurveTo(25, 64, 24, 86, 33, 94);
  p.quadraticCurveTo(50, 100, 67, 94);
  p.bezierCurveTo(76, 86, 75, 64, 65, 54);
  p.closePath();
  // Tail curling in on the right.
  p.moveTo(66, 90);
  p.bezierCurveTo(90, 92, 97, 62, 83, 55);
  p.bezierCurveTo(94, 64, 89, 85, 66, 83);
  p.closePath();
  // Little front paws.
  p.moveTo(48.5, 93);
  p.arc(42, 93, 6.5, 0, Math.PI * 2);
  p.moveTo(64.5, 93);
  p.arc(58, 93, 6.5, 0, Math.PI * 2);
  // Big round head (the cuteness).
  p.moveTo(73, 34);
  p.arc(50, 34, 23, 0, Math.PI * 2);
  // Rounded ears, perched slightly inward.
  p.moveTo(31, 20);
  p.lineTo(27, 1);
  p.quadraticCurveTo(41, 7, 46, 16);
  p.closePath();
  p.moveTo(69, 20);
  p.lineTo(73, 1);
  p.quadraticCurveTo(59, 7, 54, 16);
  p.closePath();
  return p;
}

/**
 * Draw the coloured cat into `box` of a 2D context. `passed` slightly
 * desaturates; `seed` (plaque id) drives stable pattern placement.
 */
export function drawCat(
  ctx: CanvasRenderingContext2D,
  box: Box,
  coat: CoatKey,
  passed: boolean,
  seed: string
): void {
  const rnd = mulberry32(hashStr(`${seed}:${coat}`));
  const d = (hex: string) => (passed ? desat(hex, 0.3) : hex);

  ctx.save();
  // Map the 100×100 cat design into the box.
  ctx.translate(box.x, box.y);
  ctx.scale(box.w / 100, box.h / 100);

  const path = catPath();

  // Outline rim (helps black on dark boards, white on light boards).
  if (coat === "black") {
    ctx.lineWidth = 3;
    ctx.strokeStyle = d("#7d7d88");
    ctx.stroke(path);
  } else if (coat === "white") {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = d("#cbc2b4");
    ctx.stroke(path);
  }

  ctx.save();
  ctx.clip(path);

  const base = BASE_COLORS[coat];
  if (coat === "gray") {
    const g = ctx.createLinearGradient(0, 0, 0, 100);
    g.addColorStop(0, d("#9aa6b4"));
    g.addColorStop(1, d("#6c7988"));
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = d(base);
  }
  ctx.fillRect(0, 0, 100, 100);

  drawPattern(ctx, coat, d, rnd);
  ctx.restore(); // un-clip

  ctx.restore();
}

const BASE_COLORS: Record<CoatKey, string> = {
  unknown: "#b7ada0",
  orange: "#e8923c",
  black: "#2c2c33",
  white: "#f4f1ea",
  cow: "#f4f1ea",
  calico: "#f4f1ea",
  tabby: "#8a7b63",
  gray: "#8f9aa8",
  point: "#ece0cf",
};

function drawPattern(
  ctx: CanvasRenderingContext2D,
  coat: CoatKey,
  d: (hex: string) => string,
  rnd: () => number
): void {
  switch (coat) {
    case "orange":
      stripes(ctx, d("#cf7322"), rnd, 4);
      break;
    case "tabby":
      stripes(ctx, d("#564a39"), rnd, 5);
      break;
    case "cow":
      patches(ctx, [d("#2c2c33")], rnd, 3);
      break;
    case "calico":
      patches(ctx, [d("#e8923c"), d("#2c2c33")], rnd, 3);
      break;
    case "point":
      // Darker extremities: ears, lower body/paws, tail.
      ctx.fillStyle = d("#9c8166");
      ctx.beginPath();
      ctx.ellipse(33, 10, 10, 12, 0, 0, Math.PI * 2);
      ctx.ellipse(67, 10, 10, 12, 0, 0, Math.PI * 2);
      ctx.ellipse(50, 92, 24, 10, 0, 0, Math.PI * 2);
      ctx.ellipse(88, 62, 12, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    default:
      break; // black / white / gray / unknown: base + rim only
  }
}

/** Soft horizontal stripes across the body, at seeded heights. */
function stripes(
  ctx: CanvasRenderingContext2D,
  color: string,
  rnd: () => number,
  count: number
): void {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const y = 42 + (i / count) * 48 + (rnd() - 0.5) * 6;
    const h = 3 + rnd() * 3;
    ctx.save();
    ctx.translate(50, y);
    ctx.rotate((rnd() - 0.5) * 0.2);
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, h, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // A couple of forehead stripes.
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.ellipse(50, 22 + i * 6, 10 - i * 2, 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Irregular colour patches (cow / calico), seeded positions. */
function patches(
  ctx: CanvasRenderingContext2D,
  colors: string[],
  rnd: () => number,
  count: number
): void {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[i % colors.length];
    const cx = 28 + rnd() * 44;
    const cy = 24 + rnd() * 60;
    const rx = 10 + rnd() * 12;
    const ry = 9 + rnd() * 12;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rnd() * Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// --- Small preview for the form radios -----------------------------------
const previewCache = new Map<CoatKey, string>();
export function coatPreviewDataURL(coat: CoatKey): string {
  const cached = previewCache.get(coat);
  if (cached) return cached;
  const s = 56;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const ctx = c.getContext("2d")!;
  drawCat(ctx, { x: 4, y: 4, w: s - 8, h: s - 8 }, coat, false, `preview-${coat}`);
  const url = c.toDataURL("image/png");
  previewCache.set(coat, url);
  return url;
}

import * as THREE from "three";
import { PALETTE } from "../palette";

export type PetStatus = "with_me" | "passed";

export interface PlaqueData {
  slot: number;
  petName: string;
  ownerName: string;
  status: PetStatus;
}

// Board (絵馬) colors by status.
const BOARD = {
  with_me: "#f7c8d0", // 粉色木牌
  passed: "#f3efe7", // 素白木牌
} as const;
const BORDER = {
  with_me: "#dfa3b0",
  passed: "#d9cfc0",
} as const;

const PLAQUE_W = 0.46;
const PLAQUE_H = 0.52;

/**
 * A single hanging name plaque (絵馬): a flat ema-shaped board carrying a
 * canvas texture with vertical text — cat name on top, "·owner" small below.
 *
 * Kept as a thin textured plane for cheap rendering; M6 can swap to an atlas
 * + InstancedMesh if plaque counts get large.
 */
export function createPlaque(data: PlaqueData): THREE.Mesh {
  const texture = makePlaqueTexture(data);
  const mat = new THREE.MeshLambertMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  const geo = new THREE.PlaneGeometry(PLAQUE_W, PLAQUE_H);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `plaque-${data.slot}`;
  // A tiny random tilt so a packed pillar reads as hand-hung, not a grid.
  mesh.rotation.z = (Math.random() - 0.5) * 0.14;
  return mesh;
}

/** Draws the ema board + vertical text to a canvas and wraps it as a texture. */
function makePlaqueTexture(data: PlaqueData): THREE.CanvasTexture {
  const W = 230;
  const H = 260;
  const SS = 2; // supersample for crisp text even on the far lintel plaques
  const c = document.createElement("canvas");
  c.width = W * SS;
  c.height = H * SS;
  const ctx = c.getContext("2d")!;
  ctx.scale(SS, SS); // draw in logical W×H coordinates at 2× resolution

  // --- Ema board silhouette (pointed top) ---
  const inset = 16;
  const shoulderY = 54;
  const topPoint = { x: W / 2, y: 10 };
  ctx.beginPath();
  ctx.moveTo(topPoint.x, topPoint.y);
  ctx.lineTo(W - inset, shoulderY);
  ctx.lineTo(W - inset, H - inset);
  ctx.lineTo(inset, H - inset);
  ctx.lineTo(inset, shoulderY);
  ctx.closePath();
  ctx.fillStyle = BOARD[data.status];
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = BORDER[data.status];
  ctx.stroke();

  // Little hanging string knot at the top.
  ctx.strokeStyle = "#b08968";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(topPoint.x, 2);
  ctx.lineTo(topPoint.x, 18);
  ctx.stroke();

  // --- Vertical text column: big cat name, then small ·owner ---
  const colX = W / 2;
  const top = shoulderY + 10;
  const bottom = H - inset - 10;
  const avail = bottom - top;

  const name = [...data.petName].slice(0, 10);
  const owner = [...data.ownerName].slice(0, 10);

  let bigFont = 44;
  let smallFont = 22;
  const gap = 10;
  const need = () =>
    name.length * (bigFont * 1.02) +
    gap +
    (1 + owner.length) * (smallFont * 1.05);
  // Shrink to fit the board height.
  const scale = Math.min(1, avail / need());
  bigFont = Math.round(bigFont * scale);
  smallFont = Math.round(smallFont * scale);
  const bigLH = bigFont * 1.02;
  const smallLH = smallFont * 1.05;

  const blockH =
    name.length * bigLH + gap + (1 + owner.length) * smallLH;
  let y = top + Math.max(0, (avail - blockH) / 2);

  ctx.fillStyle = "#3a2e2a";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  ctx.font = `800 ${bigFont}px "PingFang SC","Hiragino Sans","Microsoft YaHei",sans-serif`;
  for (const ch of name) {
    ctx.fillText(ch, colX, y);
    y += bigLH;
  }

  y += gap;
  ctx.fillStyle = "#6b5a52";
  ctx.font = `500 ${smallFont}px "PingFang SC","Hiragino Sans","Microsoft YaHei",sans-serif`;
  for (const ch of ["·", ...owner]) {
    ctx.fillText(ch, colX, y);
    y += smallLH;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** A faint glowing quad marking an empty slot (pulses when the player nears). */
export function createEmptyMarker(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(PLAQUE_W * 0.7, PLAQUE_H * 0.7);
  const mat = new THREE.MeshBasicMaterial({
    color: PALETTE.sakura,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "empty-slot";
  return mesh;
}

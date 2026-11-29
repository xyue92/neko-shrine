import * as THREE from "three";
import { PALETTE } from "../palette";
import { drawCat, type CoatKey } from "./coat";

export type PetStatus = "with_me" | "passed";

export interface PlaqueData {
  slot: number;
  petName: string;
  ownerName: string;
  status: PetStatus;
  coat: CoatKey;
  id?: string; // server id (used as the pattern seed; absent for local data)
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

// Smaller, portrait boards so the pillar stack does NOT overlap — otherwise the
// coat silhouette (top of each board) would be hidden by the board above it.
const PLAQUE_W = 0.3;
const PLAQUE_H = 0.33;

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

/** Draws the ema board + coat silhouette + vertical text, wrapped as a texture. */
function makePlaqueTexture(data: PlaqueData): THREE.CanvasTexture {
  const W = 230;
  const H = 252; // matches the 0.30 : 0.33 board aspect
  const SS = 2; // supersample for crisp text even on the far lintel plaques
  const c = document.createElement("canvas");
  c.width = W * SS;
  c.height = H * SS;
  const ctx = c.getContext("2d")!;
  ctx.scale(SS, SS); // draw in logical W×H coordinates at 2× resolution

  // --- Ema board silhouette (pointed top) ---
  const inset = 14;
  const shoulderY = 44;
  const topPoint = { x: W / 2, y: 8 };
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
  ctx.lineTo(topPoint.x, 16);
  ctx.stroke();

  // --- Coat silhouette (upper area) ---
  const passed = data.status === "passed";
  const seed = data.id ?? `${data.petName}:${data.slot}`;
  const catH = 104;
  drawCat(
    ctx,
    { x: W / 2 - 52, y: shoulderY + 2, w: 104, h: catH },
    data.coat,
    passed,
    seed
  );

  // --- Horizontal text (lower area): cat name, then ·owner underneath ---
  const colX = W / 2;
  const top = shoulderY + catH + 4;
  const bottom = H - inset - 8;
  const avail = bottom - top;
  const maxW = W - inset * 2 - 10;

  const name = [...data.petName].slice(0, 10).join("");
  const ownerRaw = [...(data.ownerName ?? "")].slice(0, 10).join("").trim();
  const owner = ownerRaw ? `·${ownerRaw}` : "";

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Fit the name to the board width.
  let bigFont = 40;
  ctx.font = `800 ${bigFont}px "PingFang SC","Hiragino Sans","Microsoft YaHei",sans-serif`;
  while (bigFont > 14 && ctx.measureText(name).width > maxW) {
    bigFont -= 2;
    ctx.font = `800 ${bigFont}px "PingFang SC","Hiragino Sans","Microsoft YaHei",sans-serif`;
  }
  let smallFont = owner ? Math.min(22, bigFont * 0.56) : 0;

  const bigLH = bigFont * 1.1;
  const smallLH = owner ? smallFont * 1.2 : 0;
  const blockH = bigLH + smallLH;
  let cy = top + Math.max(0, (avail - blockH) / 2) + bigLH / 2;

  ctx.fillStyle = "#3a2e2a";
  ctx.font = `800 ${bigFont}px "PingFang SC","Hiragino Sans","Microsoft YaHei",sans-serif`;
  ctx.fillText(name, colX, cy);

  if (owner) {
    cy += bigLH / 2 + smallLH / 2;
    ctx.fillStyle = "#6b5a52";
    ctx.font = `500 ${smallFont}px "PingFang SC","Hiragino Sans","Microsoft YaHei",sans-serif`;
    // Shrink owner too if long.
    while (smallFont > 10 && ctx.measureText(owner).width > maxW) {
      smallFont -= 1;
      ctx.font = `500 ${smallFont}px "PingFang SC","Hiragino Sans","Microsoft YaHei",sans-serif`;
    }
    ctx.fillText(owner, colX, cy);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * A blank wooden board for a slot whose plaque was removed or hidden — the
 * position stays taken (slot never reused) but shows no name/cat.
 */
export function createBlankBoard(): THREE.Mesh {
  const c = document.createElement("canvas");
  const W = 230;
  const H = 252;
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const inset = 14;
  ctx.beginPath();
  ctx.moveTo(W / 2, 8);
  ctx.lineTo(W - inset, 44);
  ctx.lineTo(W - inset, H - inset);
  ctx.lineTo(inset, H - inset);
  ctx.lineTo(inset, 44);
  ctx.closePath();
  ctx.fillStyle = "#e9e2d7"; // neutral, slightly faded wood
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#d6ccbe";
  ctx.stroke();
  ctx.strokeStyle = "#b08968";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2, 2);
  ctx.lineTo(W / 2, 16);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshLambertMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PLAQUE_W, PLAQUE_H), mat);
  mesh.name = "blank-board";
  mesh.rotation.z = (Math.random() - 0.5) * 0.1;
  return mesh;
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

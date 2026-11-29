import * as THREE from "three";
import { PALETTE } from "../palette";
import { settings } from "../settings";
import { t } from "../i18n";
import {
  createPlaque,
  createBlankBoard,
  createEmptyMarker,
  type PlaqueData,
} from "./plaque";

export const TORII_CAPACITY = 50;

export type ToriiStatus = "open" | "completed";

export interface ToriiMeta {
  filled: number;
  status: ToriiStatus;
  blessingText: string | null;
  completedAt: string | null;
}

// --- Gate dimensions (local frame: base center, facing +Z) ---
const PILLAR_X = 3.2;
const PILLAR_R = 0.32;
const PILLAR_H = 9.0;
const NUKI_Y = 7.4; // lower tie beam (貫) — also holds the lintel plaques
const PLAQUE_Z = 0.46; // plaques sit just in front of the structure

// Pillar plaque stacking. DY ≥ plaque height (0.33) so boards don't overlap —
// the coat silhouette sits at the top of each board and must stay visible.
const PILLAR_Y0 = 0.7;
const PILLAR_DY = 0.35; // 20 boards 0.7 → 7.35 (just under the 貫 at 7.4)

// Lintel plaque row along the 貫.
const LINTEL_X0 = -2.7;
const LINTEL_X1 = 2.7;

export interface SlotTransform {
  x: number;
  y: number;
  z: number;
}

/**
 * Pure layout rule (slot 0–49), computed — never stored:
 *   0–19  left pillar,  bottom → up
 *   20–39 right pillar, bottom → up
 *   40–49 lintel (貫),  left → right
 */
export function slotLocalTransform(slot: number): SlotTransform {
  if (slot < 0 || slot >= TORII_CAPACITY) {
    throw new RangeError(`slot out of range: ${slot}`);
  }
  if (slot < 20) {
    return { x: -PILLAR_X, y: PILLAR_Y0 + slot * PILLAR_DY, z: PLAQUE_Z };
  }
  if (slot < 40) {
    return { x: PILLAR_X, y: PILLAR_Y0 + (slot - 20) * PILLAR_DY, z: PLAQUE_Z };
  }
  const i = slot - 40;
  const x = LINTEL_X0 + (i * (LINTEL_X1 - LINTEL_X0)) / 9;
  return { x, y: NUKI_Y, z: PLAQUE_Z + 0.06 };
}

interface EmptyMarker {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface Swinger {
  mesh: THREE.Mesh;
  age: number;
  baseZ: number; // resting tilt
}

/**
 * A single torii gate with its 50 plaque slots. Empty slots are clickable and
 * glow when the visitor is near; `addPlaque` hangs a new one with a swing.
 */
export class Torii {
  readonly group = new THREE.Group();
  readonly idx: number;
  private readonly emptyBySlot = new Map<number, EmptyMarker>();
  private readonly meshToSlot = new Map<THREE.Object3D, number>();
  private readonly plaqueMeshToSlot = new Map<THREE.Object3D, number>();
  private readonly plaqueMeshBySlot = new Map<number, THREE.Mesh>();
  private readonly dataBySlot = new Map<number, PlaqueData>();
  private readonly blankBoards: THREE.Mesh[] = [];
  private readonly swingers: Swinger[] = [];

  // Completion state + 扁額 (placard) above the top beam.
  private filled = 0;
  private status: ToriiStatus = "open";
  private blessingText: string | null = null;
  private completedAt: string | null = null;
  private placardCanvas!: HTMLCanvasElement;
  private placardTex!: THREE.CanvasTexture;

  // Ceremony: light the boards up one by one.
  private ceremony: { meshes: THREE.Mesh[]; i: number; t: number; onLit?: (i: number) => void; onDone?: () => void } | null = null;

  constructor(idx: number, position: THREE.Vector3) {
    this.idx = idx;
    this.group.position.copy(position);
    this.buildGate();
    this.buildPlacard();
  }

  private buildGate(): void {
    const redMat = new THREE.MeshLambertMaterial({ color: PALETTE.vermilion });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x4a2d26 });

    for (const side of [-1, 1]) {
      const pillar = solid(
        new THREE.CylinderGeometry(PILLAR_R * 0.88, PILLAR_R, PILLAR_H, 10),
        redMat
      );
      pillar.position.set(side * PILLAR_X, PILLAR_H / 2, 0);
      pillar.rotation.z = -side * 0.02;
      this.group.add(pillar);

      const foot = solid(
        new THREE.CylinderGeometry(PILLAR_R * 1.5, PILLAR_R * 1.7, 0.4, 10),
        new THREE.MeshLambertMaterial({ color: PALETTE.stone })
      );
      foot.position.set(side * PILLAR_X, 0.2, 0);
      this.group.add(foot);
    }

    const nuki = solid(
      new THREE.BoxGeometry(PILLAR_X * 2 + 1.0, 0.55, 0.55),
      redMat
    );
    nuki.position.set(0, NUKI_Y, 0);
    this.group.add(nuki);

    // 額束 (center strut) — spans from the 貫 up into the 島木 so it visibly
    // joins the lower and upper rails (overlaps both a touch).
    const strutTop = PILLAR_H + 0.15; // 島木 centre
    const strutH = strutTop - NUKI_Y + 0.5;
    const strut = solid(new THREE.BoxGeometry(0.5, strutH, 0.46), redMat);
    strut.position.set(0, (strutTop + NUKI_Y) / 2, 0);
    this.group.add(strut);

    // 島木 (lower top beam) — gentle upward sweep at the ends.
    this.group.add(
      sweptBeam(PILLAR_H + 0.15, PILLAR_X * 2 + 1.4, 0.46, 0.8, 1.0, 0.13, redMat)
    );
    // 笠木 (upper cap beam) — higher, wider, with a stronger upturn (反り).
    this.group.add(
      sweptBeam(PILLAR_H + 0.72, PILLAR_X * 2 + 1.9, 0.52, 1.05, 1.5, 0.24, darkMat)
    );
  }

  /** 扁額: a wooden tablet above the top beam showing gate number / blessing. */
  private buildPlacard(): void {
    this.placardCanvas = document.createElement("canvas");
    this.placardCanvas.width = 512;
    this.placardCanvas.height = 256;
    this.placardTex = new THREE.CanvasTexture(this.placardCanvas);
    this.placardTex.colorSpace = THREE.SRGBColorSpace;
    this.placardTex.anisotropy = 8;

    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.6),
      new THREE.MeshLambertMaterial({
        map: this.placardTex,
        transparent: true,
        side: THREE.DoubleSide,
      })
    );
    board.position.set(0, PILLAR_H + 2.1, 0.2);
    board.castShadow = false;
    this.group.add(board);
    this.updatePlacard();
  }

  /** Redraw the placard for the current status/progress/blessing. */
  updatePlacard(): void {
    const c = this.placardCanvas;
    const ctx = c.getContext("2d")!;
    const W = c.width;
    const H = c.height;
    ctx.clearRect(0, 0, W, H);

    // Wooden tablet with a darker frame.
    roundRect(ctx, 6, 6, W - 12, H - 12, 18);
    ctx.fillStyle = "#6b4a2f";
    ctx.fill();
    roundRect(ctx, 16, 16, W - 32, H - 32, 12);
    ctx.fillStyle = "#c79a63";
    ctx.fill();

    ctx.textAlign = "center";
    ctx.fillStyle = "#3a2410";

    const gate = t("placard.gateN", { n: this.idx });
    if (this.status === "completed") {
      ctx.textBaseline = "top";
      ctx.font = `700 54px "PingFang SC","Hiragino Sans",sans-serif`;
      ctx.fillText(gate, W / 2, 34);
      // Blessing (server content, may be long) — wrapped to fit.
      ctx.font = `500 30px "PingFang SC","Hiragino Sans",sans-serif`;
      wrapText(ctx, this.blessingText ?? "", W / 2, 104, W - 80, 38);
      if (this.completedAt) {
        ctx.font = `400 22px "PingFang SC","Hiragino Sans",sans-serif`;
        ctx.fillStyle = "#7a5a3a";
        ctx.fillText(t("placard.completedOn", { date: this.completedAt.slice(0, 10) }), W / 2, H - 46);
      }
    } else {
      ctx.textBaseline = "middle";
      ctx.font = `700 60px "PingFang SC","Hiragino Sans",sans-serif`;
      ctx.fillText(gate, W / 2, H / 2 - 24);
      ctx.font = `500 34px "PingFang SC","Hiragino Sans",sans-serif`;
      ctx.fillStyle = "#5a3a1e";
      const remaining = TORII_CAPACITY - this.filled;
      const line =
        this.filled >= 45
          ? t("placard.almost", { n: remaining })
          : t("placard.progress", { filled: this.filled, cap: TORII_CAPACITY });
      ctx.fillText(line, W / 2, H / 2 + 34);
    }
    this.placardTex.needsUpdate = true;
  }

  /** Update completion metadata (and re-render the placard + glow). */
  setMeta(meta: Partial<ToriiMeta>): void {
    if (meta.filled !== undefined) this.filled = meta.filled;
    if (meta.status !== undefined) this.status = meta.status;
    if (meta.blessingText !== undefined) this.blessingText = meta.blessingText;
    if (meta.completedAt !== undefined) this.completedAt = meta.completedAt;
    if (this.status === "completed") this.applyCompletedGlow();
    this.updatePlacard();
  }

  get isCompleted(): boolean {
    return this.status === "completed";
  }

  /** Number of taken slots (= capacity − empty markers). */
  occupiedCount(): number {
    return TORII_CAPACITY - this.emptyBySlot.size;
  }

  /** World-space centre of the gate (for the ceremony camera reveal). */
  center(out = new THREE.Vector3()): THREE.Vector3 {
    return this.group.localToWorld(out.set(0, PILLAR_H / 2 + 1, 0));
  }

  private boardMeshes(): THREE.Mesh[] {
    return [...this.plaqueMeshBySlot.values(), ...this.blankBoards];
  }

  /** Warm, always-on glow on every board of a completed gate. */
  private applyCompletedGlow(): void {
    for (const mesh of this.boardMeshes()) lightBoard(mesh, 0.32);
  }

  /**
   * Render the gate. `plaques` are the visible ones; `occupiedSlots` lists every
   * taken slot (any status). Occupied-but-not-visible slots (removed/hidden)
   * become blank boards; the rest become empty, clickable markers.
   */
  fill(plaques: PlaqueData[], occupiedSlots?: number[]): void {
    const visible = new Set(plaques.map((p) => p.slot));
    const occupied = new Set(occupiedSlots ?? plaques.map((p) => p.slot));
    for (const data of plaques) this.placePlaque(data, false);
    for (let slot = 0; slot < TORII_CAPACITY; slot++) {
      if (visible.has(slot)) continue;
      if (occupied.has(slot)) this.addBlankBoard(slot);
      else this.addEmptyMarker(slot);
    }
  }

  private addBlankBoard(slot: number): void {
    const tr = slotLocalTransform(slot);
    const board = createBlankBoard();
    board.position.set(tr.x, tr.y, tr.z);
    this.group.add(board);
    this.blankBoards.push(board);
  }

  private addEmptyMarker(slot: number): void {
    const t = slotLocalTransform(slot);
    const marker = createEmptyMarker();
    marker.position.set(t.x, t.y, t.z);
    this.group.add(marker);
    const entry = { mesh: marker, mat: marker.material as THREE.MeshBasicMaterial };
    this.emptyBySlot.set(slot, entry);
    this.meshToSlot.set(marker, slot);
  }

  private placePlaque(data: PlaqueData, swing: boolean): THREE.Mesh {
    const t = slotLocalTransform(data.slot);
    const mesh = createPlaque(data);
    mesh.position.set(t.x, t.y, t.z);
    this.group.add(mesh);
    this.plaqueMeshToSlot.set(mesh, data.slot);
    this.plaqueMeshBySlot.set(data.slot, mesh);
    this.dataBySlot.set(data.slot, data);
    if (swing && !settings.reducedMotion) {
      this.swingers.push({ mesh, age: 0, baseZ: mesh.rotation.z });
    }
    return mesh;
  }

  /** The plaque data at a slot (for inspecting / 补选毛色). */
  plaqueDataAt(slot: number): PlaqueData | undefined {
    return this.dataBySlot.get(slot);
  }

  /** Re-render a plaque with a new coat (after a successful PATCH). */
  updatePlaqueCoat(slot: number, coat: PlaqueData["coat"]): void {
    const data = this.dataBySlot.get(slot);
    const old = this.plaqueMeshBySlot.get(slot);
    if (!data || !old) return;
    const baseZ = old.rotation.z;
    this.group.remove(old);
    old.geometry.dispose();
    (old.material as THREE.Material & { map?: THREE.Texture }).map?.dispose();
    (old.material as THREE.Material).dispose();
    this.plaqueMeshToSlot.delete(old);
    const next = { ...data, coat };
    const mesh = this.placePlaque(next, false);
    mesh.rotation.z = baseZ;
  }

  /** Meshes a tap can land on to open the submit form (empty slots only). */
  emptyMeshes(): THREE.Object3D[] {
    return [...this.emptyBySlot.values()].map((e) => e.mesh);
  }

  /** Meshes of existing plaques — tapping one zooms the camera in to read it. */
  plaqueMeshes(): THREE.Object3D[] {
    return [...this.plaqueMeshToSlot.keys()];
  }

  slotOfMesh(mesh: THREE.Object3D): number | undefined {
    return this.meshToSlot.get(mesh);
  }

  plaqueSlotOfMesh(mesh: THREE.Object3D): number | undefined {
    return this.plaqueMeshToSlot.get(mesh);
  }

  hasEmptySlot(slot: number): boolean {
    return this.emptyBySlot.has(slot);
  }

  /** World-space position of a slot (for camera focus / effects). */
  slotWorldPosition(slot: number, out = new THREE.Vector3()): THREE.Vector3 {
    const t = slotLocalTransform(slot);
    out.set(t.x, t.y, t.z);
    return this.group.localToWorld(out);
  }

  /** Hang a freshly created plaque: remove its empty marker, swing it in. */
  addPlaque(data: PlaqueData): void {
    const entry = this.emptyBySlot.get(data.slot);
    if (entry) {
      this.group.remove(entry.mesh);
      entry.mesh.geometry.dispose();
      entry.mat.dispose();
      this.emptyBySlot.delete(data.slot);
      this.meshToSlot.delete(entry.mesh);
    }
    this.placePlaque(data, true);
  }

  /**
   * Start the completion ceremony: light the boards up one by one (in slot
   * order), calling `onLit(i)` per board (for a soft bell), then `onDone`.
   * Under reduced motion it jumps straight to the finished glow.
   */
  startCeremony(meta: Partial<ToriiMeta>, onLit?: (i: number) => void, onDone?: () => void): void {
    this.status = "completed";
    if (meta.blessingText !== undefined) this.blessingText = meta.blessingText;
    if (meta.completedAt !== undefined) this.completedAt = meta.completedAt;
    if (meta.filled !== undefined) this.filled = meta.filled;

    if (settings.reducedMotion) {
      this.applyCompletedGlow();
      this.updatePlacard();
      onDone?.();
      return;
    }
    // Order boards by slot so the glow sweeps the gate.
    const bySlot: [number, THREE.Mesh][] = [...this.plaqueMeshBySlot.entries()];
    this.blankBoards.forEach((b) => bySlot.push([999, b]));
    bySlot.sort((a, b) => a[0] - b[0]);
    this.ceremony = { meshes: bySlot.map((e) => e[1]), i: 0, t: 0, onLit, onDone };
  }

  update(elapsed: number, characterPos: THREE.Vector3, dt: number): void {
    // Completion ceremony: stagger the glow, ~80ms per board.
    if (this.ceremony) {
      const cer = this.ceremony;
      cer.t += dt;
      while (cer.i < cer.meshes.length && cer.t >= cer.i * 0.08) {
        lightBoard(cer.meshes[cer.i], 0.32);
        cer.onLit?.(cer.i);
        cer.i++;
      }
      if (cer.i >= cer.meshes.length && cer.t > cer.meshes.length * 0.08 + 0.4) {
        this.updatePlacard(); // blessing fades in (placard shows completed form)
        const done = cer.onDone;
        this.ceremony = null;
        done?.();
      }
    }

    // Empty-slot glow by proximity.
    if (this.emptyBySlot.size > 0) {
      const dist = this.group.position.distanceTo(characterPos);
      const near = THREE.MathUtils.clamp((16 - dist) / 10, 0, 1);
      const pulse = settings.reducedMotion
        ? 0.6
        : 0.45 + Math.sin(elapsed * 3) * 0.25;
      const opacity = near * pulse * 0.6;
      for (const e of this.emptyBySlot.values()) e.mat.opacity = opacity;
    }

    // Decaying swing of newly hung plaques.
    for (let i = this.swingers.length - 1; i >= 0; i--) {
      const s = this.swingers[i];
      s.age += dt;
      const amp = 0.4 * Math.exp(-s.age * 1.8);
      s.mesh.rotation.z = s.baseZ + Math.sin(s.age * 9) * amp;
      if (s.age > 2.4) {
        s.mesh.rotation.z = s.baseZ;
        this.swingers.splice(i, 1);
      }
    }
  }
}

function solid(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = !settings.lowQuality;
  m.receiveShadow = !settings.lowQuality;
  return m;
}

/** Give a board a warm emissive glow (the completion lighting). */
function lightBoard(mesh: THREE.Mesh, intensity: number): void {
  const mat = mesh.material as THREE.MeshLambertMaterial;
  mat.emissive = new THREE.Color(0xffcf8a);
  mat.emissiveIntensity = intensity;
  mat.needsUpdate = true;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Center-wrap text within maxWidth; honors \n and splits long CJK runs. */
function wrapText(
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
      } else {
        line += ch;
      }
    }
    lines.push(line);
  }
  let y = top;
  for (const l of lines) {
    ctx.fillText(l, cx, y);
    y += lineHeight;
  }
}

/**
 * A horizontal beam whose two ends sweep upward (the 反り of a torii's top
 * rails): a straight centre box plus two tip boxes hinged up at each end.
 */
function sweptBeam(
  y: number,
  len: number,
  h: number,
  d: number,
  tipLen: number,
  upAngle: number,
  mat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const center = solid(new THREE.BoxGeometry(len, h, d), mat);
  center.position.y = y;
  g.add(center);

  for (const side of [-1, 1]) {
    const tip = solid(new THREE.BoxGeometry(tipLen, h, d), mat);
    tip.geometry.translate((side * tipLen) / 2, 0, 0); // pivot at inner end
    tip.position.set((side * len) / 2, y, 0);
    tip.rotation.z = side * upAngle; // outer end rises
    g.add(tip);
  }
  return g;
}

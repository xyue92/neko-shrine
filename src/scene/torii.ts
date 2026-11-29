import * as THREE from "three";
import { PALETTE } from "../palette";
import { settings } from "../settings";
import {
  createPlaque,
  createEmptyMarker,
  type PlaqueData,
} from "./plaque";

export const TORII_CAPACITY = 50;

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
  private readonly swingers: Swinger[] = [];

  constructor(idx: number, position: THREE.Vector3) {
    this.idx = idx;
    this.group.position.copy(position);
    this.buildGate();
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

  /** Render existing plaques, then mark every remaining slot as empty. */
  fill(plaques: PlaqueData[]): void {
    const taken = new Set(plaques.map((p) => p.slot));
    for (const data of plaques) this.placePlaque(data, false);
    for (let slot = 0; slot < TORII_CAPACITY; slot++) {
      if (!taken.has(slot)) this.addEmptyMarker(slot);
    }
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

  update(elapsed: number, characterPos: THREE.Vector3, dt: number): void {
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

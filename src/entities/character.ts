import * as THREE from "three";
import { settings } from "../settings";
import { CHARACTER_COLORS } from "../palette";

/**
 * An original "building-block" figure: cuboid torso, cylinder head, simple
 * limbs. Deliberately generic — no branded proportions, no logos, no face studs.
 *
 * Walks toward a target on the XZ plane; limbs swing while moving.
 */
export class Character {
  readonly object: THREE.Group;
  private readonly leftArm: THREE.Mesh;
  private readonly rightArm: THREE.Mesh;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;

  private target: THREE.Vector3 | null = null;
  private onArrive: (() => void) | null = null;
  private walkPhase = 0;
  private readonly speed = 4.5; // units / second

  /** NPCs set this true to gently bob/sway while standing. */
  enableIdle = false;
  private idlePhase = Math.random() * Math.PI * 2;
  private readonly baseY = 0;

  // Wash ("净手") animation timeline. When active, movement is paused.
  private washTime = -1; // seconds elapsed, -1 = not washing
  private readonly washDuration = 2.8;
  private onWashDone: (() => void) | null = null;

  constructor(colorIndex = 0) {
    const bodyColor = CHARACTER_COLORS[colorIndex % CHARACTER_COLORS.length];
    const g = new THREE.Group();

    const bodyMat = new THREE.MeshLambertMaterial({ color: bodyColor });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xf2d2b6 });
    const limbMat = new THREE.MeshLambertMaterial({ color: bodyColor });
    const legMat = new THREE.MeshLambertMaterial({ color: 0x5b4a3f });

    // Torso
    const torso = mesh(new THREE.BoxGeometry(1.1, 1.3, 0.7), bodyMat);
    torso.position.y = 1.65;
    g.add(torso);

    // Head (cylinder, blocky cap feel)
    const head = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.8, 12), skinMat);
    head.position.y = 2.75;
    g.add(head);

    // A simple brimmed cap so it reads as a shrine visitor, not a bare doll.
    const cap = mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 0.28, 12),
      bodyMat
    );
    cap.position.y = 3.15;
    g.add(cap);
    const brim = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 12), bodyMat);
    brim.position.y = 3.0;
    g.add(brim);

    // Arms
    this.leftArm = mesh(new THREE.BoxGeometry(0.28, 1.0, 0.28), limbMat);
    this.leftArm.position.set(-0.72, 1.7, 0);
    this.leftArm.geometry.translate(0, -0.5, 0); // pivot at shoulder
    this.leftArm.position.y = 2.15;
    g.add(this.leftArm);

    this.rightArm = mesh(new THREE.BoxGeometry(0.28, 1.0, 0.28), limbMat);
    this.rightArm.geometry.translate(0, -0.5, 0);
    this.rightArm.position.set(0.72, 2.15, 0);
    g.add(this.rightArm);

    // Legs
    this.leftLeg = mesh(new THREE.BoxGeometry(0.34, 1.0, 0.34), legMat);
    this.leftLeg.geometry.translate(0, -0.5, 0);
    this.leftLeg.position.set(-0.28, 1.0, 0);
    g.add(this.leftLeg);

    this.rightLeg = mesh(new THREE.BoxGeometry(0.34, 1.0, 0.34), legMat);
    this.rightLeg.geometry.translate(0, -0.5, 0);
    this.rightLeg.position.set(0.28, 1.0, 0);
    g.add(this.rightLeg);

    this.object = g;
  }

  setColor(colorIndex: number): void {
    const color = CHARACTER_COLORS[colorIndex % CHARACTER_COLORS.length];
    this.object.traverse((o) => {
      if (
        o instanceof THREE.Mesh &&
        o.material instanceof THREE.MeshLambertMaterial
      ) {
        // Recolor only the body-colored parts (skip skin + dark legs).
        const c = o.material.color.getHex();
        if (c !== 0xf2d2b6 && c !== 0x5b4a3f) {
          o.material.color.setHex(color);
        }
      }
    });
  }

  /**
   * Point the figure at a ground location; it walks there over time.
   * `onArrive` fires once when it reaches the spot.
   */
  walkTo(point: THREE.Vector3, onArrive?: () => void): void {
    this.target = point.clone();
    this.target.y = 0;
    this.onArrive = onArrive ?? null;
  }

  /** Turn to face a world-space point (XZ only), without walking. */
  faceToward(point: THREE.Vector3): void {
    const dir = new THREE.Vector3().subVectors(point, this.object.position);
    this.object.rotation.y = Math.atan2(dir.x, dir.z);
  }

  /** Play the scoop-water / wash-hands motion, then call onDone. */
  playWash(onDone?: () => void): void {
    this.washTime = 0;
    this.onWashDone = onDone ?? null;
  }

  get position(): THREE.Vector3 {
    return this.object.position;
  }

  get isMoving(): boolean {
    return this.target !== null;
  }

  get isWashing(): boolean {
    return this.washTime >= 0;
  }

  update(dt: number, elapsed = 0): void {
    // Washing takes over the body; no walking meanwhile.
    if (this.washTime >= 0) {
      this.updateWash(dt);
      return;
    }

    if (this.target) {
      const pos = this.object.position;
      const dir = new THREE.Vector3().subVectors(this.target, pos);
      dir.y = 0;
      const dist = dir.length();

      if (dist < 0.08) {
        this.object.position.copy(this.target);
        this.target = null;
        this.resetLimbs();
        const cb = this.onArrive;
        this.onArrive = null;
        cb?.();
      } else {
        dir.normalize();
        const step = Math.min(this.speed * dt, dist);
        pos.addScaledVector(dir, step);
        // Face travel direction.
        this.object.rotation.y = Math.atan2(dir.x, dir.z);

        if (!settings.reducedMotion) {
          this.walkPhase += dt * 10;
          const swing = Math.sin(this.walkPhase) * 0.6;
          this.leftLeg.rotation.x = swing;
          this.rightLeg.rotation.x = -swing;
          this.leftArm.rotation.x = -swing;
          this.rightArm.rotation.x = swing;
        }
      }
      return;
    }

    // Standing still: gentle idle bob for NPCs (and anyone with it enabled).
    if (this.enableIdle && !settings.reducedMotion) {
      const b = Math.sin(elapsed * 1.6 + this.idlePhase);
      this.object.position.y = this.baseY + b * 0.06;
      this.leftArm.rotation.x = b * 0.12;
      this.rightArm.rotation.x = -b * 0.12;
    }
  }

  private updateWash(dt: number): void {
    this.washTime += dt;
    const t = this.washTime / this.washDuration;

    if (settings.reducedMotion) {
      // Skip the choreography; just hold briefly then finish.
      if (this.washTime >= 0.4) this.finishWash();
      return;
    }

    // Lean forward over the basin, arms dipping like scooping + rinsing.
    const lean = Math.sin(Math.min(t, 1) * Math.PI) * 0.35;
    this.object.rotation.x = lean;
    const dip = Math.sin(this.washTime * 7) * 0.5 - 0.6;
    this.leftArm.rotation.x = dip;
    this.rightArm.rotation.x = dip - 0.2;

    if (this.washTime >= this.washDuration) this.finishWash();
  }

  private finishWash(): void {
    this.washTime = -1;
    this.object.rotation.x = 0;
    this.resetLimbs();
    const cb = this.onWashDone;
    this.onWashDone = null;
    cb?.();
  }

  private resetLimbs(): void {
    this.walkPhase = 0;
    this.leftLeg.rotation.x = 0;
    this.rightLeg.rotation.x = 0;
    this.leftArm.rotation.x = 0;
    this.rightArm.rotation.x = 0;
  }
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = !settings.lowQuality;
  return m;
}

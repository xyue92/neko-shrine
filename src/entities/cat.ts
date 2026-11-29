import * as THREE from "three";
import { settings } from "../settings";
import type { CatSpot } from "../catSpots";

type CatState = "sleeping" | "approaching" | "rubbing" | "returning";

/**
 * An original low-poly "shrine cat": a cream loaf body, round head, ears and a
 * swaying tail — no brand or existing character. It rests at its daily spot,
 * pads over to greet a nearby visitor (rubbing against them), then wanders
 * back to sleep when they leave. Reduced motion keeps it still (sitting pose).
 */
export class Cat {
  readonly object = new THREE.Group();
  readonly place: CatSpot["place"];
  private readonly spot: THREE.Vector3;
  private readonly body: THREE.Mesh;
  private readonly head: THREE.Group;
  private readonly tail: THREE.Mesh;
  private readonly materials: THREE.MeshLambertMaterial[];

  private state: CatState = "sleeping";
  private readonly speed = 2.4;
  private movePhase = 0;
  private fade = 0; // 0→1 fade-in

  constructor(spot: CatSpot) {
    this.place = spot.place;
    this.spot = new THREE.Vector3(spot.x, 0, spot.z);
    this.object.position.copy(this.spot);

    const cream = new THREE.MeshLambertMaterial({ color: 0xefe6d6, transparent: true });
    const tan = new THREE.MeshLambertMaterial({ color: 0xd9c3a8, transparent: true });
    const pink = new THREE.MeshLambertMaterial({ color: 0xe7a0a8, transparent: true });
    const dark = new THREE.MeshLambertMaterial({ color: 0x4a3b34, transparent: true });
    this.materials = [cream, tan, pink, dark];

    // Loaf body.
    this.body = mesh(new THREE.SphereGeometry(0.42, 14, 10), cream);
    this.body.scale.set(1.15, 0.78, 1.35);
    this.body.position.y = 0.34;
    this.object.add(this.body);

    // Head group (so it can tilt/bob).
    this.head = new THREE.Group();
    this.head.position.set(0, 0.55, 0.42);
    const skull = mesh(new THREE.SphereGeometry(0.3, 14, 10), cream);
    this.head.add(skull);
    for (const sx of [-1, 1]) {
      const ear = mesh(new THREE.ConeGeometry(0.14, 0.22, 4), cream);
      ear.position.set(sx * 0.17, 0.26, 0);
      ear.rotation.x = -0.15;
      this.head.add(ear);
      const inner = mesh(new THREE.ConeGeometry(0.07, 0.14, 4), tan);
      inner.position.set(sx * 0.17, 0.26, 0.03);
      inner.rotation.x = -0.15;
      this.head.add(inner);
    }
    const nose = mesh(new THREE.SphereGeometry(0.05, 6, 6), pink);
    nose.position.set(0, 0, 0.3);
    this.head.add(nose);
    for (const sx of [-1, 1]) {
      const eye = mesh(new THREE.SphereGeometry(0.04, 6, 6), dark);
      eye.position.set(sx * 0.12, 0.06, 0.27);
      this.head.add(eye);
    }
    this.object.add(this.head);

    // Tail.
    this.tail = mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.6, 6), cream);
    this.tail.geometry.translate(0, 0.3, 0); // pivot at base
    this.tail.position.set(-0.3, 0.34, -0.4);
    this.tail.rotation.set(0.6, 0, 0.3);
    this.object.add(this.tail);

    // Four stubby paws.
    for (const [px, pz] of [[-0.18, 0.3], [0.18, 0.3], [-0.18, -0.25], [0.18, -0.25]]) {
      const paw = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 8), cream);
      paw.position.set(px, 0.07, pz);
      this.object.add(paw);
    }

    this.body.name = "shrine-cat";
    skull.name = "shrine-cat";
  }

  get position(): THREE.Vector3 {
    return this.object.position;
  }

  /** Meshes a tap can land on (body + head). */
  pickMeshes(): THREE.Object3D[] {
    return [this.body, this.head.children[0]];
  }

  isNear(playerPos: THREE.Vector3, r: number): boolean {
    const dx = this.object.position.x - playerPos.x;
    const dz = this.object.position.z - playerPos.z;
    return dx * dx + dz * dz < r * r;
  }

  update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    // Gentle fade-in.
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt * 1.5);
      for (const m of this.materials) m.opacity = this.fade;
    }

    const pos = this.object.position;
    const dx = playerPos.x - pos.x;
    const dz = playerPos.z - pos.z;
    const dist = Math.hypot(dx, dz);

    // Idle breathing + tail sway (calmer when sleeping).
    const awake = this.state !== "sleeping";
    const breathe = 1 + Math.sin(elapsed * 2) * (awake ? 0.05 : 0.03);
    this.body.scale.y = 0.78 * breathe;
    const tailAmp = awake ? 0.5 : 0.2;
    this.tail.rotation.z = 0.3 + Math.sin(elapsed * 3) * tailAmp;

    if (settings.reducedMotion) {
      // Stay put in a sitting pose; just face the player if they're close.
      if (dist < 3) this.faceTo(dx, dz);
      return;
    }

    switch (this.state) {
      case "sleeping":
        this.head.rotation.x = 0.35; // head tucked down
        if (dist < 3) this.state = "approaching";
        break;

      case "approaching": {
        this.head.rotation.x = 0;
        this.faceTo(dx, dz);
        // Aim for a spot ~0.9m from the player.
        const stop = 0.9;
        if (dist > stop + 0.1) {
          this.movePhase += dt * 12;
          const step = Math.min(this.speed * dt, dist - stop);
          pos.x += (dx / dist) * step;
          pos.z += (dz / dist) * step;
          pos.y = Math.abs(Math.sin(this.movePhase)) * 0.07; // little hops
        } else {
          pos.y = 0;
          this.state = "rubbing";
        }
        break;
      }

      case "rubbing":
        this.faceTo(dx, dz);
        // Lean + sway against the visitor.
        this.object.rotation.z = Math.sin(elapsed * 6) * 0.12;
        this.head.rotation.x = Math.sin(elapsed * 6) * 0.1 - 0.05;
        if (dist > 4) {
          this.object.rotation.z = 0;
          this.state = "returning";
        }
        break;

      case "returning": {
        const tx = this.spot.x - pos.x;
        const tz = this.spot.z - pos.z;
        const td = Math.hypot(tx, tz);
        this.faceTo(tx, tz);
        if (td > 0.08) {
          this.movePhase += dt * 10;
          const step = Math.min(this.speed * dt, td);
          pos.x += (tx / td) * step;
          pos.z += (tz / td) * step;
          pos.y = Math.abs(Math.sin(this.movePhase)) * 0.06;
        } else {
          pos.set(this.spot.x, 0, this.spot.z);
          this.state = "sleeping";
        }
        if (dist < 3) this.state = "approaching"; // they came back
        break;
      }
    }
  }

  private faceTo(dx: number, dz: number): void {
    if (dx * dx + dz * dz > 1e-4) this.object.rotation.y = Math.atan2(dx, dz);
  }
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = !settings.lowQuality;
  return m;
}

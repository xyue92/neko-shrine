import * as THREE from "three";
import { settings } from "../settings";
import type { CatSpot } from "../catSpots";

type CatState = "sleeping" | "approaching" | "rubbing" | "returning";

const CORE_Y = 0.38; // torso pivot height

interface RestPose {
  coreX: number;
  coreY: number;
  headX: number;
  tailX: number;
  leg: [number, number, number, number]; // FL, FR, BL, BR fold
}
// Idle resting poses — one is picked at random each load so the cat varies.
const REST_POSES: RestPose[] = [
  // Curled sleep: low, legs tucked, head down, tail wrapped around.
  { coreX: 0, coreY: -0.12, headX: 0.38, tailX: 0.55, leg: [1.4, 1.4, -1.4, -1.4] },
  // Loaf: body low, all paws tucked under, head level.
  { coreX: 0, coreY: -0.14, headX: 0.05, tailX: 0.5, leg: [1.5, 1.5, 1.5, 1.5] },
  // Sitting up on the haunches.
  { coreX: -0.85, coreY: 0.06, headX: 0.2, tailX: 0.3, leg: [0.8, 0.8, 0.2, 0.2] },
];

/**
 * The shrine cat — an original cute, chibi toon cat (big head, big glossy eyes,
 * blush, calico fur, a curly tail). It rests at its daily spot, pads over to
 * greet a nearby visitor (rubbing against them), then wanders back to sleep.
 * Reduced motion keeps it still. No brand or existing character is used.
 */
export class Cat {
  readonly object = new THREE.Group();
  readonly place: CatSpot["place"];
  private readonly spot: THREE.Vector3;

  private readonly core: THREE.Group;
  private readonly body: THREE.Mesh;
  private readonly skull: THREE.Mesh;
  private readonly head: THREE.Group;
  private readonly eyes: THREE.Group[] = [];
  private readonly ears: THREE.Group[] = [];
  private readonly legs: THREE.Group[] = [];
  private readonly tail: THREE.Group;
  private readonly fadeMats: THREE.Material[] = [];
  private readonly blushMats: THREE.Material[] = [];

  private state: CatState = "sleeping";
  private readonly speed = 2.4;
  private movePhase = 0;
  private fade = 0;
  private blinkIn = 2 + Math.random() * 3;
  private blink = 0;
  private earTwitch = 3 + Math.random() * 4;
  private tailX = 0; // current tail base lift (lerped)
  private legSwing = 0; // current leg walk amplitude (lerped)
  // A random resting pose, re-rolled each page load (sit / loaf / curl).
  private readonly rest: RestPose = REST_POSES[Math.floor(Math.random() * REST_POSES.length)];
  private pCoreX = 0;
  private pCoreY = 0;
  private pHeadX = 0;
  private readonly pLeg = [0, 0, 0, 0];

  constructor(spot: CatSpot) {
    this.place = spot.place;
    this.spot = new THREE.Vector3(spot.x, 0, spot.z);
    this.object.position.copy(this.spot);

    const grad = toonGradient();
    const toon = (color: number) => {
      const m = new THREE.MeshToonMaterial({ color, gradientMap: grad, transparent: true });
      this.fadeMats.push(m);
      return m;
    };
    const bodyMat = new THREE.MeshToonMaterial({
      map: makeCalicoTexture(),
      gradientMap: grad,
      transparent: true,
    });
    this.fadeMats.push(bodyMat);
    const creamMat = toon(0xf6efe4); // head, legs, tail
    const orangeEar = toon(0xef9a46);
    const whiteMat = toon(0xfbf6ef); // chest, muzzle, paws
    const pinkMat = toon(0xf2a6b2); // inner ear
    const noseMat = toon(0xe88a9a);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2320, transparent: true });
    const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
    this.fadeMats.push(eyeMat, shineMat);
    const blushMat = new THREE.MeshBasicMaterial({ color: 0xf6a9b0, transparent: true, opacity: 0.5 });
    this.blushMats.push(blushMat);

    const core = new THREE.Group();
    core.position.y = CORE_Y;
    this.object.add(core);
    this.core = core;

    // Elongated body + white belly.
    this.body = solid(new THREE.SphereGeometry(0.42, 20, 16), bodyMat);
    this.body.scale.set(0.82, 0.62, 1.2);
    this.body.position.set(0, 0, -0.05);
    core.add(this.body);
    const chest = solid(new THREE.SphereGeometry(0.3, 16, 14), whiteMat);
    chest.scale.set(0.72, 0.5, 0.85);
    chest.position.set(0, -0.08, 0.2);
    core.add(chest);

    // Four short legs (pivot groups so they can swing when walking).
    for (const [lx, lz] of [[-0.16, 0.18], [0.16, 0.18], [-0.16, -0.26], [0.16, -0.26]] as const) {
      const hip = new THREE.Group();
      hip.position.set(lx, -0.06, lz);
      const leg = solid(new THREE.CylinderGeometry(0.12, 0.13, 0.26, 10), creamMat);
      leg.position.y = -0.13;
      hip.add(leg);
      const paw = solid(new THREE.SphereGeometry(0.13, 12, 10), whiteMat);
      paw.scale.set(1, 0.6, 1.25);
      paw.position.set(0, -0.25, 0.03);
      hip.add(paw);
      core.add(hip);
      this.legs.push(hip);
    }

    // Big head.
    this.head = new THREE.Group();
    this.head.position.set(0, 0.36, 0.46);
    core.add(this.head);
    this.skull = solid(new THREE.SphereGeometry(0.48, 22, 18), creamMat);
    this.head.add(this.skull);

    const muzzle = solid(new THREE.SphereGeometry(0.17, 16, 14), whiteMat);
    muzzle.scale.set(1.1, 0.6, 0.42);
    muzzle.position.set(0, -0.12, 0.38);
    this.head.add(muzzle);
    const nose = solid(new THREE.SphereGeometry(0.05, 10, 8), noseMat);
    nose.position.set(0, -0.05, 0.46);
    this.head.add(nose);

    for (const sx of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(sx * 0.21, 0.05, 0.38);
      const ball = solid(new THREE.SphereGeometry(0.125, 16, 14), eyeMat);
      ball.scale.set(0.85, 1.1, 0.6);
      eye.add(ball);
      const shine = solid(new THREE.SphereGeometry(0.042, 8, 8), shineMat);
      shine.position.set(sx * -0.03 + 0.03, 0.05, 0.1);
      eye.add(shine);
      this.head.add(eye);
      this.eyes.push(eye);
    }
    for (const sx of [-1, 1]) {
      const blush = solid(new THREE.SphereGeometry(0.1, 10, 8), blushMat);
      blush.scale.set(1, 0.6, 0.4);
      blush.position.set(sx * 0.32, -0.08, 0.33);
      this.head.add(blush);
    }
    for (const sx of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(sx * 0.33, 0.42, 0);
      const outer = solid(new THREE.ConeGeometry(0.2, 0.34, 5), sx === -1 ? orangeEar : creamMat);
      ear.add(outer);
      const inner = solid(new THREE.ConeGeometry(0.11, 0.22, 5), pinkMat);
      inner.position.set(0, -0.02, 0.05);
      ear.add(inner);
      ear.rotation.z = sx * -0.12;
      this.head.add(ear);
      this.ears.push(ear);
    }

    // Curly single-piece tail.
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.04, -0.46);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.0, 0.34, -0.02),
      new THREE.Vector3(0.05, 0.6, 0.14),
      new THREE.Vector3(0.09, 0.72, 0.38),
      new THREE.Vector3(0.02, 0.64, 0.58),
    ]);
    const tailMesh = solid(new THREE.TubeGeometry(tailCurve, 24, 0.055, 8, false), creamMat);
    this.tail.add(tailMesh);
    const tailTip = solid(new THREE.SphereGeometry(0.07, 10, 8), whiteMat);
    tailTip.position.copy(tailCurve.getPoint(1));
    this.tail.add(tailTip);
    core.add(this.tail);

    this.body.name = "shrine-cat";
    this.skull.name = "shrine-cat";
  }

  get position(): THREE.Vector3 {
    return this.object.position;
  }

  /** Meshes a tap can land on (body + head). */
  pickMeshes(): THREE.Object3D[] {
    return [this.body, this.skull];
  }

  isNear(playerPos: THREE.Vector3, r: number): boolean {
    const dx = this.object.position.x - playerPos.x;
    const dz = this.object.position.z - playerPos.z;
    return dx * dx + dz * dz < r * r;
  }

  update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    // Fade in.
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt * 1.5);
      for (const m of this.fadeMats) (m as THREE.Material & { opacity: number }).opacity = this.fade;
      for (const m of this.blushMats) (m as THREE.Material & { opacity: number }).opacity = this.fade * 0.5;
    }

    const pos = this.object.position;
    const dx = playerPos.x - pos.x;
    const dz = playerPos.z - pos.z;
    const dist = Math.hypot(dx, dz);

    // Breathing.
    this.body.scale.y = 0.62 * (1 + Math.sin(elapsed * 2.2) * 0.03);

    // Blink + ear twitch (skipped under reduced motion).
    let eyeScaleY = 1;
    if (!settings.reducedMotion) {
      this.blinkIn -= dt;
      if (this.blinkIn <= 0 && this.blink <= 0) { this.blink = 0.16; this.blinkIn = 2.5 + Math.random() * 3.5; }
      if (this.blink > 0) { this.blink -= dt; eyeScaleY = Math.max(0.08, Math.abs(this.blink - 0.08) / 0.08); }
      this.earTwitch -= dt;
      if (this.earTwitch <= 0) this.earTwitch = 2.5 + Math.random() * 4;
      const tw = this.earTwitch < 0.25 ? Math.sin(this.earTwitch * 40) * 0.2 : 0;
      this.ears[0].rotation.z = -0.12 + tw;
      this.ears[1].rotation.z = 0.12 - tw;
    }
    for (const e of this.eyes) e.scale.y = eyeScaleY;

    // --- State machine: movement + facing (no pose here) ---
    let walking = false;
    let rubbing = false;
    if (!settings.reducedMotion) {
      switch (this.state) {
        case "sleeping":
          if (dist < 3) this.state = "approaching";
          break;
        case "approaching": {
          this.faceTo(dx, dz);
          const stop = 0.9;
          if (dist > stop + 0.1) {
            walking = true;
            const step = Math.min(this.speed * dt, dist - stop);
            pos.x += (dx / dist) * step;
            pos.z += (dz / dist) * step;
          } else {
            this.state = "rubbing";
          }
          break;
        }
        case "rubbing":
          this.faceTo(dx, dz);
          rubbing = true;
          if (dist > 4) this.state = "returning";
          break;
        case "returning": {
          const tx = this.spot.x - pos.x;
          const tz = this.spot.z - pos.z;
          const td = Math.hypot(tx, tz);
          this.faceTo(tx, tz);
          if (td > 0.08) {
            walking = true;
            const step = Math.min(this.speed * dt, td);
            pos.x += (tx / td) * step;
            pos.z += (tz / td) * step;
          } else {
            pos.set(this.spot.x, 0, this.spot.z);
            this.state = "sleeping";
          }
          if (dist < 3) this.state = "approaching";
          break;
        }
      }
    } else if (dist < 3) {
      this.faceTo(dx, dz);
    }

    // --- Pose: resting pose while idle at the spot, else stand ---
    const resting = this.state === "sleeping";
    const tCoreX = resting ? this.rest.coreX : 0;
    const tCoreY = resting ? this.rest.coreY : 0;
    const tHeadX = resting ? this.rest.headX : rubbing ? Math.sin(elapsed * 6) * 0.1 - 0.05 : 0;
    const tTailX = resting ? this.rest.tailX : -0.3;
    const kp = settings.reducedMotion ? 1 : Math.min(1, dt * 4);
    this.pCoreX += (tCoreX - this.pCoreX) * kp;
    this.pCoreY += (tCoreY - this.pCoreY) * kp;
    this.pHeadX += (tHeadX - this.pHeadX) * kp;
    this.tailX += (tTailX - this.tailX) * kp;

    this.core.rotation.x = this.pCoreX;
    this.core.position.y = CORE_Y + this.pCoreY;
    this.head.rotation.x = this.pHeadX;
    this.object.rotation.z = rubbing && !settings.reducedMotion ? Math.sin(elapsed * 6) * 0.12 : 0;

    const sway = settings.reducedMotion ? 0 : Math.sin(elapsed * (resting ? 1.6 : 3)) * (resting ? 0.1 : 0.22);
    this.tail.rotation.x = this.tailX;
    this.tail.rotation.z = sway;

    // Legs: walk cycle when moving, else ease toward the pose fold.
    this.legSwing += ((walking ? 1 : 0) - this.legSwing) * Math.min(1, dt * 8);
    if (walking) this.movePhase += dt * 12;
    pos.y = this.legSwing * Math.abs(Math.sin(this.movePhase)) * 0.07;
    const s = Math.sin(this.movePhase) * 0.5 * this.legSwing;
    const diag = [s, -s, -s, s]; // FL, FR, BL, BR
    for (let i = 0; i < 4; i++) {
      const tLeg = resting ? this.rest.leg[i] : 0;
      this.pLeg[i] += (tLeg - this.pLeg[i]) * kp;
      this.legs[i].rotation.x = this.pLeg[i] + diag[i];
    }
  }

  private faceTo(dx: number, dz: number): void {
    if (dx * dx + dz * dz > 1e-4) this.object.rotation.y = Math.atan2(dx, dz);
  }
}

function solid(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = !settings.lowQuality;
  return m;
}

let sharedGrad: THREE.Texture | null = null;
function toonGradient(): THREE.Texture {
  if (sharedGrad) return sharedGrad;
  const data = new Uint8Array([120, 190, 255]);
  const tex = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  tex.needsUpdate = true;
  sharedGrad = tex;
  return tex;
}

/** Calico fur texture: cream base with a few soft-edged orange/black blotches. */
function makeCalicoTexture(): THREE.Texture {
  const w = 512;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fbf6ef";
  ctx.fillRect(0, 0, w, h);
  const blob = (x: number, y: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, r * 0.25, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(0.7, color);
    g.addColorStop(1, color + "00");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.7 + Math.random() * 0.5), Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  };
  const orange = "#ef9a46";
  const black = "#4a3f38";
  const clusters: [number, number, string, number][] = [
    [150, 110, orange, 2],
    [360, 120, orange, 2],
    [430, 120, black, 1],
  ];
  for (const [cx, cy, col, n] of clusters) {
    for (let i = 0; i < n; i++) {
      blob(cx + (Math.random() - 0.5) * 55, cy + (Math.random() - 0.5) * 40, 42 + Math.random() * 30, col);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

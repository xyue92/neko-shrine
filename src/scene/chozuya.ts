import * as THREE from "three";
import { PALETTE } from "../palette";
import { settings } from "../settings";

/**
 * 手水舍 (chōzuya): a small roofed pavilion over a stone water basin, with a
 * wooden ladle (柄杓) resting across it. The water surface shimmers gently and
 * can emit expanding ripples when the visitor washes.
 *
 * `basin` is the raycast target the player long-presses.
 * `washSpot` is where the character should stand to wash.
 */
export class Chozuya {
  readonly group: THREE.Group;
  readonly basin: THREE.Object3D; // the stone pool — long-press target
  readonly washSpot: THREE.Vector3;
  readonly basinCenter: THREE.Vector3;

  private readonly water: THREE.Mesh;
  private readonly ripples: THREE.Mesh[] = [];
  private readonly rippleAge: number[] = [];

  // Flowing water from the bamboo spout.
  private readonly streamTex: THREE.Texture;
  private readonly impact = { x: 0.5, z: -0.3 }; // where the stream hits (local)
  private flowTimer = 0;

  constructor(position: THREE.Vector3) {
    const g = new THREE.Group();
    g.position.copy(position);

    const stoneMat = new THREE.MeshLambertMaterial({ color: PALETTE.stone });
    const woodMat = new THREE.MeshLambertMaterial({ color: PALETTE.wood });
    const woodDarkMat = new THREE.MeshLambertMaterial({ color: PALETTE.woodDark });
    const roofMat = new THREE.MeshLambertMaterial({ color: PALETTE.vermilion });

    // --- Stone basin: a square trough on a short pedestal ---
    const pedestal = solid(new THREE.BoxGeometry(1.8, 1.0, 1.8), stoneMat);
    pedestal.position.y = 0.5;
    g.add(pedestal);

    // --- Stone basin carved as a recessed pool: a rim frame + sunken floor ---
    const darkStoneMat = new THREE.MeshLambertMaterial({ color: 0x8f8980 });
    const outer = 2.2;
    const wall = 0.34; // rim thickness
    const rimY = 1.25;
    const rimH = 0.5; // rim spans 1.0 → 1.5
    const inner = outer - 2 * wall; // ≈ 1.52 open cavity

    const pool = new THREE.Group();
    pool.name = "chozuya-basin";

    // Sunken floor at the bottom of the cavity (darker, for depth).
    const floor = solid(
      new THREE.BoxGeometry(inner + wall, 0.14, inner + wall),
      darkStoneMat
    );
    floor.position.y = rimY - rimH / 2 + 0.07;
    pool.add(floor);

    // Four rim walls forming the raised stone frame around the water.
    const fbGeo = new THREE.BoxGeometry(outer, rimH, wall);
    for (const sz of [-1, 1]) {
      const w = solid(fbGeo, stoneMat);
      w.position.set(0, rimY, sz * (outer / 2 - wall / 2));
      pool.add(w);
    }
    const lrGeo = new THREE.BoxGeometry(wall, rimH, inner);
    for (const sx of [-1, 1]) {
      const w = solid(lrGeo, stoneMat);
      w.position.set(sx * (outer / 2 - wall / 2), rimY, 0);
      pool.add(w);
    }
    g.add(pool);
    this.basin = pool;

    // --- Water surface, recessed below the rim ---
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(inner + 0.02, inner + 0.02),
      new THREE.MeshLambertMaterial({
        color: 0x8fc7e0,
        transparent: true,
        opacity: 0.85,
      })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 1.36; // sits inside the pool, below the rim top (1.5)
    g.add(water);
    this.water = water;

    // --- Bamboo spout (樋) pouring a thin stream into the basin ---
    const bambooMat = new THREE.MeshLambertMaterial({ color: 0x9cbf6a });
    const spout = solid(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 8), bambooMat);
    spout.rotation.z = Math.PI / 2 + 0.18; // lie along X, open end dipping down
    spout.position.set(this.impact.x - 0.45, 2.2, this.impact.z);
    g.add(spout);
    const spoutPost = solid(
      new THREE.CylinderGeometry(0.06, 0.07, 1.1, 6),
      bambooMat
    );
    spoutPost.position.set(this.impact.x - 1.0, 1.75, this.impact.z);
    g.add(spoutPost);

    // The falling water: a thin plane with a scrolling streak texture.
    this.streamTex = makeStreamTexture();
    const stream = new THREE.Mesh(
      new THREE.PlaneGeometry(0.1, 0.74),
      new THREE.MeshBasicMaterial({
        map: this.streamTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    stream.position.set(this.impact.x, 1.74, this.impact.z + 0.02);
    g.add(stream);

    // --- Wooden ladle (柄杓): a little cup + a long handle resting on the rim ---
    const ladle = new THREE.Group();
    const cup = solid(new THREE.CylinderGeometry(0.16, 0.16, 0.18, 10), woodMat);
    cup.position.set(-0.6, 0, 0);
    ladle.add(cup);
    const handle = solid(new THREE.BoxGeometry(1.4, 0.06, 0.08), woodDarkMat);
    handle.position.set(0.1, 0.02, 0);
    ladle.add(handle);
    ladle.position.set(0.2, 1.48, 0.6);
    ladle.rotation.y = 0.3;
    g.add(ladle);

    // --- Roof pavilion: 4 posts + a gabled red roof ---
    const postGeo = new THREE.BoxGeometry(0.22, 3.4, 0.22);
    for (const [px, pz] of [
      [-1.5, -1.5],
      [1.5, -1.5],
      [-1.5, 1.5],
      [1.5, 1.5],
    ]) {
      const post = solid(postGeo, woodDarkMat);
      post.position.set(px, 1.7, pz);
      g.add(post);
    }
    // Simple pyramid roof from a 4-sided cone.
    const roof = solid(new THREE.ConeGeometry(2.9, 1.3, 4), roofMat);
    roof.position.y = 4.1;
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
    const ridge = solid(new THREE.BoxGeometry(0.4, 0.4, 0.4), woodDarkMat);
    ridge.position.y = 4.75;
    g.add(ridge);

    this.group = g;
    this.basinCenter = position.clone().add(new THREE.Vector3(0, 1.41, 0));
    // Stand just outside the pavilion, toward the path (+Z side here).
    this.washSpot = position.clone().add(new THREE.Vector3(0, 0, 2.3));
  }

  /** Emit an expanding ripple ring on the water surface at a local offset. */
  triggerRipple(dx = 0, dz = 0): void {
    if (settings.reducedMotion) return;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.14, 20),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(dx, this.water.position.y + 0.002, dz);
    this.group.add(ring);
    this.ripples.push(ring);
    this.rippleAge.push(0);
  }

  update(dt: number, elapsed: number): void {
    // Gentle shimmer of the water plane.
    if (!settings.reducedMotion) {
      this.water.position.y = 1.36 + Math.sin(elapsed * 2) * 0.008;
    }

    // Flowing water: scroll the stream texture + keep ripples at the impact.
    if (!settings.reducedMotion) {
      this.streamTex.offset.y = (this.streamTex.offset.y - dt * 2.2) % 1;
      this.flowTimer -= dt;
      if (this.flowTimer <= 0) {
        this.triggerRipple(this.impact.x, this.impact.z);
        this.flowTimer = 0.5;
      }
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.rippleAge[i] += dt;
      const age = this.rippleAge[i];
      const ring = this.ripples[i];
      const s = 1 + age * 6;
      ring.scale.setScalar(s);
      (ring.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0,
        0.7 - age * 0.9
      );
      if (age > 0.9) {
        this.group.remove(ring);
        ring.geometry.dispose();
        (ring.material as THREE.Material).dispose();
        this.ripples.splice(i, 1);
        this.rippleAge.splice(i, 1);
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

/** Vertical water streaks for the falling stream; wraps so it can scroll. */
function makeStreamTexture(): THREE.Texture {
  const w = 16;
  const h = 64;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, "rgba(220,240,255,0)");
  grad.addColorStop(0.5, "rgba(240,250,255,0.95)");
  grad.addColorStop(1, "rgba(220,240,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(w * 0.3, 0, w * 0.4, h);
  // A few brighter droplets for a sense of motion.
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  for (let i = 0; i < 6; i++) {
    const y = Math.random() * h;
    ctx.fillRect(w * 0.42, y, w * 0.16, 4 + Math.random() * 5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  return tex;
}

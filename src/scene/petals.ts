import * as THREE from "three";
import { PALETTE } from "../palette";
import { settings } from "../settings";

/**
 * Slowly falling sakura petals as GPU points. Each petal drifts down,
 * sways sideways, and wraps back to the top when it hits the ground.
 *
 * Respects reduced-motion (freezes drift) and low-quality (fewer petals).
 */
export class Petals {
  readonly object: THREE.Points;
  private readonly count: number;
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array; // per-petal fall speed + sway phase
  private readonly area = { x: 60, y: 28, z: 100 };

  constructor() {
    this.count = settings.lowQuality ? 180 : 520;
    this.positions = new Float32Array(this.count * 3);
    this.velocities = new Float32Array(this.count * 2);

    for (let i = 0; i < this.count; i++) {
      this.resetPetal(i, true);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));

    const material = new THREE.PointsMaterial({
      color: PALETTE.sakura,
      size: 0.55,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      map: makePetalTexture(),
      alphaTest: 0.2,
    });

    this.object = new THREE.Points(geo, material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 2;
  }

  private resetPetal(i: number, randomY: boolean): void {
    const p = i * 3;
    this.positions[p] = (Math.random() - 0.5) * this.area.x;
    this.positions[p + 1] = randomY
      ? Math.random() * this.area.y
      : this.area.y;
    this.positions[p + 2] = (Math.random() - 0.5) * this.area.z - 30;

    const v = i * 2;
    this.velocities[v] = 1.2 + Math.random() * 1.6; // fall speed
    this.velocities[v + 1] = Math.random() * Math.PI * 2; // sway phase
  }

  update(dt: number, elapsed: number): void {
    // Reduced motion: hold petals still (they stay as soft scenery).
    if (settings.reducedMotion) return;

    const pos = this.positions;
    for (let i = 0; i < this.count; i++) {
      const p = i * 3;
      const v = i * 2;
      pos[p + 1] -= this.velocities[v] * dt;
      pos[p] += Math.sin(elapsed * 0.8 + this.velocities[v + 1]) * dt * 0.6;

      if (pos[p + 1] < 0) {
        this.resetPetal(i, false);
      }
    }
    (this.object.geometry.getAttribute("position") as THREE.BufferAttribute)
      .needsUpdate = true;
  }
}

/** A tiny soft round petal sprite drawn to a canvas, used as the point map. */
function makePetalTexture(): THREE.Texture {
  const size = 32;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  // Petal-ish teardrop: a soft radial blob.
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    1,
    size / 2,
    size / 2,
    size / 2
  );
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.4, "rgba(247,200,208,0.95)");
  grad.addColorStop(1, "rgba(247,200,208,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(size / 2, size / 2, size / 2.6, size / 2, 0.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

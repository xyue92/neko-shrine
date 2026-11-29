import * as THREE from "three";
import { PALETTE } from "../palette";
import { settings } from "../settings";

interface Bit {
  sprite: THREE.Sprite;
  from: THREE.Vector3;
  to: THREE.Vector3;
  age: number;
  life: number;
}

/**
 * A small one-shot "petals gather" effect: a ring of pink petals spirals in
 * toward a point (the newly hung plaque) and fades. Skipped under reduced
 * motion. Kept in the scene permanently; it only shows while bits are alive.
 */
export class PetalGather {
  readonly group = new THREE.Group();
  private readonly bits: Bit[] = [];
  private readonly material: THREE.SpriteMaterial;

  constructor() {
    this.material = new THREE.SpriteMaterial({
      map: makeSoftPetal(),
      color: PALETTE.sakura,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
  }

  gather(center: THREE.Vector3): void {
    if (settings.reducedMotion) return;
    const n = settings.lowQuality ? 10 : 18;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const r = 1.6 + Math.random() * 1.0;
      const from = new THREE.Vector3(
        center.x + Math.cos(a) * r,
        center.y + (Math.random() - 0.3) * 1.6,
        center.z + Math.sin(a) * r * 0.5 + 0.3
      );
      const sprite = new THREE.Sprite(this.material.clone());
      const s = 0.22 + Math.random() * 0.12;
      sprite.scale.setScalar(s);
      sprite.position.copy(from);
      this.group.add(sprite);
      this.bits.push({
        sprite,
        from,
        to: center.clone(),
        age: 0,
        life: 0.9 + Math.random() * 0.4,
      });
    }
  }

  update(dt: number): void {
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.age += dt;
      const t = b.age / b.life;
      if (t >= 1) {
        this.group.remove(b.sprite);
        (b.sprite.material as THREE.SpriteMaterial).dispose();
        this.bits.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3); // ease-out toward center
      b.sprite.position.lerpVectors(b.from, b.to, ease);
      (b.sprite.material as THREE.SpriteMaterial).opacity = 0.95 * (1 - t);
    }
  }
}

function makeSoftPetal(): THREE.Texture {
  const s = 32;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.5, "rgba(247,200,208,0.9)");
  g.addColorStop(1, "rgba(247,200,208,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(s / 2, s / 2, s / 2.8, s / 2, 0.5, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

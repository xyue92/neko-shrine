import * as THREE from "three";
import { PALETTE } from "../palette";
import { settings } from "../settings";

interface Lantern {
  lamp: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  target: number; // target emissive intensity
  current: number;
}

/**
 * A row of stone path lanterns (灯籠) down both sides of the 参道.
 * They start dark; `lightUp()` turns them on one by one, front to back,
 * to guide the visitor deeper after washing.
 */
export class Lanterns {
  readonly group = new THREE.Group();
  private readonly lanterns: Lantern[] = [];

  constructor() {
    const stoneMat = new THREE.MeshLambertMaterial({ color: PALETTE.stone });
    // Pairs stepping down the path (toward -Z).
    for (let i = 0; i < 6; i++) {
      const z = -6 - i * 8;
      for (const side of [-1, 1]) {
        this.group.add(this.makeLantern(side * 2.7, z, stoneMat));
      }
    }
  }

  private makeLantern(
    x: number,
    z: number,
    stoneMat: THREE.Material
  ): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const base = mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.5, 6), stoneMat);
    base.position.y = 0.25;
    g.add(base);
    const post = mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.3, 6), stoneMat);
    post.position.y = 1.15;
    g.add(post);

    // The light chamber — emissive so it "glows" without a real PointLight.
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff1cf,
      emissive: 0xffb84d,
      emissiveIntensity: 0,
      roughness: 0.6,
    });
    const lamp = mesh(new THREE.BoxGeometry(0.55, 0.6, 0.55), lampMat);
    lamp.position.y = 2.1;
    g.add(lamp);

    const cap = mesh(new THREE.ConeGeometry(0.5, 0.35, 4), stoneMat);
    cap.position.y = 2.55;
    cap.rotation.y = Math.PI / 4;
    g.add(cap);

    this.lanterns.push({ lamp, mat: lampMat, target: 0, current: 0 });
    return g;
  }

  /** Light every lantern in sequence, nearest first. */
  lightUp(): void {
    this.lanterns.forEach((lan, i) => {
      // Lanterns are pushed in pairs; divide by 2 so a pair lights together.
      const delay = settings.reducedMotion ? 0 : Math.floor(i / 2) * 320;
      window.setTimeout(() => {
        lan.target = 1.4;
      }, delay);
    });
  }

  get allLit(): boolean {
    return this.lanterns.every((l) => l.current > 1.2);
  }

  update(dt: number): void {
    for (const lan of this.lanterns) {
      if (Math.abs(lan.current - lan.target) < 0.01) continue;
      // Ease toward target; snap when reduced motion.
      lan.current = settings.reducedMotion
        ? lan.target
        : lan.current + (lan.target - lan.current) * Math.min(1, dt * 5);
      lan.mat.emissiveIntensity = lan.current;
    }
  }
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = !settings.lowQuality;
  return m;
}

import * as THREE from "three";
import type { Obstacle } from "./scene/world";

/**
 * Push `pos` (mutated in place) out of any obstacle it overlaps, so a mover
 * slides along obstacles instead of walking through them. `selfR` is the
 * mover's own radius.
 */
export function resolveObstacles(
  pos: THREE.Vector3,
  obstacles: Obstacle[],
  selfR: number
): void {
  for (const o of obstacles) {
    const dx = pos.x - o.x;
    const dz = pos.z - o.z;
    const min = o.r + selfR;
    const d = Math.hypot(dx, dz);
    if (d >= min) continue;
    if (d < 1e-4) {
      pos.x += min; // exactly centred → shove to one side
    } else {
      const push = min - d;
      pos.x += (dx / d) * push;
      pos.z += (dz / d) * push;
    }
  }
}

/** Return a point that is outside every obstacle (nudged out if needed). */
export function nudgeOutside(
  x: number,
  z: number,
  obstacles: Obstacle[],
  selfR: number
): { x: number; z: number } {
  const p = new THREE.Vector3(x, 0, z);
  // A few passes so overlapping obstacles all get resolved.
  for (let i = 0; i < 4; i++) resolveObstacles(p, obstacles, selfR);
  return { x: p.x, z: p.z };
}

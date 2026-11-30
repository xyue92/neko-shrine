import * as THREE from "three";
import type { World } from "../scene/world";
import type { Character } from "../entities/character";
import { settings } from "../settings";
import { nudgeOutside } from "../collision";

interface HoldTarget {
  mesh: THREE.Object3D;
  duration: number; // seconds to hold
  onComplete: () => void;
  onProgress?: (t01: number) => void;
  onCancel?: () => void;
}

/**
 * Pointer controls, mobile-first:
 *  - a tap on the ground tells the character to walk there
 *  - a drag orbits the camera around the character (azimuth + gentle pitch)
 *  - a long-press on a registered object (e.g. the water basin) fills a timer
 *
 * A small movement threshold separates a tap from a drag so walking and
 * looking never fight each other.
 */
export class ClickMoveControls {
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();

  // Long-press ("hold") targets, checked before ground taps.
  private readonly holdTargets: HoldTarget[] = [];
  private holding: { target: HoldTarget; start: number } | null = null;

  // When locked, ground taps are ignored (e.g. during a scripted wash).
  private movementLocked = false;

  // Tap-pickable meshes (e.g. empty torii slots), checked before ground.
  private slotPicker: {
    getMeshes: () => THREE.Object3D[];
    onPick: (mesh: THREE.Object3D) => void;
  } | null = null;

  // Orbit state (spherical around the character).
  private azimuth = 0; // radians
  private pitch = 0.62; // radians above horizon
  private distance = 15;
  private readonly minPitch = 0.22;
  private readonly maxPitch = 1.25;

  // Camera push-in on a point: a timed one-shot (new plaque) OR a sticky
  // "hold" (tap a plaque to inspect it, tap away to return).
  private focusPoint: THREE.Vector3 | null = null;
  private focusTimer = 0;
  private focusDuration = 0;
  private holdActive = false;
  private holdBlend = 0;
  private readonly focusDistance = 5.5;
  private activeFocusDistance = 5.5; // distance used by the current timed focus

  // Pointer tracking.
  private pointerDown = false;
  private moved = false;
  private startX = 0;
  private startY = 0;
  private lastX = 0;
  private lastY = 0;
  private readonly tapThreshold = 8; // px

  constructor(
    private readonly world: World,
    private readonly character: Character,
    private readonly onTapGround?: (point: THREE.Vector3) => void
  ) {
    const el = world.renderer.domElement;
    el.addEventListener("pointerdown", this.onPointerDown);
    el.addEventListener("pointermove", this.onPointerMove);
    el.addEventListener("pointerup", this.onPointerUp);
    el.addEventListener("pointercancel", this.onPointerUp);
    el.addEventListener("wheel", this.onWheel, { passive: false });
  }

  /** Lock/unlock click-to-move (e.g. during a scripted wash sequence). */
  setMovementLocked(locked: boolean): void {
    this.movementLocked = locked;
  }

  /** Register tap-pickable meshes (checked before a ground move). */
  setSlotPicker(
    getMeshes: () => THREE.Object3D[],
    onPick: (mesh: THREE.Object3D) => void
  ): void {
    this.slotPicker = { getMeshes, onPick };
  }

  /**
   * Briefly frame a world point, then ease back. `distance` overrides the
   * push-in distance — pass a large value to pull back and reveal (ceremony).
   */
  focus(point: THREE.Vector3, seconds: number, distance = this.focusDistance): void {
    this.holdActive = false;
    this.holdBlend = 0;
    this.focusPoint = point.clone();
    this.focusTimer = seconds;
    this.focusDuration = seconds;
    this.activeFocusDistance = distance;
  }

  /** Push in and STAY on a point (inspect a plaque). Orbit works around it. */
  focusHold(point: THREE.Vector3): void {
    this.focusTimer = 0;
    this.focusPoint = point.clone();
    this.holdActive = true;
  }

  /** Release a held focus and ease back to following the character. */
  releaseFocus(): void {
    this.holdActive = false;
    this.focusTimer = 0;
  }

  get isFocusHeld(): boolean {
    return this.holdActive;
  }

  /** Register a long-press target (e.g. the 手水舍 basin). */
  registerHold(target: HoldTarget): void {
    this.holdTargets.push(target);
  }

  /** Remove a hold target (e.g. after washing is done, once). */
  unregisterHold(mesh: THREE.Object3D): void {
    const i = this.holdTargets.findIndex((h) => h.mesh === mesh);
    if (i >= 0) this.holdTargets.splice(i, 1);
  }

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDown = true;
    this.moved = false;
    this.startX = this.lastX = e.clientX;
    this.startY = this.lastY = e.clientY;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);

    // If the press lands on a hold target, begin filling its timer.
    const target = this.pickHoldTarget(e.clientX, e.clientY);
    if (target) {
      this.holding = { target, start: performance.now() };
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.pointerDown) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;

    const movedNow =
      Math.abs(e.clientX - this.startX) > this.tapThreshold ||
      Math.abs(e.clientY - this.startY) > this.tapThreshold;
    if (movedNow) this.moved = true;

    // Moving away cancels a hold (it's a press, not a drag).
    if (this.holding) {
      if (movedNow) this.cancelHold();
      return;
    }
    if (this.moved) {
      this.azimuth -= dx * 0.005;
      this.pitch = clamp(this.pitch - dy * 0.005, this.minPitch, this.maxPitch);
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.pointerDown) return;
    this.pointerDown = false;
    // Released before the hold completed → cancel it.
    if (this.holding) {
      this.cancelHold();
      return;
    }
    if (!this.moved) {
      this.handleTap(e.clientX, e.clientY);
    }
  };

  private cancelHold(): void {
    if (!this.holding) return;
    this.holding.target.onProgress?.(0);
    this.holding.target.onCancel?.();
    this.holding = null;
  }

  private pickHoldTarget(
    clientX: number,
    clientY: number
  ): HoldTarget | null {
    if (this.holdTargets.length === 0) return null;
    const el = this.world.renderer.domElement;
    const rect = el.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.world.camera);
    for (const h of this.holdTargets) {
      if (this.raycaster.intersectObject(h.mesh, true).length > 0) return h;
    }
    return null;
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.distance = clamp(this.distance + e.deltaY * 0.02, 7, 30);
  };

  private handleTap(clientX: number, clientY: number): void {
    if (this.movementLocked) return;
    const el = this.world.renderer.domElement;
    const rect = el.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.world.camera);

    // Pickable slots take priority over moving.
    if (this.slotPicker) {
      const meshes = this.slotPicker.getMeshes();
      if (meshes.length) {
        const pick = this.raycaster.intersectObjects(meshes, false)[0];
        if (pick) {
          this.slotPicker.onPick(pick.object);
          return;
        }
      }
    }

    const hit = this.raycaster.intersectObject(this.world.ground, false)[0];
    if (hit) {
      this.releaseFocus(); // walking away ends an inspect-zoom
      // Don't let the target sit inside a tree/pillar — snap it to clear ground.
      const safe = nudgeOutside(hit.point.x, hit.point.z, this.world.obstacles, 0.6);
      hit.point.x = safe.x;
      hit.point.z = safe.z;
      this.character.walkTo(hit.point);
      this.onTapGround?.(hit.point);
    }
  }

  /** Advance any active long-press + focus, then keep the camera orbiting. */
  update(dt = 0): void {
    if (this.holding) {
      const elapsed = (performance.now() - this.holding.start) / 1000;
      const { target } = this.holding;
      const t01 = clamp(elapsed / target.duration, 0, 1);
      target.onProgress?.(t01);
      if (t01 >= 1) {
        const done = target.onComplete;
        this.holding = null;
        target.onProgress?.(0);
        done();
      }
    }

    // Blend between the usual look-at-character orbit and a focus push-in.
    const look = this.tmpLook.set(
      this.character.position.x,
      this.character.position.y + 2,
      this.character.position.z
    );
    let dist = this.distance;

    if (this.focusPoint && !settings.reducedMotion) {
      let blend = 0;
      if (this.focusTimer > 0) {
        // Timed one-shot: ease in then back out.
        this.focusTimer -= dt;
        const progress = 1 - this.focusTimer / this.focusDuration;
        blend = Math.sin(clamp(progress, 0, 1) * Math.PI);
        if (this.focusTimer <= 0) this.focusPoint = null;
      } else {
        // Hold: ramp toward 1 while active, back to 0 on release.
        this.holdBlend = clamp(this.holdBlend + (this.holdActive ? 1 : -1) * dt * 3, 0, 1);
        const b = this.holdBlend;
        blend = b * b * (3 - 2 * b); // smoothstep
        if (!this.holdActive && this.holdBlend <= 0) this.focusPoint = null;
      }
      if (this.focusPoint) {
        const target = this.focusTimer > 0 ? this.activeFocusDistance : this.focusDistance;
        look.lerp(this.focusPoint, blend);
        dist = THREE.MathUtils.lerp(this.distance, target, blend);
      }
    }

    const cx = look.x + dist * Math.cos(this.pitch) * Math.sin(this.azimuth);
    const cy = look.y + dist * Math.sin(this.pitch);
    const cz = look.z + dist * Math.cos(this.pitch) * Math.cos(this.azimuth);
    this.world.camera.position.set(cx, cy, cz);
    this.world.camera.lookAt(look.x, look.y, look.z);
  }

  private readonly tmpLook = new THREE.Vector3();
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

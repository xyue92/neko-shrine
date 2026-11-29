import * as THREE from "three";
import { createWorld, handleResize } from "./scene/world";
import { Petals } from "./scene/petals";
import { Chozuya } from "./scene/chozuya";
import { Lanterns } from "./scene/lanterns";
import { Torii } from "./scene/torii";
import { PetalGather } from "./scene/celebrate";
import { Character } from "./entities/character";
import { ClickMoveControls } from "./controls/clickMove";
import { CHARACTER_COLORS } from "./palette";
import { createSubmitModal } from "./ui/submitModal";
import { fetchCurrentTorii, fetchPlaques } from "./api";
import { makeFakePlaques } from "./fakeData";
import type { PlaqueData } from "./scene/plaque";

const container = document.getElementById("app")!;
const hint = document.getElementById("hint")!;
const progressEl = document.getElementById("progress")!;
const progressFill = progressEl.querySelector<SVGCircleElement>(".fill")!;
const PROGRESS_CIRC = 251.3;

const world = createWorld(container);

const petals = new Petals();
world.scene.add(petals.object);

const chozuya = new Chozuya(new THREE.Vector3(5.5, 0, 2));
world.scene.add(chozuya.group);

const lanterns = new Lanterns();
world.scene.add(lanterns.group);

const petalGather = new PetalGather();
world.scene.add(petalGather.group);

// Current torii — populated from the backend (falls back to local data).
const TORII_Z = -30;
let torii = new Torii(1, new THREE.Vector3(0, 0, TORII_Z));
world.scene.add(torii.group);

const character = new Character(0);
character.object.position.set(0, 0, 6);
world.scene.add(character.object);

const npcs: Character[] = [];
for (const [i, spot] of ([[-4, 4], [8, 5], [-2, -4]] as const).entries()) {
  const npc = new Character((i + 1) % CHARACTER_COLORS.length);
  npc.enableIdle = true;
  npc.object.position.set(spot[0], 0, spot[1]);
  npc.object.rotation.y = Math.random() * Math.PI * 2;
  world.scene.add(npc.object);
  npcs.push(npc);
}

const marker = makeMarker();
world.scene.add(marker);
let markerAge = 0;

const submitModal = createSubmitModal();

const controls = new ClickMoveControls(world, character, (point) => {
  marker.position.set(point.x, 0.03, point.z);
  marker.visible = true;
  markerAge = 0;
  hint.classList.remove("show");
});

// Tapping an empty slot opens the submit form; tapping a hung plaque zooms in.
controls.setSlotPicker(
  () => (submitModal.isOpen ? [] : [...torii.emptyMeshes(), ...torii.plaqueMeshes()]),
  (mesh) => {
    // Existing plaque → push the camera in so it's readable.
    const plaqueSlot = torii.plaqueSlotOfMesh(mesh);
    if (plaqueSlot !== undefined) {
      controls.focusHold(torii.slotWorldPosition(plaqueSlot));
      return;
    }

    const slot = torii.slotOfMesh(mesh);
    if (slot === undefined) return;
    controls.releaseFocus();
    submitModal.open(torii.idx, slot, (result) => {
      // Hang the new plaque, push the camera in, gather petals.
      const data: PlaqueData = {
        slot: result.slot,
        petName: result.plaque.petName,
        ownerName: result.plaque.ownerName,
        status: result.plaque.status,
      };
      // If the server put it on a different torii (this one just filled),
      // only render here when it belongs to this gate.
      if (result.toriiIdx === torii.idx) {
        torii.addPlaque(data);
        const pos = torii.slotWorldPosition(result.slot);
        controls.focus(pos, 2.2);
        petalGather.gather(pos);
      }
    });
  }
);

// --- Load torii data from the backend -----------------------------------
async function loadTorii(): Promise<void> {
  try {
    const current = await fetchCurrentTorii();
    const { plaques } = await fetchPlaques(current.torii.idx);
    rebuildTorii(current.torii.idx, plaques);
  } catch {
    // Backend not running → keep the scene usable with local sample data.
    console.warn("[neko] backend unavailable, using local sample plaques");
    rebuildTorii(1, makeFakePlaques());
  }
}

function rebuildTorii(idx: number, plaques: PlaqueData[]): void {
  world.scene.remove(torii.group);
  torii = new Torii(idx, new THREE.Vector3(0, 0, TORII_Z));
  torii.fill(plaques);
  world.scene.add(torii.group);
}
void loadTorii();

// --- 净手 (wash) flow ----------------------------------------------------
let washed = false;
let washActive = false;

controls.registerHold({
  mesh: chozuya.basin,
  duration: 3,
  onProgress: (t) => {
    if (t <= 0) {
      progressEl.classList.remove("show");
      progressFill.style.strokeDashoffset = String(PROGRESS_CIRC);
    } else {
      progressEl.classList.add("show");
      progressFill.style.strokeDashoffset = String(PROGRESS_CIRC * (1 - t));
    }
  },
  onCancel: () => progressEl.classList.remove("show"),
  onComplete: () => {
    progressEl.classList.remove("show");
    if (washActive || washed) return;
    washActive = true;
    controls.setMovementLocked(true);
    controls.unregisterHold(chozuya.basin);
    hint.classList.remove("show");
    character.walkTo(chozuya.washSpot, () => {
      character.faceToward(chozuya.basinCenter);
      let rippleTimer = 0;
      const rippleHandle = window.setInterval(() => {
        chozuya.triggerRipple();
        if (++rippleTimer >= 4) window.clearInterval(rippleHandle);
      }, 450);
      character.playWash(() => {
        washed = true;
        washActive = false;
        controls.setMovementLocked(false);
        lanterns.lightUp();
        showHint("净手完成 · 沿参道往里走，给猫咪挂一块名牌吧", 6000);
      });
    });
  },
});

// --- HUD hint helper -----------------------------------------------------
let hintTimer = 0;
function showHint(text: string, ms: number): void {
  hint.textContent = text;
  hint.classList.add("show");
  window.clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => hint.classList.remove("show"), ms);
}
setTimeout(() => showHint("长按水池 3 秒，净手", 5000), 800);

window.addEventListener("resize", () => handleResize(world, container));

// --- Render loop ---------------------------------------------------------
const clock = new THREE.Clock();

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  petals.update(dt, elapsed);
  chozuya.update(dt, elapsed);
  lanterns.update(dt);
  torii.update(elapsed, character.position, dt);
  petalGather.update(dt);
  character.update(dt, elapsed);
  for (const npc of npcs) npc.update(dt, elapsed);
  controls.update(dt);

  if (marker.visible) {
    markerAge += dt;
    const s = 1 + Math.sin(markerAge * 8) * 0.12;
    marker.scale.setScalar(s);
    (marker.material as THREE.MeshBasicMaterial).opacity = Math.max(
      0,
      0.8 - markerAge * 0.5
    );
    if (markerAge > 1.6 || (!character.isMoving && markerAge > 0.4)) {
      marker.visible = false;
    }
  }

  world.renderer.render(world.scene, world.camera);
  requestAnimationFrame(tick);
}
tick();

function makeMarker(): THREE.Mesh {
  const geo = new THREE.RingGeometry(0.5, 0.75, 24);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  return m;
}

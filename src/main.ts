import * as THREE from "three";
import { createWorld, handleResize } from "./scene/world";
import { Petals } from "./scene/petals";
import { Chozuya } from "./scene/chozuya";
import { Lanterns } from "./scene/lanterns";
import { Torii } from "./scene/torii";
import { PetalGather } from "./scene/celebrate";
import { Character } from "./entities/character";
import { Cat } from "./entities/cat";
import { todaysSpot } from "./catSpots";
import { resolveObstacles, nudgeOutside } from "./collision";
import { randomCatPhrase } from "./catPhrases";
import { dayStr } from "./day";
import { ClickMoveControls } from "./controls/clickMove";
import { CHARACTER_COLORS } from "./palette";
import { createSubmitModal } from "./ui/submitModal";
import { createCoatPicker } from "./ui/coatPicker";
import { createPlaqueCard } from "./ui/plaqueCard";
import { createCeremonyCard, completedTitle } from "./ui/ceremonyCard";
import {
  fetchCurrentTorii,
  fetchPlaques,
  patchCoat,
  ringBell,
  fetchMyBells,
  fetchMyToriiStatus,
  fetchTorii,
  postEvent,
} from "./api";
import { makeFakePlaques } from "./fakeData";
import {
  loadMyPlaques,
  sessionId,
  ceremonySeen,
  markCeremonySeen,
} from "./storage";
import { isMuted, toggleMute, playBell, playMeow } from "./bellSound";
import { awardPaw, loadPaws } from "./storage";
import { settings } from "./settings";
import { t, getLang, setLang, LANGS, applyStaticI18n, onLangChange } from "./i18n";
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

// Static obstacle footprints so the character/cat don't walk through things
// (trees are already registered in world.obstacles).
world.obstacles.push({ x: 5.5, z: 2, r: 1.9 }); // 手水舍
world.obstacles.push({ x: -3.2, z: TORII_Z, r: 0.7 }, { x: 3.2, z: TORII_Z, r: 0.7 }); // torii pillars
for (let i = 0; i < 6; i++) {
  const z = -6 - i * 8; // lantern pairs (mirror of Lanterns)
  world.obstacles.push({ x: -2.7, z, r: 0.45 }, { x: 2.7, z, r: 0.45 });
}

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

// The shrine cat — same spot for everyone today (date-seeded), nudged clear of
// any tree/obstacle so it never sits inside one.
const rawSpot = todaysSpot();
const safeSpot = nudgeOutside(rawSpot.x, rawSpot.z, world.obstacles, 0.5);
const cat = new Cat({ ...rawSpot, x: safeSpot.x, z: safeSpot.z });
world.scene.add(cat.object);

const marker = makeMarker();
world.scene.add(marker);
let markerAge = 0;

const submitModal = createSubmitModal();
const coatPicker = createCoatPicker();
const plaqueCard = createPlaqueCard();
const ceremonyCard = createCeremonyCard();
const muteToggle = document.getElementById("mute-toggle") as HTMLButtonElement;

function isOwnPlaque(id: string): boolean {
  return loadMyPlaques().some((p) => p.id === id);
}

/** Open the coat picker for one of my own 'unknown' plaques. */
function openCoatEditFor(slot: number): void {
  const data = torii.plaqueDataAt(slot);
  const mine = data?.id ? loadMyPlaques().find((p) => p.id === data.id) : undefined;
  if (!data || !mine) return;
  coatPicker.open(data.coat, async (coat) => {
    await patchCoat(mine.id, mine.deleteCode, coat);
    torii.updatePlaqueCoat(slot, coat);
  });
}

/** Tapping a hung plaque opens its detail card (+ 摇铃 for others' plaques). */
function openPlaqueCard(slot: number): void {
  const data = torii.plaqueDataAt(slot);
  if (!data) return;
  const own = !!data.id && isOwnPlaque(data.id);
  const canRing = !own && !!data.id;
  const canEditCoat = own && data.coat === "unknown";
  plaqueCard.open({
    data,
    toriiIdx: torii.idx,
    onBell: canRing
      ? async () => {
          const res = await ringBell(data.id!, sessionId());
          if (!res.already) {
            playBell();
            if (!settings.reducedMotion) petalGather.gather(torii.slotWorldPosition(slot));
          }
          return res;
        }
      : undefined,
    onCoatEdit: canEditCoat ? () => openCoatEditFor(slot) : undefined,
  });
}

function refreshMuteButton(): void {
  const muted = isMuted();
  muteToggle.textContent = muted ? "🔕" : "🔔";
  muteToggle.setAttribute("aria-pressed", String(muted));
}
muteToggle.addEventListener("click", () => {
  toggleMute();
  refreshMuteButton();
});
refreshMuteButton();

// --- Language selector ---------------------------------------------------
const langSelect = document.getElementById("lang-select") as HTMLSelectElement;
for (const { key, label } of LANGS) {
  const opt = document.createElement("option");
  opt.value = key;
  opt.textContent = label;
  if (key === getLang()) opt.selected = true;
  langSelect.appendChild(opt);
}
langSelect.addEventListener("change", () => setLang(langSelect.value as typeof LANGS[number]["key"]));

// --- Find-the-cat: found card, paw book, hint button ---------------------
const foundModal = document.getElementById("found-modal") as HTMLDivElement;
const foundPhrase = document.getElementById("found-phrase") as HTMLParagraphElement;
const foundPaw = document.getElementById("found-paw") as HTMLParagraphElement;
const pawCountEl = document.getElementById("paw-count") as HTMLSpanElement;
const hintBtn = document.getElementById("hint-btn") as HTMLButtonElement;
const pawBtn = document.getElementById("paw-btn") as HTMLButtonElement;

const foundOpen = () => !foundModal.hidden;
function refreshPawCount(): void {
  pawCountEl.textContent = String(loadPaws().length);
}
refreshPawCount();

function foundTheCat(): void {
  if (foundOpen()) return;
  const { awarded, count } = awardPaw(dayStr());
  foundPhrase.textContent = randomCatPhrase();
  foundPaw.textContent = awarded ? t("cat.newPaw") : "";
  pawCountEl.textContent = String(count);
  foundModal.hidden = false;
  playMeow(0.85);
  if (!settings.reducedMotion) {
    petalGather.gather(cat.position.clone().add(new THREE.Vector3(0, 0.6, 0)));
  }
  if (awarded) void postEvent("cat_found", sessionId()); // first find of the day
  setTimeout(() => (document.getElementById("found-close-btn") as HTMLButtonElement).focus(), 30);
}

document.getElementById("found-close-btn")!.addEventListener("click", () => (foundModal.hidden = true));
foundModal.querySelector("[data-found-close]")?.addEventListener("click", () => (foundModal.hidden = true));
foundModal.addEventListener("keydown", (e) => {
  if (e.key === "Escape") foundModal.hidden = true;
});

pawBtn.addEventListener("click", () => {
  showHint(t("cat.pawsCount", { n: loadPaws().length }), 3000);
});

let hintCooldownUntil = 0;
hintBtn.addEventListener("click", () => {
  const now = Date.now();
  if (now < hintCooldownUntil) {
    showHint(t("cat.hintCooldown"), 3000);
    return;
  }
  showHint(t("hint.catAt", { place: t(cat.place) }), 5000);
  hintCooldownUntil = now + 120_000; // 2-minute cooldown
  void postEvent("cat_hint_used", sessionId());
});

applyStaticI18n(); // translate all static DOM to the saved/initial language

const controls = new ClickMoveControls(world, character, (point) => {
  marker.position.set(point.x, 0.03, point.z);
  marker.visible = true;
  markerAge = 0;
  hint.classList.remove("show");
});

// Tapping an empty slot opens the submit form; tapping a hung plaque zooms in.
controls.setSlotPicker(
  () =>
    submitModal.isOpen || plaqueCard.isOpen || ceremonyCard.isOpen || foundOpen()
      ? []
      : [...cat.pickMeshes(), ...torii.emptyMeshes(), ...torii.plaqueMeshes()],
  (mesh) => {
    // The shrine cat → pet it if close, otherwise walk over.
    if (cat.pickMeshes().includes(mesh)) {
      if (cat.isNear(character.position, 1.5)) foundTheCat();
      else character.walkTo(cat.position);
      return;
    }

    // Existing plaque → zoom in and open its detail card.
    const plaqueSlot = torii.plaqueSlotOfMesh(mesh);
    if (plaqueSlot !== undefined) {
      controls.focusHold(torii.slotWorldPosition(plaqueSlot));
      openPlaqueCard(plaqueSlot);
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
        coat: result.plaque.coat,
        id: result.plaque.id,
      };
      // If the server put it on a different torii (this one just filled),
      // only render here when it belongs to this gate.
      if (result.toriiIdx === torii.idx) {
        torii.addPlaque(data);
        const pos = torii.slotWorldPosition(result.slot);
        if (result.completed) {
          runCompletionCeremony(result.toriiIdx, result.blessingText ?? "");
        } else {
          torii.setMeta({ filled: torii.occupiedCount() });
          controls.focus(pos, 2.2);
          petalGather.gather(pos);
        }
      }
    });
  }
);

// --- Load torii data from the backend -----------------------------------
async function loadTorii(): Promise<void> {
  try {
    const current = await fetchCurrentTorii();
    const { plaques } = await fetchPlaques(current.torii.idx);
    rebuildTorii(current.torii.idx, plaques, current.occupiedSlots);
    torii.setMeta({ filled: current.torii.filled, status: current.torii.status });
  } catch {
    // Backend not running → keep the scene usable with local sample data.
    console.warn("[neko] backend unavailable, using local sample plaques");
    const fake = makeFakePlaques();
    rebuildTorii(1, fake, fake.map((p) => p.slot));
    torii.setMeta({ filled: fake.length, status: "open" });
  }
}

function rebuildTorii(idx: number, plaques: PlaqueData[], occupiedSlots: number[]): void {
  world.scene.remove(torii.group);
  torii = new Torii(idx, new THREE.Vector3(0, 0, TORII_Z));
  torii.fill(plaques, occupiedSlots);
  world.scene.add(torii.group);
}
void loadTorii();

// --- Entry card: welcome newcomers; show bell counts to returning owners -
let entryMode: "welcome" | "owner" | null = null;
let ownerBest: { name: string; today: number; yesterday: number } | null = null;

function renderEntryCard(): void {
  const card = document.getElementById("owner-card")!;
  const textEl = document.getElementById("owner-card-text")!;
  if (card.hidden || !entryMode) return;
  if (entryMode === "welcome") {
    textEl.textContent = t("welcome.greeting");
  } else if (ownerBest && ownerBest.today > 0) {
    textEl.textContent = t("owner.today", { name: ownerBest.name, n: ownerBest.today });
  } else if (ownerBest && ownerBest.yesterday > 0) {
    textEl.textContent = t("owner.yesterday", { name: ownerBest.name, n: ownerBest.yesterday });
  } else {
    textEl.textContent = t("owner.quiet"); // never a negative "nobody came" line
  }
}

async function showEntryCard(): Promise<void> {
  const card = document.getElementById("owner-card")!;
  document
    .getElementById("owner-card-close")!
    .addEventListener("click", () => (card.hidden = true));

  const mine = loadMyPlaques();
  if (mine.length === 0) {
    // New visitor with no plaques → a gentle welcome instead.
    entryMode = "welcome";
    card.hidden = false;
    renderEntryCard();
    return;
  }

  // Returning owner → show how many bells their cat has received.
  entryMode = "owner";
  try {
    const bells = await fetchMyBells(
      mine.map((p) => ({ id: p.id, deleteCode: p.deleteCode })),
      sessionId()
    );
    const byId = new Map(bells.map((b) => [b.id, b]));
    for (const p of mine) {
      const b = byId.get(p.id);
      if (!b) continue;
      if (!ownerBest || b.today + b.yesterday > ownerBest.today + ownerBest.yesterday) {
        ownerBest = { name: p.petName, today: b.today, yesterday: b.yesterday };
      }
    }
  } catch {
    /* backend down — still show the quiet "its plaque is here" line */
  }
  card.hidden = false;
  renderEntryCard();
}
void showEntryCard();
onLangChange(() => {
  renderEntryCard();
  torii.updatePlacard();
});

// --- Completion ceremony (the 50th plaque fills the gate) ----------------
function runCompletionCeremony(toriiIdx: number, blessing: string): void {
  const completedAt = new Date().toISOString();
  controls.setMovementLocked(true);
  // Pull the camera back to reveal the whole gate (~7s), skipped if reduced-motion.
  if (!settings.reducedMotion) controls.focus(torii.center(), 7, 26);
  torii.startCeremony(
    { blessingText: blessing, completedAt, filled: 50 },
    (i) => {
      if (i % 7 === 0) playBell(); // a soft bell every few boards
    },
    () => {
      if (!settings.reducedMotion) petalGather.gather(torii.center());
      controls.setMovementLocked(false);
      ceremonyCard.open({
        toriiIdx,
        blessing,
        date: completedAt,
        title: completedTitle(toriiIdx),
      });
      markCeremonySeen(toriiIdx);
      // Move on to the fresh current torii so the visitor can keep exploring.
      setTimeout(() => void loadTorii(), 1200);
    }
  );
}

// --- Returning owner: notify if your gate completed since last visit -----
async function checkReturningCeremony(): Promise<void> {
  const mine = loadMyPlaques();
  if (mine.length === 0) return;
  try {
    const statuses = await fetchMyToriiStatus(mine.map((p) => ({ id: p.id })));
    const done = statuses.find((s) => s.status === "completed" && !ceremonySeen(s.toriiIdx));
    if (!done) return;
    const info = await fetchTorii(done.toriiIdx);
    ceremonyCard.open({
      toriiIdx: done.toriiIdx,
      blessing: info.blessingText ?? "",
      date: info.completedAt ?? new Date().toISOString(),
      title: t("ceremony.returning", { n: done.toriiIdx }),
    });
    markCeremonySeen(done.toriiIdx);
  } catch {
    /* backend down — skip */
  }
}
void checkReturningCeremony();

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
        showHint(t("hint.washDone"), 6000);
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
// The wash hint appears only when the visitor walks near the 手水舍 (see tick).
let washHintShown = false;
let meowTimer = 3; // seconds until the next proximity meow check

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
  resolveObstacles(character.position, world.obstacles, 0.6); // keep off trees etc.
  for (const npc of npcs) npc.update(dt, elapsed);
  cat.update(dt, elapsed, character.position);
  resolveObstacles(cat.position, world.obstacles, 0.4);
  controls.update(dt);

  // A soft, closer-is-louder meow when the visitor is within ~15m of the cat.
  meowTimer -= dt;
  if (meowTimer <= 0) {
    meowTimer = 3.5 + Math.random() * 2;
    const d = Math.hypot(
      character.position.x - cat.position.x,
      character.position.z - cat.position.z
    );
    if (d < 15 && !isMuted()) {
      playMeow(THREE.MathUtils.clamp((15 - d) / 15, 0.12, 1) * 0.7);
    }
  }

  // Show the wash hint once, when the visitor first comes near the 手水舍.
  if (!washed && !washHintShown && !washActive) {
    const dx = character.position.x - chozuya.basinCenter.x;
    const dz = character.position.z - chozuya.basinCenter.z;
    if (dx * dx + dz * dz < 36) {
      showHint(t("hint.wash"), 5000);
      washHintShown = true;
    }
  }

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

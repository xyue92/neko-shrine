import * as THREE from "three";
import { PALETTE } from "../palette";
import { settings } from "../settings";

/** A circular no-go footprint on the ground (trees, pillars, buildings…). */
export interface Obstacle {
  x: number;
  z: number;
  r: number;
}

export interface World {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  ground: THREE.Mesh; // flat raycast target for click-to-move
  obstacles: Obstacle[]; // things the character / cat shouldn't walk through
}

/**
 * Builds the renderer, scene, camera, lights, sky and ground.
 * Mobile-first: capped device pixel ratio, shadows only on higher quality.
 */
export function createWorld(container: HTMLElement): World {
  const renderer = new THREE.WebGLRenderer({
    antialias: !settings.lowQuality,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = !settings.lowQuality;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.sky);
  // Soft distance haze — pushed back so the wider grounds stay visible.
  scene.fog = new THREE.Fog(PALETTE.skyHigh, 60, 170);

  const camera = new THREE.PerspectiveCamera(
    55,
    container.clientWidth / container.clientHeight,
    0.1,
    400
  );
  camera.position.set(0, 9, 14);
  camera.lookAt(0, 1.5, 0);

  // --- Lights ---
  const hemi = new THREE.HemisphereLight(PALETTE.skyHigh, PALETTE.ground, 0.9);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff4e0, 1.1);
  sun.position.set(18, 30, 12);
  if (!settings.lowQuality) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const d = 40;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 90;
    sun.shadow.bias = -0.0005;
  }
  scene.add(sun);

  // --- Ground (grass) ---
  const groundGeo = new THREE.PlaneGeometry(360, 360);
  const groundMat = new THREE.MeshLambertMaterial({ color: PALETTE.ground });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = !settings.lowQuality;
  ground.name = "ground";
  scene.add(ground);

  const pathMat = new THREE.MeshLambertMaterial({ color: PALETTE.groundPath });

  // --- Entrance plaza: a wide paved court holding the 手水舍 + rock garden ---
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(40, 28), pathMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(-6, 0.015, -3);
  plaza.receiveShadow = !settings.lowQuality;
  scene.add(plaza);

  // --- Stone path (参道) running from the plaza toward the torii (-Z) ---
  const path = new THREE.Mesh(new THREE.PlaneGeometry(5, 120), pathMat);
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.02, -55);
  path.receiveShadow = !settings.lowQuality;
  scene.add(path);

  // --- A few low-poly sakura trees along the 参道 (fewer, more spread out) ---
  const obstacles: Obstacle[] = [];
  for (let i = 0; i < 4; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -10 - Math.floor(i / 2) * 22 - (side > 0 ? 8 : 0);
    const scale = 0.9 + Math.random() * 0.5;
    const x = side * (7 + Math.random() * 3);
    scene.add(createSakuraTree(x, z, scale));
    obstacles.push({ x, z, r: 0.8 * scale + 0.6 }); // trunk + walking margin
  }

  // --- A Japanese garden off to one side: raked-sand bed with a rockery
  //     "mountain", a small pond and a waterfall set into it (假山水) ---
  const GARDEN_X = -17;
  const GARDEN_Z = -12;
  const garden = createRockGarden(GARDEN_X, GARDEN_Z);
  scene.add(garden.group);
  obstacles.push(...garden.obstacles);

  const rockery = createRockery(GARDEN_X, GARDEN_Z - 1); // toward the back of the bed
  rockery.group.position.y = 0.15; // sit on top of the sand bed
  rockery.group.scale.setScalar(1.35); // a taller, bigger mountain
  scene.add(rockery.group);
  obstacles.push(...rockery.obstacles);

  return { scene, camera, renderer, ground, obstacles };
}

// Blossom tones — shared so every tree reads as the same species.
const BLOSSOM_TONES = [PALETTE.sakura, PALETTE.sakuraDeep, 0xfde3ea];
const blossomMats = BLOSSOM_TONES.map(
  (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true })
);
const barkMat = new THREE.MeshLambertMaterial({ color: 0x7a5a46, flatShading: true });

/**
 * A low-poly sakura: a tapered forked trunk with a few branches, under a
 * rounded faceted canopy built from overlapping blossom clusters in three
 * pink tones. Flat shading keeps the facets crisp and "paper-cut" pretty.
 */
function createSakuraTree(x: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const shadow = !settings.lowQuality;

  // Trunk — tapered, leaning a touch for character.
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.75, 6.5, 7),
    barkMat
  );
  trunk.position.y = 3.25;
  trunk.rotation.z = (Math.random() - 0.5) * 0.12;
  trunk.castShadow = shadow;
  g.add(trunk);

  // A couple of branches reaching up into the canopy.
  const branchCount = 3;
  for (let i = 0; i < branchCount; i++) {
    const branch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.28, 2.6, 5),
      barkMat
    );
    const a = (i / branchCount) * Math.PI * 2 + Math.random();
    branch.position.set(Math.cos(a) * 0.6, 5.2 + Math.random() * 0.6, Math.sin(a) * 0.6);
    branch.rotation.z = Math.cos(a) * 0.7;
    branch.rotation.x = -Math.sin(a) * 0.7;
    branch.castShadow = shadow;
    g.add(branch);
  }

  // Canopy — a wide, slightly flattened dome of clusters.
  const canopyY = 7.2;
  const clusters = settings.lowQuality ? 7 : 11;
  for (let i = 0; i < clusters; i++) {
    const r = 1.5 + Math.random() * 1.2;
    const puff = new THREE.Mesh(
      new THREE.IcosahedronGeometry(r, 0),
      blossomMats[i % blossomMats.length]
    );
    // Dome distribution: wider than tall, densest near the centre top.
    const ring = i === 0 ? 0 : 1.2 + Math.random() * 2.2;
    const ang = Math.random() * Math.PI * 2;
    puff.position.set(
      Math.cos(ang) * ring,
      canopyY + (Math.random() - 0.35) * 1.8,
      Math.sin(ang) * ring * 0.9
    );
    puff.scale.y = 0.82; // flatten slightly
    puff.rotation.set(Math.random(), Math.random(), Math.random());
    puff.castShadow = shadow;
    g.add(puff);
  }

  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  g.rotation.y = Math.random() * Math.PI * 2;
  return g;
}

/**
 * A Japanese dry garden (枯山水): a raked white-sand bed in a stone rim, with a
 * low-poly 3-5-7 rock arrangement. Returns the group plus obstacle footprints
 * (the bed and rocks) so no one walks across it.
 */
function createRockGarden(cx: number, cz: number): { group: THREE.Group; obstacles: Obstacle[] } {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const shadow = !settings.lowQuality;
  const W = 12;
  const D = 13; // deep enough to hold the mountain (back) + its pond (front)

  // Raked sand bed.
  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(W, 0.14, D),
    new THREE.MeshLambertMaterial({ map: makeRakedSandTexture() })
  );
  bed.position.y = 0.07;
  bed.receiveShadow = shadow;
  g.add(bed);

  // Stone rim around the bed.
  const rimMat = new THREE.MeshLambertMaterial({ color: 0x8a8378 });
  const rimH = 0.24;
  const t = 0.3;
  for (const [rx, rz, bw, bd] of [
    [0, D / 2, W + t, t],
    [0, -D / 2, W + t, t],
    [W / 2, 0, t, D],
    [-W / 2, 0, t, D],
  ] as const) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(bw, rimH, bd), rimMat);
    rim.position.set(rx, rimH / 2, rz);
    rim.castShadow = shadow;
    rim.receiveShadow = shadow;
    g.add(rim);
  }

  // A few individual stones toward the FRONT of the bed (the rockery mountain
  // sits at the back — so you get both the mountain and loose stones).
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x8d8a85, flatShading: true });
  const mossMat = new THREE.MeshLambertMaterial({ color: 0x7f9a5b, flatShading: true });
  const obstacles: Obstacle[] = [];
  // Placed to the LEFT/RIGHT of the pond + mountain (which occupy the middle),
  // so the stones sit on sand, not in the water.
  const stones: [number, number, number][] = [
    [5.0, -1.0, 0.95],
    [5.1, 2.6, 0.65],
    [-5.2, 0.6, 0.8],
    [-5.0, -3.0, 0.6],
  ];
  for (const [sx, sz, s] of stones) {
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7 * s, 0), rockMat);
    rock.scale.set(1, 0.75 + Math.random() * 0.5, 1);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    rock.position.set(sx, 0.14 + 0.3 * s, sz);
    rock.castShadow = shadow;
    rock.receiveShadow = shadow;
    g.add(rock);
    if (s > 0.9) {
      const moss = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 * s, 0), mossMat);
      moss.scale.set(1, 0.4, 1);
      moss.position.set(sx, 0.14 + 0.3 * s + 0.4 * s, sz);
      g.add(moss);
    }
    obstacles.push({ x: cx + sx, z: cz + sz, r: 0.7 * s + 0.4 });
  }

  // Keep walkers off the raked bed (approximate the larger rectangle).
  obstacles.push({ x: cx, z: cz, r: 4.2 });
  for (const [ox, oz] of [[-4, 0], [4, 0], [0, -4.5], [0, 4.5], [0, -2.3], [0, 2.3]] as const) {
    obstacles.push({ x: cx + ox, z: cz + oz, r: 2.4 });
  }
  return { group: g, obstacles };
}

/**
 * A rockery mountain (假山): irregular stones stacked into a craggy peak, a
 * small pond at its foot and a thin waterfall into it. Returns the group + a
 * footprint obstacle.
 */
function createRockery(cx: number, cz: number): { group: THREE.Group; obstacles: Obstacle[] } {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const shadow = !settings.lowQuality;

  const stoneMats = [0x8d8a85, 0x7c7a76, 0x9a938a].map(
    (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true })
  );
  const mossMat = new THREE.MeshLambertMaterial({ color: 0x7f9a5b, flatShading: true });

  // Pond at the foot (toward +Z, the viewer side).
  const pond = new THREE.Mesh(
    new THREE.CircleGeometry(1, 28),
    new THREE.MeshLambertMaterial({ color: 0x7fb8d6, transparent: true, opacity: 0.85 })
  );
  pond.rotation.x = -Math.PI / 2;
  pond.scale.set(3.4, 2.4, 1);
  pond.position.set(0, 0.05, 2.6);
  g.add(pond);
  // A stone lip around the pond.
  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.12, 6, 28),
    stoneMats[1]
  );
  lip.rotation.x = -Math.PI / 2;
  lip.scale.set(3.45, 2.45, 1);
  lip.position.set(0, 0.06, 2.6);
  g.add(lip);

  // Stacked rocks forming a peak — wider at the base, narrowing upward.
  const layers: [number, number, number][] = [
    // [y, ringRadius, count]
    [0.7, 1.9, 4],
    [1.9, 1.4, 3],
    [3.0, 0.9, 2],
    [3.9, 0.3, 1],
  ];
  for (let li = 0; li < layers.length; li++) {
    const [y, ring, count] = layers[li];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + li;
      const size = 1.3 - li * 0.22 + Math.random() * 0.3;
      const rock = new THREE.Mesh(
        new THREE.IcosahedronGeometry(size, 0),
        stoneMats[(li + i) % stoneMats.length]
      );
      rock.position.set(
        Math.cos(a) * ring * (0.4 + Math.random() * 0.6),
        y + (Math.random() - 0.5) * 0.3,
        Math.sin(a) * ring * (0.4 + Math.random() * 0.6) - 0.3
      );
      rock.scale.set(1, 0.9 + Math.random() * 0.5, 1);
      rock.rotation.set(Math.random(), Math.random(), Math.random());
      rock.castShadow = shadow;
      rock.receiveShadow = shadow;
      g.add(rock);
      // Moss on some lower rocks.
      if (li < 2 && Math.random() < 0.6) {
        const moss = new THREE.Mesh(new THREE.IcosahedronGeometry(size * 0.7, 0), mossMat);
        moss.scale.set(1, 0.35, 1);
        moss.position.set(rock.position.x, rock.position.y + size * 0.55, rock.position.z);
        g.add(moss);
      }
    }
  }

  // A thin waterfall from a mid ledge down into the pond.
  const fall = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 3.0),
    new THREE.MeshBasicMaterial({
      map: makeWaterfallTexture(),
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  fall.position.set(0.1, 1.6, 1.0);
  fall.rotation.x = -0.12;
  g.add(fall);

  return { group: g, obstacles: [{ x: cx, z: cz, r: 3.2 }, { x: cx, z: cz + 2.6, r: 2.6 }] };
}

/** A simple vertical water streak texture for the waterfall. */
function makeWaterfallTexture(): THREE.Texture {
  const w = 32;
  const h = 128;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, "rgba(220,240,250,0)");
  grad.addColorStop(0.5, "rgba(240,250,255,0.95)");
  grad.addColorStop(1, "rgba(220,240,250,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  for (let i = 0; i < 10; i++) {
    ctx.fillRect(w * (0.35 + Math.random() * 0.3), Math.random() * h, 2, 8 + Math.random() * 14);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Pale sand with rake grooves + a couple of concentric rings around stones. */
function makeRakedSandTexture(): THREE.Texture {
  const s = 256;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ece3cd";
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = "#d7cbac";
  ctx.lineWidth = 2;
  for (let y = 8; y < s; y += 11) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(s, y);
    ctx.stroke();
  }
  // Concentric ripples around two stone spots.
  for (const [ox, oy] of [[80, 95], [180, 175]] as const) {
    for (let r = 14; r < 60; r += 11) {
      ctx.beginPath();
      ctx.ellipse(ox, oy, r, r, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Keeps renderer + camera in sync with the container size. */
export function handleResize(world: World, container: HTMLElement): void {
  const w = container.clientWidth;
  const h = container.clientHeight;
  world.camera.aspect = w / h;
  world.camera.updateProjectionMatrix();
  world.renderer.setSize(w, h);
}

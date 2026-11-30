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
  // Soft distance haze so the deep end of the 参道 fades gently.
  scene.fog = new THREE.Fog(PALETTE.skyHigh, 45, 120);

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
  const groundGeo = new THREE.PlaneGeometry(200, 200);
  const groundMat = new THREE.MeshLambertMaterial({ color: PALETTE.ground });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = !settings.lowQuality;
  ground.name = "ground";
  scene.add(ground);

  // --- Stone path (参道 placeholder, runs toward -Z) ---
  const pathGeo = new THREE.PlaneGeometry(4, 120);
  const pathMat = new THREE.MeshLambertMaterial({ color: PALETTE.groundPath });
  const path = new THREE.Mesh(pathGeo, pathMat);
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.02, -50);
  path.receiveShadow = !settings.lowQuality;
  scene.add(path);

  // --- Low-poly sakura trees lining the 参道 ---
  const obstacles: Obstacle[] = [];
  for (let i = 0; i < 12; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -8 - Math.floor(i / 2) * 16 - (side > 0 ? 5 : 0);
    const scale = 0.85 + Math.random() * 0.5;
    const x = side * (6 + Math.random() * 2.5);
    scene.add(createSakuraTree(x, z, scale));
    obstacles.push({ x, z, r: 0.8 * scale + 0.6 }); // trunk + walking margin
  }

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

/** Keeps renderer + camera in sync with the container size. */
export function handleResize(world: World, container: HTMLElement): void {
  const w = container.clientWidth;
  const h = container.clientHeight;
  world.camera.aspect = w / h;
  world.camera.updateProjectionMatrix();
  world.renderer.setSize(w, h);
}

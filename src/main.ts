/**
 * Horse & Cow — 100% procedural animals.
 *
 * No models, no textures, no animation clips: the body is meshed from a
 * signed distance field on load, rigged from a joint table, and animated by
 * procedural gaits with two-bone IK legs on a treadmill field.
 */

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import "./style.css";
import { Horse, type HoofEvent } from "./horse/horse";
import { Cow } from "./cow/cow";
import { GAITS, type GaitName } from "./horse/gaits";
import { COATS } from "./horse/coat";
import { COW_COATS } from "./cow/coat";
import { createHud, createLoading, type AnimalName } from "./ui/hud";
import { createReaPanel } from "./rea/report";
import { createTsDevHorse } from "./rea/tsdev-horse.js";
import { createSky, DAY } from "./world/sky";
import { createGrass, createGround } from "./world/grass";
import { StableAudio } from "./audio/sound";
import { SkeletonView } from "./fx/skeleton";
import { Dust } from "./fx/dust";
import type { Rig } from "./horse/rig";
import type { FurUniforms } from "./core/fur";

const app = document.getElementById("app")!;

/* ------------------------------------------------------------------ *
 * Renderer, scene, camera
 * ------------------------------------------------------------------ */

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const fog = new THREE.FogExp2(DAY.fog.getHex(), 0.043);
scene.fog = fog;

const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.05, 800);
camera.position.set(3.2, 1.8, 5.0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-0.05, 1.06, 0);
// portrait screens need a wider frame
if (innerWidth / innerHeight < 1) {
  camera.position.multiplyScalar(1.12);
  camera.fov = 42;
  camera.updateProjectionMatrix();
}
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 1.3;
controls.maxDistance = 13;
controls.maxPolarAngle = Math.PI * 0.492;
controls.minPolarAngle = 0.12;
controls.rotateSpeed = 0.75;
controls.zoomSpeed = 0.75;
controls.autoRotateSpeed = 2.4;
controls.update();

/* ------------------------------------------------------------------ *
 * Sky, light, ground
 * ------------------------------------------------------------------ */

const sky = createSky(DAY);
scene.add(sky);

const sun = new THREE.DirectionalLight(DAY.sun.getHex(), 2.6);
sun.position.copy(DAY.sunDir).multiplyScalar(9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = -3.2;
sc.right = 3.2;
sc.top = 3.4;
sc.bottom = -2.2;
sc.near = 1;
sc.far = 22;
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.025;
sun.shadow.radius = 2.2;
scene.add(sun);
scene.add(sun.target);
sun.target.position.set(0, 0.9, 0);

const hemi = new THREE.HemisphereLight(0xc6dcff, 0x4a6130, 1.25);
scene.add(hemi);
// a subtle fill from the opposite side keeps the shadow side readable
const fill = new THREE.DirectionalLight(0xdfe9ff, 0.9);
fill.position.set(-6, 3.0, -5);
scene.add(fill);

// rim light: separates the animal's silhouette from the meadow
const rim = new THREE.DirectionalLight(0xfff0d0, 0.6);
rim.position.set(-3.5, 2.4, -6);
scene.add(rim);

const ground = createGround();
scene.add(ground);

// `?lite=1` keeps screenshots and low-end machines cheap
const lite = new URLSearchParams(location.search).get("lite") === "1";
const grass = createGrass({ count: lite ? 26000 : 235000, radius: 22, tile: 44 });
scene.add(grass.mesh);

/* ------------------------------------------------------------------ *
 * The animals
 * ------------------------------------------------------------------ */

const params = new URLSearchParams(location.search);

/**
 * What the scene loop needs from an animal. Horse and Cow both satisfy it;
 * the x-ray parts are the meshes hidden when the skeleton shows through.
 */
interface Animal {
  group: THREE.Group;
  rig: Rig;
  body: THREE.SkinnedMesh;
  gaitName: GaitName;
  speed: number;
  stats: { vertices: number; triangles: number; buildMs: number };
  furUniforms: FurUniforms | null;
  xrayParts: THREE.Mesh[];
  update(dt: number): void;
  setGait(g: GaitName): void;
  setLookTarget(p: THREE.Vector3): void;
  setLookWeight(w: number): void;
  triggerRear(): void;
  drainEvents(): HoofEvent[];
  setCoat(i: number): void;
}

/** Where the orbit camera rests for each animal. */
const CAM_TARGET: Record<AnimalName, [number, number, number]> = {
  horse: [-0.05, 1.06, 0],
  cow: [0.0, 0.95, 0],
  rea: [0.0, 1.05, 0],
};

const loading = createLoading();
loading.meta("meshing from a signed distance field");

let horse: Animal | null = null;
let cow: Animal | null = null;
let current: AnimalName = "horse";
const skeletonViews = new Map<AnimalName, SkeletonView>();
const bodyMaterials = new Map<AnimalName, THREE.MeshPhysicalMaterial>();
const coatIndex: Record<AnimalName, number> = { horse: 0, cow: 0, rea: 0 };
let dust: Dust;

const cur = (): Animal | null => (current === "horse" ? horse : cow);

/* ------------------------------------------------------------------ *
 * Materials for x-ray mode
 * ------------------------------------------------------------------ */

const ghostMaterial = new THREE.MeshPhysicalMaterial({
  color: new THREE.Color("#1a3a3a"),
  roughness: 0.35,
  metalness: 0,
  transparent: true,
  opacity: 0.16,
  depthWrite: false,
  side: THREE.DoubleSide,
  emissive: new THREE.Color("#0d2b2b"),
  emissiveIntensity: 0.6,
});

/* ------------------------------------------------------------------ *
 * UI
 * ------------------------------------------------------------------ */

const audio = new StableAudio();
let xrayOn = false;
let spinOn = false;

function voice() {
  void audio.ensureVoice().then(() => {
    if (current === "horse") audio.whinny();
    else audio.moo();
  });
}

const hud = createHud({
  onGait: (g) => setGait(g),
  onRear: () => {
    cur()?.triggerRear();
    voice();
  },
  onXray: () => setXray(!xrayOn),
  onSound: () => void toggleSound(),
  onSpin: () => setSpin(!spinOn),
  onCoat: (i) => setCoat(i),
  onHide: () => {},
  onTab: (a) => void switchTo(a),
});

// the REA tab: the reconstructed typescript.dev horse + the written report
const reaPanel = createReaPanel();
document.body.appendChild(reaPanel);
const tsdev = createTsDevHorse();
// a "Report" pill in the reconstruction's own toolbar opens the write-up
const reaReportBtn = document.createElement("button");
reaReportBtn.className = "glass pill";
reaReportBtn.textContent = "Report";
reaReportBtn.title = "The REA investigation notes behind this reconstruction";
reaReportBtn.addEventListener("click", () => reaPanel.classList.toggle("open"));
tsdev.element.querySelector<HTMLDivElement>("#ts-meta")!.appendChild(reaReportBtn);

function setGait(g: GaitName) {
  if (g === "rear") {
    cur()?.triggerRear();
    return;
  }
  cur()?.setGait(g);
  hud.setGait(g);
}

function setXray(on: boolean) {
  xrayOn = on;
  hud.setXray(on);
  applyXray();
}

function applyXray() {
  if (current === "rea") {
    // no animal on stage: put every skeleton away
    for (const sk of skeletonViews.values()) sk.setVisible(false);
    return;
  }
  const a = cur();
  if (!a) return;
  a.body.material = xrayOn ? ghostMaterial : bodyMaterials.get(current)!;
  for (const p of a.xrayParts) p.visible = !xrayOn;
  const sk = skeletonViews.get(current);
  if (sk) sk.setVisible(xrayOn);
  // the resting animal keeps its x-ray state when you come back to it
  const other = current === "horse" ? "cow" : "horse";
  const otherAnimal = other === "horse" ? horse : cow;
  if (otherAnimal) {
    otherAnimal.body.material = bodyMaterials.get(other)!;
    for (const p of otherAnimal.xrayParts) p.visible = true;
  }
  const otherSk = skeletonViews.get(other);
  if (otherSk) otherSk.setVisible(false);
}


async function toggleSound() {
  const on = await audio.toggle();
  hud.setSound(on && audio.ambienceEnabled);
  // immediate feedback that audio is alive
  if (on) {
    if (current === "horse") {
      audio.nicker();
      window.setTimeout(() => audio.whinny(0.8), 420);
    } else {
      audio.moo(0.8);
    }
  }
}

function setSpin(on: boolean) {
  spinOn = on;
  controls.autoRotate = on;
  hud.setSpin(on);
}

function setCoat(i: number) {
  coatIndex[current] = i;
  cur()?.setCoat(i);
  hud.setCoat(i);
}

/**
 * Switch animals. The other one is built on first request — meshing an SDF
 * blocks the main thread, so the build happens behind a loading screen.
 */
async function switchTo(name: AnimalName) {
  if (name === current) return;
  if (name === "cow" && !cow) {
    const l = createLoading("cow");
    l.meta("meshing from a signed distance field");
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    cow = buildCow(l);
    l.done();
  }
  current = name;
  const rea = name === "rea";
  if (horse) horse.group.visible = !rea && name === "horse";
  if (cow) cow.group.visible = !rea && name === "cow";
  // the REA tab swaps in the reconstructed typescript.dev scene
  tsdev.setActive(rea);
  reaReportBtn.style.display = rea ? "" : "none";
  if (!rea) reaPanel.classList.remove("open");
  hud.setAnimal(name);
  if (rea) {
    applyXray();
    (window as any).__horse.animal = null;
    return;
  }
  controls.target.set(...CAM_TARGET[name]);
  controls.update();
  hud.setCoat(coatIndex[name]);
  cur()!.setCoat(coatIndex[name]);
  applyXray();
  (window as any).__horse.animal = cur();
}

function buildHorse(l: ReturnType<typeof createLoading>): Animal {
  const h = new Horse((f, label) => l.set(f, label));
  h.setLookWeight(0.5);
  scene.add(h.group);
  dust = new Dust();
  scene.add(dust.points);
  bodyMaterials.set("horse", h.body.material as THREE.MeshPhysicalMaterial);
  const skeleton = new SkeletonView(h.rig);
  scene.add(skeleton.group);
  skeletonViews.set("horse", skeleton);
  l.meta(
    `${h.stats.vertices.toLocaleString()} verts · ` +
      `${h.stats.triangles.toLocaleString()} tris · ` +
      `${(h.stats.buildMs / 1000).toFixed(1)} s`,
  );
  return {
    group: h.group,
    rig: h.rig,
    body: h.body,
    gaitName: h.gaitName,
    get speed() {
      return h.speed;
    },
    get stats() {
      return h.stats;
    },
    get furUniforms() {
      return h.furUniforms;
    },
    xrayParts: [h.mane, h.tail, ...h.eyes, ...h.lids],
    update: (dt) => h.update(dt),
    setGait: (g) => h.setGait(g),
    setLookTarget: (p) => h.setLookTarget(p),
    setLookWeight: (w) => h.setLookWeight(w),
    triggerRear: () => h.triggerRear(),
    drainEvents: () => h.drainEvents(),
    setCoat: (i) => h.setCoat(i),
  };
}

function buildCow(l: ReturnType<typeof createLoading>): Animal {
  const c = new Cow((f, label) => l.set(f, label));
  c.setLookWeight(0.5);
  scene.add(c.group);
  bodyMaterials.set("cow", c.body.material as THREE.MeshPhysicalMaterial);
  const skeleton = new SkeletonView(c.rig);
  scene.add(skeleton.group);
  skeletonViews.set("cow", skeleton);
  l.meta(
    `${c.stats.vertices.toLocaleString()} verts · ` +
      `${c.stats.triangles.toLocaleString()} tris · ` +
      `${(c.stats.buildMs / 1000).toFixed(1)} s`,
  );
  return {
    group: c.group,
    rig: c.rig,
    body: c.body,
    gaitName: c.gaitName,
    get speed() {
      return c.speed;
    },
    get stats() {
      return c.stats;
    },
    get furUniforms() {
      return c.furUniforms;
    },
    xrayParts: [c.tail, ...c.eyes, ...c.lids],
    update: (dt) => c.update(dt),
    setGait: (g) => c.setGait(g),
    setLookTarget: (p) => c.setLookTarget(p),
    setLookWeight: (w) => c.setLookWeight(w),
    triggerRear: () => c.triggerRear(),
    drainEvents: () => c.drainEvents(),
    setCoat: (i) => c.setCoat(i),
  };
}

addEventListener("keydown", (e) => {
  const rea = current === "rea";
  const map: Record<string, GaitName> = {
    "1": "stand", "2": "walk", "3": "trot", "4": "canter", "5": "gallop",
  };
  if (map[e.key] && !rea) setGait(map[e.key]);
  if (e.code === "Space") {
    e.preventDefault();
    if (!rea) {
      cur()?.triggerRear();
      voice();
    }
  }
  if ((e.key === "x" || e.key === "X") && !rea) setXray(!xrayOn);
  if ((e.key === "c" || e.key === "C") && !rea) {
    const coats = current === "horse" ? COATS.length : COW_COATS.length;
    setCoat((coatIndex[current] + 1) % coats);
  }
  if (e.key === "h" || e.key === "H") hud.element.classList.toggle("hidden");
  if (e.key === "s" || e.key === "S") void toggleSound();
  if (e.key === "r" || e.key === "R") setSpin(!spinOn);
});

// double click the animal calls out
renderer.domElement.addEventListener("dblclick", () => {
  if (current === "rea") return;
  cur()?.triggerRear();
  voice();
});

// a plain click (not an orbit drag) gets you a call
let downAt: [number, number] = [0, 0];
renderer.domElement.addEventListener("pointerdown", (e) => {
  downAt = [e.clientX, e.clientY];
});
renderer.domElement.addEventListener("pointerup", (e) => {
  const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
  if (moved < 6 && current !== "rea") voice();
});

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

function boot() {
  horse = buildHorse(loading);
  horse.setLookWeight(0.5);
  loading.done();


  // the URL can open straight onto the cow or the REA report: build/activate
  // before the URL params below are applied, so they land on the right view
  const urlAnimal = params.get("animal");
  if (urlAnimal === "cow") {
    cow = buildCow(loading);
    cow.setLookWeight(0.5);
    current = "cow";
    horse.group.visible = false;
    controls.target.set(...CAM_TARGET.cow);
    hud.setAnimal("cow");
  } else if (urlAnimal === "rea") {
    current = "rea";
    horse.group.visible = false;
    tsdev.setActive(true);
    hud.setAnimal("rea");
  }

  // apply anything the URL asked for
  const gaitParam = params.get("gait") as GaitName | null;
  if (gaitParam) setGait(gaitParam);
  if (params.get("xray") === "1") setXray(true);
  if (params.get("coat")) setCoat(Number(params.get("coat")));
  if (params.get("nohud") === "1") hud.element.classList.add("hidden");
  if (params.get("rear") === "1") {
    // hold the rear for a screenshot
    cur()!.triggerRear();
    for (let i = 0; i < 42; i++) cur()!.update(1 / 60);
  }
  if (params.get("spin") === "1") setSpin(true);
  const bootAnimal = cur();
  if (bootAnimal) hud.setGait(bootAnimal.gaitName);

  // dev hook: inspect the live scene from the console
  (window as any).__horse = { horse, cow, animal: cur(), audio, scene, camera, renderer, controls, grass, switchTo, reaPanel };

  renderer.setAnimationLoop(frame);
}

/* ------------------------------------------------------------------ *
 * Optional URL overrides (handy for screenshots)
 * ------------------------------------------------------------------ */

const camParam = params.get("cam");
if (camParam) {
  const [x, y, z] = camParam.split(",").map(Number);
  camera.position.set(x, y, z);
  controls.update();
}
const gaze = params.get("look");
if (gaze) controls.target.set(...(gaze.split(",").map(Number) as [number, number, number]));

/* ------------------------------------------------------------------ *
 * Loop
 * ------------------------------------------------------------------ */

const hoofWorld = new THREE.Vector3();
const clock = new THREE.Clock();
let speedShown = -1;

const paused = params.get("pause") === "1";

function frame() {
  const dt = paused ? 0 : Math.min(clock.getDelta(), 0.05);
  const a = cur();

  if (a) {
    a.update(dt);
    a.setLookTarget(camera.position);

    // the field runs under the animal at the gait's ground speed
    grass.update(dt, a.speed);
    audio.setWind(0.35 + Math.min(1, a.speed / 8) * 0.65);

    for (const ev of a.drainEvents()) {
      audio.hoof(ev.strength, ev.leg);
      if (ev.strength > 0.3) {
        hoofWorld.set(ev.x, 0.02, ev.z).applyMatrix4(a.group.matrixWorld);
        dust.spawn(hoofWorld, ev.strength, a.speed);
      }
    }
    dust.update(dt, a.speed);

    const kmh = a.speed * 3.6;
    if (Math.abs(kmh - speedShown) > 0.4) {
      hud.setSpeed(kmh);
      speedShown = kmh;
    }

    // the fur shader perturbs normals in object space; give it the basis
    const fur = a.furUniforms;
    if (fur) {
      const e = camera.matrixWorldInverse.elements;
      fur.uViewRot.value.set(e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]);
    }
  }

  for (const sk of skeletonViews.values()) sk.update();
  controls.update();
  sky.position.copy(camera.position);

  // a soft fill that follows the camera, so no side of the animal is ever
  // left as an unreadable dark mass when you orbit round the back
  fill.position.copy(camera.position).sub(controls.target).normalize().multiplyScalar(6);
  fill.position.y += 2.5;

  // keep the shadow frustum centred on the animal
  sun.position.copy(DAY.sunDir).multiplyScalar(9).add(new THREE.Vector3(0, 0, 0));
  // the REA tab owns the screen with its own renderer
  if (current !== "rea") renderer.render(scene, camera);
}

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// paint the loading screen first: meshing blocks the main thread
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    boot();
    const h = horse!;
    console.log(
      "%cHorse & Cow%c " +
        `${h.stats.vertices} vertices · ${h.stats.triangles} triangles · ` +
        `built in ${h.stats.buildMs.toFixed(0)} ms`,
      "font-weight:bold;color:#b8d98a",
      "color:#9fb08a",
    );
    console.log("gaits:", Object.keys(GAITS).join(", "));
  });
});

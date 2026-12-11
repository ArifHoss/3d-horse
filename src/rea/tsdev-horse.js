/**
 * VERBATIM reconstruction of the application at https://www.typescript.dev/
 * (captured with REA on 2026-12-11 — see src/rea/report.ts).
 *
 * The site ships one inline ES module; this file is that module, wrapped so
 * it can be mounted as a tab inside this app. Everything between the banner
 * comments below is the captured source; the only edits are the marked
 * "REA PORT" spots: canvas/host wiring, scoped DOM ids, an activity gate on
 * the window listeners, and a pausable render loop.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';

export function createTsDevHorse() {
const root = document.createElement('div');
root.id = 'tsdev-scene';
root.style.display = 'none';
document.body.appendChild(root);

// REA PORT: the site's own HUD markup (ids prefixed ts- to stay scoped)
root.innerHTML = `
  <div id="ts-loader"><div>SCULPTING A HORSE FROM MATH<small id="ts-loaderSub">no models · no textures · just distance fields</small></div></div>
  <div id="ts-info" class="glass">
    <h1>HORSE</h1>
    <p>100% procedural. Meshed from signed-distance fields and auto-rigged when the page loads.</p>
    <div class="keys">
      <kbd>1–5</kbd><span>stand · walk · trot · canter · gallop</span>
      <kbd>A / D</kbd><span>steer</span>
      <kbd>Space</kbd><span>rear up (or click the horse)</span>
      <kbd>X</kbd><span>x-ray the skeleton</span>
      <kbd>drag</kbd><span>orbit · scroll to zoom</span>
    </div>
  </div>
  <div id="ts-meta">
    <div id="ts-speed" class="glass">0 km/h</div>
    <button id="ts-wire" class="glass pill" title="X-ray the skeleton (X)">X-ray</button>
    <button id="ts-sound" class="glass pill on" title="Sound">Sound</button>
  </div>
  <div id="ts-bar" class="glass">
    <button id="ts-left" title="Steer left (A)">◀</button>
    <button data-g="0" class="on">Stand</button>
    <button data-g="1">Walk</button>
    <button data-g="2">Trot</button>
    <button data-g="3">Canter</button>
    <button data-g="4">Gallop</button>
    <button id="ts-right" title="Steer right (D)">▶</button>
    <div class="sep"></div>
    <button id="ts-rear" title="Rear up (Space)">Rear</button>
  </div>
`;

// REA PORT: loop is owned by the tab switcher, not module load
let active = false, rafId = 0;


/* ───────────────────────────── helpers ───────────────────────────── */
const V3 = THREE.Vector3, D2R = Math.PI / 180, TAU = Math.PI * 2;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const frac = x => x - Math.floor(x);
const wrapPi = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rnd = mulberry(1337);
function hash3(i, j, k) { let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683);
  n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let fx = x - i, fy = y - j, fz = z - k;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = lerp(lerp(hash3(i, j, k), hash3(i + 1, j, k), fx), lerp(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), fx), fy);
  const b = lerp(lerp(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), fx), lerp(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), fx), fy);
  return lerp(a, b, fz);
}
function keys(k, x) {
  if (x <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (x <= k[i][0]) {
    const t = (x - k[i - 1][0]) / (k[i][0] - k[i - 1][0]); return lerp(k[i - 1][1], k[i][1], t * t * (3 - 2 * t)); }
  return k[k.length - 1][1];
}

/* ───────────────────────────── renderer / scene ───────────────────────────── */
// REA PORT: the canvas is created and hosted here
const canvas = document.createElement('canvas');
canvas.tabIndex = 0;
root.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.56;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.1, 8000);
camera.position.set(4.9, 1.75, 5.6);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0.15, 1.12, 0);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.enablePan = false; controls.minDistance = 2.2; controls.maxDistance = 28;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.update();

const FOG = new THREE.Color(0xc9d6e2);
scene.fog = new THREE.Fog(FOG, 30, 520);

const sunDir = new V3(-0.5, 0.5, 0.72).normalize();
const sky = new Sky();
sky.scale.setScalar(4000);
{ const u = sky.material.uniforms;
  u.turbidity.value = 4; u.rayleigh.value = 1.9; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.8;
  u.sunPosition.value.copy(sunDir); }
{ // image-based lighting from the sky + a green ground bounce
  const envScene = new THREE.Scene();
  envScene.add(sky);
  const bounce = new THREE.Mesh(new THREE.CircleGeometry(3000, 32), new THREE.MeshBasicMaterial({ color: 0x5d7a35 }));
  bounce.rotation.x = -Math.PI / 2; bounce.position.y = -3; envScene.add(bounce);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0, 0.1, 9000).texture;
  scene.environmentIntensity = 0.7;
  pmrem.dispose();
  scene.add(sky);
}
const sun = new THREE.DirectionalLight(0xffedd2, 5.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
{ const c = sun.shadow.camera; c.left = -3.6; c.right = 3.6; c.top = 3.6; c.bottom = -3.6; c.near = 1; c.far = 80; }
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.025; sun.shadow.radius = 3;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xc4d8f0, 0x5d7038, 1.25));

/* ───────────────────────────── environment ───────────────────────────── */
function groundTexture() {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'); g.fillStyle = '#6d8b3c'; g.fillRect(0, 0, S, S);
  const r = mulberry(7);
  const cols = ['#587a30', '#7a9a44', '#64853a', '#8ea24c', '#4f7030', '#9aa353'];
  for (let i = 0; i < 5200; i++) {
    const x = r() * S, y = r() * S, rad = 2 + r() * r() * 26;
    g.globalAlpha = 0.05 + r() * 0.13; g.fillStyle = cols[(r() * cols.length) | 0];
    for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      g.beginPath(); g.ellipse(x + ox, y + oy, rad, rad * (0.5 + r() * 0.5), r() * 3.14, 0, TAU); g.fill(); }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
const GROUND_TILE = 14;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000),
  new THREE.MeshLambertMaterial({ map: groundTexture() }));
ground.material.map.repeat.setScalar(4000 / GROUND_TILE);
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

// distant hills (acts like a backdrop: follows the horse)
const hills = (() => {
  const N = 360, R = 1700, pos = [], col = [], idx = [];
  const far = new THREE.Color(0x9bafc6), c = new THREE.Color();
  for (let i = 0; i <= N; i++) {
    const a = i / N * TAU, ca = Math.cos(a), sa = Math.sin(a);
    const n = vnoise(ca * 2.2 + 5, sa * 2.2 + 5, 0) * 0.6 + vnoise(ca * 6 + 9, sa * 6, 3) * 0.28 + vnoise(ca * 17, sa * 17, 7) * 0.12;
    const h = 40 + 330 * Math.pow(n, 1.6);
    pos.push(ca * R, -10, sa * R, ca * R, h, sa * R);
    c.copy(FOG); col.push(c.r, c.g, c.b);
    c.copy(FOG).lerp(far, clamp(h / 300, 0.2, 0.9)); col.push(c.r, c.g, c.b);
    if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  m.frustumCulled = false; scene.add(m); return m;
})();

// grass: 3×3 identical instanced tiles that leapfrog around the horse
const GRASS_S = 16, GRASS_N = 60000;
const grassU = { uTime: { value: 0 }, uCenter: { value: new THREE.Vector2() }, uFade: { value: new THREE.Vector2(15, 24) } };
const grassTiles = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, -.33, .5, .07, .33, .5, .07, 0, 1, .24], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const cb = [.5, .5, .5, .5, .5, .5, .82, .82, .82, .82, .82, .82, 1.1, 1.1, 1.1];
  g.setAttribute('color', new THREE.Float32BufferAttribute(cb, 3));
  g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, grassU);
    sh.vertexShader = 'uniform float uTime; uniform vec2 uCenter; uniform vec2 uFade;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ipos = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
        float ph = ipos.x * 0.55 + ipos.z * 0.4;
        float sway = (sin(uTime * 1.5 + ph) + 0.5 * sin(uTime * 2.7 + ph * 1.9)) * 0.09 * position.y * position.y;
        transformed.x += sway; transformed.z += sway * 0.5;
        transformed *= 1.0 - smoothstep(uFade.x, uFade.y, distance(ipos.xz, uCenter));
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
  };
  const first = new THREE.InstancedMesh(g, mat, GRASS_N);
  const r = mulberry(99), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new V3(), s = new V3(), up = new V3(0, 1, 0);
  const c = new THREE.Color(), cA = new THREE.Color(0x6a9236), cB = new THREE.Color(0x98b550), cC = new THREE.Color(0xc4bd6a);
  for (let i = 0; i < GRASS_N; i++) {
    p.set((r() - .5) * GRASS_S, 0, (r() - .5) * GRASS_S);
    const patch = vnoise(p.x * 0.35 + 40, p.z * 0.35 + 40, 1);
    const h = (0.045 + 0.12 * r() * r()) * (0.6 + 0.9 * patch);
    q.setFromAxisAngle(up, r() * TAU); s.set(0.018 + r() * 0.02, h, h * 0.9);
    first.setMatrixAt(i, m4.compose(p, q, s));
    c.copy(cA).lerp(cB, r()); if (r() < 0.14) c.lerp(cC, 0.4 + r() * 0.5);
    c.multiplyScalar(0.75 + 0.5 * patch); first.setColorAt(i, c);
  }
  const tiles = [];
  for (let i = 0; i < 9; i++) {
    const t = i === 0 ? first : new THREE.InstancedMesh(g, mat, GRASS_N);
    if (i) { t.instanceMatrix = first.instanceMatrix; t.instanceColor = first.instanceColor; }
    t.receiveShadow = true; t.userData.o = [(i % 3) - 1, ((i / 3) | 0) - 1];
    scene.add(t); tiles.push(t);
  }
  return tiles;
})();

/* ───────────────────────────── horse: skeleton layout ─────────────────────────────
   Rest pose, metres. +X = forward, +Y = up, +Z = the horse's right. Withers ≈ 1.63 m (16 hands). */
const REST = {};
const BONE_DEFS = [
  ['body', null, [0.02, 1.28, 0]], ['ribs', 'body', [0.02, 1.28, 0]],
  ['chest', 'body', [0.40, 1.30, 0]],
  ['neck1', 'chest', [0.60, 1.41, 0]], ['neck2', 'neck1', [0.74, 1.55, 0]], ['neck3', 'neck2', [0.88, 1.69, 0]],
  ['head', 'neck3', [1.12, 1.89, 0]],
  ['loin', 'body', [-0.30, 1.34, 0]], ['hips', 'loin', [-0.60, 1.36, 0]],
  ['tail0', 'hips', [-0.90, 1.46, 0]], ['tail1', 'tail0', [-0.97, 1.30, 0]], ['tail2', 'tail1', [-1.01, 1.10, 0]],
  ['tail3', 'tail2', [-1.02, 0.88, 0]], ['tail4', 'tail3', [-1.02, 0.66, 0]],
];
for (const s of [1, -1]) {
  const x = s > 0 ? 'R' : 'L';
  BONE_DEFS.push(
    ['ear' + x, 'head', [1.225, 1.99, s * 0.064]],
    ['scap' + x, 'chest', [0.42, 1.50, s * 0.12]], ['hum' + x, 'scap' + x, [0.68, 1.17, s * 0.19]],
    ['rad' + x, 'hum' + x, [0.47, 0.92, s * 0.185]], ['can' + x, 'rad' + x, [0.455, 0.50, s * 0.16]],
    ['pas' + x, 'can' + x, [0.45, 0.19, s * 0.15]], ['hoof' + x, 'pas' + x, [0.525, 0.08, s * 0.15]],
    ['fem' + x, 'hips', [-0.66, 1.27, s * 0.16]], ['tib' + x, 'fem' + x, [-0.48, 0.97, s * 0.21]],
    ['hcan' + x, 'tib' + x, [-0.76, 0.61, s * 0.165]], ['hpas' + x, 'hcan' + x, [-0.775, 0.21, s * 0.16]],
    ['hhoof' + x, 'hpas' + x, [-0.70, 0.08, s * 0.16]]);
}
const B = {}, boneList = [], boneIndex = {};
for (const [name, parent, p] of BONE_DEFS) {
  const b = new THREE.Bone(); b.name = name; REST[name] = p;
  const pp = parent ? REST[parent] : [0, 0, 0];
  b.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
  if (parent) B[parent].add(b);
  B[name] = b; boneIndex[name] = boneList.length; boneList.push(b);
}

/* ───────────────────────────── horse: anatomy as distance fields ───────────────────────────── */
const prims = [];
function RC(bone, a, b, r1, r2, o = {}) {           // round cone (capsule with two radii), optional lateral squash
  const sz = o.sz ?? 1, zc = (a[2] + b[2]) / 2;
  const az = zc + (a[2] - zc) / sz, bz = zc + (b[2] - zc) / sz;
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz, rr = r1 - r2;
  const k = o.k ?? 0.03, f = o.f ?? 0.065, R = Math.max(r1, r2), pad = Math.max(k + 0.03, f + 0.01);
  prims.push({ t: 0, bone: boneIndex[bone], ax: a[0], ay: a[1], az, bax, bay, baz, l2, rr, a2: l2 - rr * rr, il2: 1 / l2,
    r1, r2, sz, zc, k, f, sub: !!o.sub,
    bb: [Math.min(a[0], b[0]) - R - pad, Math.min(a[1], b[1]) - R - pad, Math.min(a[2], b[2]) - R - pad,
         Math.max(a[0], b[0]) + R + pad, Math.max(a[1], b[1]) + R + pad, Math.max(a[2], b[2]) + R + pad] });
}
function EL(bone, c, r, o = {}) {                   // ellipsoid, optional tilt in the sagittal plane
  const k = o.k ?? 0.03, f = o.f ?? 0.065, pad = Math.max(k + 0.03, f + 0.01), rot = (o.rot ?? 0) * D2R;
  const R = rot ? Math.max(r[0], r[1]) : 0;
  prims.push({ t: 1, bone: boneIndex[bone], cx: c[0], cy: c[1], cz: c[2], rx: r[0], ry: r[1], rz: r[2],
    co: Math.cos(rot), si: Math.sin(rot), rot: !!rot, k, f, sub: !!o.sub, minr: Math.min(r[0], r[1], r[2]),
    bb: [c[0] - (R || r[0]) - pad, c[1] - (R || r[1]) - pad, c[2] - r[2] - pad, c[0] + (R || r[0]) + pad, c[1] + (R || r[1]) + pad, c[2] + r[2] + pad] });
}
function evalPrim(P, x, y, z) {
  if (P.t === 0) {
    const pax = x - P.ax, pay = y - P.ay, paz = (P.zc + (z - P.zc) / P.sz) - P.az;
    const yy = pax * P.bax + pay * P.bay + paz * P.baz, zz = yy - P.l2;
    const q0 = pax * P.l2 - P.bax * yy, q1 = pay * P.l2 - P.bay * yy, q2 = paz * P.l2 - P.baz * yy;
    const x2 = q0 * q0 + q1 * q1 + q2 * q2, y2 = yy * yy * P.l2, z2 = zz * zz * P.l2;
    const k = Math.sign(P.rr) * P.rr * P.rr * x2;
    if (Math.sign(zz) * P.a2 * z2 > k) return Math.sqrt(x2 + z2) * P.il2 - P.r2;
    if (Math.sign(yy) * P.a2 * y2 < k) return Math.sqrt(x2 + y2) * P.il2 - P.r1;
    return (Math.sqrt(x2 * P.a2 * P.il2) + yy * P.rr) * P.il2 - P.r1;
  }
  let dx = x - P.cx, dy = y - P.cy; const dz = z - P.cz;
  if (P.rot) { const t = dx * P.co + dy * P.si; dy = -dx * P.si + dy * P.co; dx = t; }
  const ax = dx / P.rx, ay = dy / P.ry, az = dz / P.rz;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  const bx = ax / P.rx, by = ay / P.ry, bz = az / P.rz;
  const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
  return k1 < 1e-9 ? -P.minr : k0 * (k0 - 1) / k1;
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);

// head frame: poll, face-line direction d, and n pointing toward the jaw
const POLL = [1.26, 1.98], HD = [0.62, -0.78], HN = [-0.78, -0.62];
const HP = (a, b, z = 0) => [POLL[0] + HD[0] * a + HN[0] * b, POLL[1] + HD[1] * a + HN[1] * b, z];
const EYE = HP(0.195, 0.05), MUZZLE = HP(0.57, 0.075), STAR = HP(0.15, 0.0), NOSTRIL = HP(0.6, 0.03);

function defineAnatomy() {
  const T = { k: 0.065, f: 0.14 };
  // barrel
  RC('chest', [0.42, 1.185, 0], [0.16, 1.195, 0], 0.335, 0.34, { sz: 0.86, ...T });
  RC('ribs', [0.16, 1.195, 0], [-0.14, 1.235, 0], 0.34, 0.305, { sz: 0.9, ...T });
  RC('loin', [-0.14, 1.235, 0], [-0.42, 1.30, 0], 0.305, 0.25, { sz: 0.9, ...T });
  RC('chest', [0.50, 1.51, 0], [0.20, 1.48, 0], 0.115, 0.06, { sz: 0.5, k: 0.09, f: 0.12 });       // withers
  RC('loin', [0.15, 1.455, 0], [-0.45, 1.50, 0], 0.07, 0.075, { sz: 1.6, k: 0.08, f: 0.12 });     // back muscles
  // hindquarters
  EL('hips', [-0.60, 1.31, 0], [0.33, 0.29, 0.275], { k: 0.07, f: 0.13 });
  for (const s of [1, -1]) EL('hips', [-0.60, 1.40, s * 0.12], [0.25, 0.20, 0.17], { k: 0.07, f: 0.12 });
  RC('tail0', [-0.89, 1.46, 0], [-0.975, 1.27, 0], 0.048, 0.03, { k: 0.04, f: 0.06 });
  // chest
  EL('chest', [0.59, 1.22, 0], [0.21, 0.25, 0.235], { k: 0.07, f: 0.12 });
  for (const s of [1, -1]) EL('chest', [0.62, 1.05, s * 0.075], [0.10, 0.12, 0.08], { k: 0.05, f: 0.09 });
  // neck
  RC('neck1', [0.60, 1.40, 0], [0.74, 1.547, 0], 0.285, 0.238, { sz: 0.6, k: 0.09, f: 0.13 });
  RC('neck2', [0.74, 1.547, 0], [0.88, 1.693, 0], 0.238, 0.19, { sz: 0.54, k: 0.06, f: 0.11 });
  RC('neck3', [0.88, 1.693, 0], [1.02, 1.84, 0], 0.19, 0.142, { sz: 0.55, k: 0.05, f: 0.10 });
  RC('neck2', [0.47, 1.615, 0], [0.96, 1.95, 0], 0.05, 0.045, { sz: 0.6, k: 0.06, f: 0.07 });      // crest
  RC('neck3', [1.0, 1.89, 0], [1.17, 1.925, 0], 0.10, 0.088, { sz: 0.62, k: 0.05, f: 0.08 });      // atlas
  // head
  RC('head', HP(0.10, 0.125), HP(0.36, 0.08), 0.125, 0.078, { sz: 0.74, k: 0.04, f: 0.08 });
  RC('head', HP(0.36, 0.08), HP(0.54, 0.066), 0.078, 0.066, { sz: 0.86, k: 0.04, f: 0.08 });
  EL('head', HP(0.035, 0.08), [0.09, 0.09, 0.088], { k: 0.04, f: 0.08 });
  EL('head', HP(0.555, 0.122), [0.04, 0.034, 0.04], { k: 0.03 });                                  // chin
  EL('head', HP(0.60, 0.07), [0.045, 0.05, 0.052], { k: 0.03 });                                   // muzzle
  for (const s of [1, -1]) {
    EL('head', HP(0.125, 0.165, s * 0.052), [0.105, 0.095, 0.045], { rot: -51.5, k: 0.035 });      // jowl
    EL('head', HP(0.168, 0.036, s * 0.076), [0.036, 0.01, 0.016], { rot: -51.5, k: 0.04 });          // brow
    RC('head', HP(0.24, 0.075, s * 0.078), HP(0.38, 0.06, s * 0.058), 0.02, 0.012, { k: 0.03 });   // facial crest
    EL('head', HP(0.575, 0.035, s * 0.043), [0.036, 0.03, 0.03], { k: 0.025 });                    // nostril flare
    EL('head', [NOSTRIL[0], NOSTRIL[1], s * 0.055], [0.024, 0.014, 0.016], { rot: -35, k: 0.012, sub: true });
  }
  for (const s of [1, -1]) {
    const x = s > 0 ? 'R' : 'L', L = { k: 0.02, f: 0.05 };
    // forelimb
    RC('scap' + x, [0.46, 1.44, s * 0.14], [0.66, 1.19, s * 0.19], 0.10, 0.115, { sz: 0.6, k: 0.06, f: 0.10 });
    EL('hum' + x, [0.68, 1.17, s * 0.18], [0.095, 0.10, 0.08], { k: 0.05, f: 0.09 });
    RC('hum' + x, [0.67, 1.16, s * 0.19], [0.49, 0.95, s * 0.19], 0.11, 0.10, { sz: 0.7, k: 0.05, f: 0.09 });
    EL('hum' + x, [0.44, 1.10, s * 0.205], [0.13, 0.17, 0.075], { k: 0.06, f: 0.09 });              // triceps
    RC('rad' + x, [0.475, 0.92, s * 0.185], [0.457, 0.56, s * 0.162], 0.098, 0.05, { sz: 0.78, k: 0.03, f: 0.06 });
    EL('rad' + x, [0.505, 0.82, s * 0.185], [0.062, 0.13, 0.058], { k: 0.03, f: 0.06 });
    EL('rad' + x, [0.40, 0.935, s * 0.185], [0.055, 0.065, 0.042], { k: 0.03, f: 0.06 });           // elbow
    EL('rad' + x, [0.46, 0.50, s * 0.16], [0.053, 0.062, 0.05], L);                                 // knee
    RC('can' + x, [0.455, 0.48, s * 0.16], [0.45, 0.21, s * 0.15], 0.036, 0.033, L);
    RC('can' + x, [0.428, 0.46, s * 0.16], [0.423, 0.22, s * 0.15], 0.021, 0.023, L);               // tendons
    EL('can' + x, [0.447, 0.19, s * 0.15], [0.048, 0.05, 0.043], L);                                // fetlock
    EL('pas' + x, [0.418, 0.175, s * 0.15], [0.03, 0.03, 0.028], L);
    RC('pas' + x, [0.455, 0.185, s * 0.15], [0.515, 0.09, s * 0.15], 0.036, 0.044, { k: 0.02, f: 0.04 });
    // hindlimb
    EL('fem' + x, [-0.60, 1.10, s * 0.19], [0.26, 0.30, 0.135], { k: 0.07, f: 0.10 });              // thigh
    RC('fem' + x, [-0.56, 1.24, s * 0.19], [-0.47, 0.99, s * 0.21], 0.15, 0.09, { sz: 0.8, k: 0.05, f: 0.09 });
    RC('fem' + x, [-0.80, 1.30, s * 0.12], [-0.76, 0.98, s * 0.17], 0.13, 0.085, { sz: 0.9, k: 0.06, f: 0.09 }); // hamstrings
    EL('tib' + x, [-0.47, 0.97, s * 0.21], [0.07, 0.075, 0.06], { k: 0.03, f: 0.07 });              // stifle
    RC('tib' + x, [-0.52, 0.95, s * 0.20], [-0.745, 0.65, s * 0.168], 0.115, 0.055, { sz: 0.72, k: 0.04, f: 0.07 }); // gaskin
    RC('tib' + x, [-0.77, 0.98, s * 0.175], [-0.85, 0.675, s * 0.165], 0.06, 0.024, { sz: 0.8, k: 0.04, f: 0.06 }); // achilles
    EL('tib' + x, [-0.765, 0.61, s * 0.165], [0.06, 0.066, 0.048], L);                              // hock
    RC('tib' + x, [-0.78, 0.62, s * 0.165], [-0.852, 0.668, s * 0.165], 0.035, 0.027, L);
    RC('hcan' + x, [-0.765, 0.585, s * 0.165], [-0.775, 0.23, s * 0.16], 0.04, 0.035, L);
    RC('hcan' + x, [-0.802, 0.58, s * 0.165], [-0.806, 0.235, s * 0.16], 0.023, 0.024, L);
    EL('hcan' + x, [-0.778, 0.21, s * 0.16], [0.048, 0.05, 0.044], L);
    EL('hpas' + x, [-0.806, 0.195, s * 0.16], [0.03, 0.03, 0.028], L);
    RC('hpas' + x, [-0.77, 0.205, s * 0.16], [-0.71, 0.09, s * 0.16], 0.037, 0.045, { k: 0.02, f: 0.04 });
  }
}
function field(x, y, z) {
  let d = 1e3;
  for (let i = 0; i < prims.length; i++) {
    const P = prims[i], b = P.bb;
    if (x < b[0] || x > b[3] || y < b[1] || y > b[4] || z < b[2] || z > b[5]) continue;
    const v = evalPrim(P, x, y, z);
    d = P.sub ? smax(d, -v, P.k) : smin(d, v, P.k);
  }
  return d;
}
function fieldNormal(x, y, z, out) {
  const e = 0.005;
  out[0] = field(x + e, y, z) - field(x - e, y, z);
  out[1] = field(x, y + e, z) - field(x, y - e, z);
  out[2] = field(x, y, z + e) - field(x, y, z - e);
  const l = Math.hypot(out[0], out[1], out[2]) || 1; out[0] /= l; out[1] /= l; out[2] /= l; return out;
}
const _wb = new Float32Array(64);
function weightsAt(x, y, z, idx, wts, o) {           // bone weights from each muscle's own distance field
  _wb.fill(0);
  for (let i = 0; i < prims.length; i++) {
    const P = prims[i]; if (P.sub) continue; const b = P.bb;
    if (x < b[0] || x > b[3] || y < b[1] || y > b[4] || z < b[2] || z > b[5]) continue;
    const t = 1 - evalPrim(P, x, y, z) / P.f; if (t <= 0) continue;
    const w = t >= 1 ? 1 : t * t; if (w > _wb[P.bone]) _wb[P.bone] = w;
  }
  let sum = 0;
  for (let n = 0; n < 4; n++) {
    let bi = 0, bw = 0;
    for (let i = 0; i < boneList.length; i++) if (_wb[i] > bw) { bw = _wb[i]; bi = i; }
    idx[o + n] = bi; wts[o + n] = bw; sum += bw; _wb[bi] = 0;
  }
  if (sum < 1e-6) { idx[o] = boneIndex.body; wts[o] = 1; sum = 1; }
  for (let n = 0; n < 4; n++) wts[o + n] /= sum;
}

/* ── naive surface nets: field → watertight quad mesh ── */
function meshField(h) {
  const X0 = -1.10, Y0 = 0.02, X1 = 1.70, Y1 = 2.14, hz = Math.ceil(0.40 / h), Z0 = -hz * h;
  const nx = Math.round((X1 - X0) / h) + 1, ny = Math.round((Y1 - Y0) / h) + 1, nz = 2 * hz + 1, sxy = nx * ny;
  const F = new Float32Array(nx * ny * nz).fill(1e3);
  for (const pass of [false, true]) for (const P of prims) {
    if (P.sub !== pass) continue; const b = P.bb;
    const i0 = Math.max(0, Math.floor((b[0] - X0) / h)), i1 = Math.min(nx - 1, Math.ceil((b[3] - X0) / h));
    const j0 = Math.max(0, Math.floor((b[1] - Y0) / h)), j1 = Math.min(ny - 1, Math.ceil((b[4] - Y0) / h));
    const k0 = Math.max(0, Math.floor((b[2] - Z0) / h)), k1 = Math.min(nz - 1, Math.ceil((b[5] - Z0) / h));
    for (let k = k0; k <= k1; k++) { const z = Z0 + k * h;
      for (let j = j0; j <= j1; j++) { const y = Y0 + j * h; let id = i0 + nx * (j + ny * k);
        for (let i = i0; i <= i1; i++, id++) {
          const d = evalPrim(P, X0 + i * h, y, z);
          F[id] = pass ? smax(F[id], -d, P.k) : smin(F[id], d, P.k);
        } } }
  }
  const cx = nx - 1, cy = ny - 1, cz = nz - 1, cellV = new Int32Array(cx * cy * cz).fill(-1);
  const off = [0, 1, nx, nx + 1, sxy, sxy + 1, sxy + nx, sxy + nx + 1];
  const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  const f = new Float32Array(8), pos = [];
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) {
    let base = nx * (j + ny * k);
    for (let i = 0; i < cx; i++, base++) {
      let mask = 0;
      for (let c = 0; c < 8; c++) { const v = F[base + off[c]]; f[c] = v; if (v < 0) mask |= 1 << c; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (let e = 0; e < 24; e += 2) {
        const a = E[e], b = E[e + 1];
        if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
        const t = f[a] / (f[a] - f[b]);
        sx += (a & 1) + ((b & 1) - (a & 1)) * t;
        sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
        sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t; n++;
      }
      cellV[i + cx * (j + cy * k)] = pos.length / 3;
      pos.push(X0 + (i + sx / n) * h, Y0 + (j + sy / n) * h, Z0 + (k + sz / n) * h);
    }
  }
  const idx = [], cv = (i, j, k) => cellV[i + cx * (j + cy * k)];
  const quad = (a, b, c, d, flip) => { if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const id = i + nx * (j + ny * k), f0 = F[id], in0 = f0 < 0;
    if (in0 !== (F[id + 1] < 0)) quad(cv(i, j - 1, k - 1), cv(i, j, k - 1), cv(i, j, k), cv(i, j - 1, k), !in0);
    if (in0 !== (F[id + nx] < 0)) quad(cv(i - 1, j, k - 1), cv(i - 1, j, k), cv(i, j, k), cv(i, j, k - 1), !in0);
    if (in0 !== (F[id + sxy] < 0)) quad(cv(i - 1, j - 1, k), cv(i, j - 1, k), cv(i, j, k), cv(i - 1, j, k), !in0);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

/* ── coat: a bay with black points, a star and one white sock ── */
const C_BODY = new THREE.Color(0x70401d), C_LIGHT = new THREE.Color(0x96602f), C_DARK = new THREE.Color(0x3d2010),
  C_BLACK = new THREE.Color(0x0f0c0b), C_MUZZLE = new THREE.Color(0x1c1513), C_WHITE = new THREE.Color(0xe9e2d6);
const _c = new THREE.Color();
const dist3 = (x, y, z, p, pz = 0) => Math.hypot(x - p[0], y - p[1], z - pz);
function coatColor(x, y, z, out, o) {
  const n1 = vnoise(x * 5 + 3, y * 5, z * 5), n2 = vnoise(x * 16, y * 16 + 5, z * 16);
  _c.copy(C_BODY).lerp(C_LIGHT, clamp((n1 - 0.45) * 0.7 + (n2 - 0.5) * 0.25, 0, 1));
  const trunk = sstep(-0.95, -0.6, x) * sstep(0.85, 0.55, x);
  _c.lerp(C_LIGHT, 0.55 * sstep(1.18, 0.9, y) * trunk);                                   // lighter belly and flanks
  _c.lerp(C_DARK, 0.5 * sstep(1.38, 1.6, y) * sstep(0.7, 0.4, x));                        // darker topline
  _c.lerp(C_DARK, 0.6 * sstep(0.06, 0.0, Math.abs(z)) * sstep(1.45, 1.6, y - (x > 0.5 ? (x - 0.5) * 0.8 : 0)));
  _c.lerp(C_BLACK, sstep(0.82, 0.48, y + (n1 - 0.5) * 0.16));                             // black stockings
  _c.lerp(C_MUZZLE, sstep(0.17, 0.07, dist3(x, y, z, MUZZLE) + (n2 - 0.5) * 0.03));
  _c.lerp(C_BLACK, 0.8 * sstep(0.05, 0.022, dist3(x, y, Math.abs(z), EYE, 0.09)));
  _c.lerp(C_BLACK, sstep(0.03, 0.014, dist3(x, y, Math.abs(z), NOSTRIL, 0.052)));
  _c.lerp(C_WHITE, sstep(0.05, 0.034, Math.hypot((x - STAR[0]) * 0.62 + (y - STAR[1]) * -0.78, z * 1.25) + Math.abs((x - STAR[0]) * 0.78 + (y - STAR[1]) * 0.62) * 0.2 + (n2 - 0.5) * 0.02) * sstep(0.05, 0.02, dist3(x, y, 0, STAR) - 0.07));
  if (z < 0 && x < -0.3) _c.lerp(C_WHITE, sstep(0.36, 0.31, y + (n2 - 0.5) * 0.07));      // near-hind sock
  out[o] = _c.r; out[o + 1] = _c.g; out[o + 2] = _c.b;
}

/* ───────────────────────────── build the horse ───────────────────────────── */
const horse = new THREE.Group(); scene.add(horse);
horse.add(B.body);
let skeleton, bodyMesh, coatMat, hairU = [], eyeMeshes = [];
const hoofMeshes = [];

function makeCoatMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.58, metalness: 0,
    sheen: 0.5, sheenRoughness: 0.45, sheenColor: new THREE.Color(0xb98a5a) });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest;
      float h31(vec3 p){ p = fract(p * 0.3183099 + vec3(.1,.2,.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), f.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float hairN = vn(vRest * vec3(60.0, 150.0, 150.0)) * 0.5 + vn(vRest * 320.0) * 0.5;
      diffuseColor.rgb *= 0.88 + 0.24 * hairN;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + (hairN - 0.5) * 0.16, 0.08, 1.0);`);
  };
  return m;
}
function makeHairMaterial(amount) {
  const u = { uTime: { value: 0 }, uWind: { value: 0 }, uAmt: { value: amount } };
  hairU.push(u);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, envMapIntensity: 0.2, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute vec2 hair; uniform float uTime; uniform float uWind; uniform float uAmt;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { float tip = hair.x * hair.x * uAmt, ph = hair.y * 6.2831;
        transformed.x -= tip * (0.13 * uWind * (0.8 + 0.2 * sin(uTime * 9.0 + ph)) + 0.006 * sin(uTime * 1.1 + ph));
        transformed.y += tip * 0.10 * uWind * (0.65 + 0.35 * sin(uTime * 12.0 + ph + position.x * 8.0));
        transformed.z += tip * (uWind * (0.05 + 0.03 * sin(uTime * 14.0 + ph * 2.0)) + 0.005 * sin(uTime * 1.4 + ph)); }`);
  };
  return m;
}
class Strands {                                       // hair as skinned ribbons
  constructor() { this.pos = []; this.nor = []; this.col = []; this.si = []; this.sw = []; this.hair = []; this.idx = []; }
  add(pts, side, nrm, w0, w1, color, phase, skin, tipOf) {
    const base = this.pos.length / 3, n = pts.length;
    for (let j = 0; j < n; j++) {
      const s = j / (n - 1), w = lerp(w0, w1, s * s) * 0.5 * (0.35 + 0.65 * Math.min(1, s * 5)), p = pts[j], sd = side[j] || side, nm = nrm[j] || nrm, sk = skin(p, s);
      for (const e of [-1, 1]) {
        this.pos.push(p[0] + sd[0] * w * e, p[1] + sd[1] * w * e, p[2] + sd[2] * w * e);
        this.nor.push(nm[0], nm[1], nm[2]);
        const sh = 0.75 + 0.5 * s; this.col.push(color.r * sh, color.g * sh, color.b * sh);
        this.si.push(sk[0], sk[1], sk[2], sk[3]); this.sw.push(sk[4], sk[5], sk[6], sk[7]);
        this.hair.push(tipOf ? tipOf(s) : s, phase);
      }
      if (j) { const a = base + (j - 1) * 2; this.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setAttribute('hair', new THREE.Float32BufferAttribute(this.hair, 2));
    g.setIndex(this.idx);
    const m = new THREE.SkinnedMesh(g, mat); m.castShadow = true; m.frustumCulled = false;
    horse.add(m); m.bind(skeleton); return m;
  }
}
function pushOut(p, margin) {
  const n = [0, 0, 0];
  for (let it = 0; it < 3; it++) {
    const d = field(p[0], p[1], p[2]); if (d >= margin) break;
    fieldNormal(p[0], p[1], p[2], n); const m = margin - d;
    p[0] += n[0] * m; p[1] += n[1] * m; p[2] += n[2] * m;
  }
  return p;
}
function topY(x, z = 0) { let y = 2.3; while (y > 0.5 && field(x, y, z) > 0) y -= 0.004;
  let a = y, b = y + 0.004; for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (field(x, m, z) > 0) b = m; else a = m; } return a; }
function sideZ(x, y) { let z = 0.3; while (z > 0 && field(x, y, z) > 0) z -= 0.001; return z; }
function orientOutward(g, cx, cy, cz) {
  const p = g.attributes.position.array, ix = g.index.array;
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (p[a] + p[b] + p[c]) / 3 - cx, my = (p[a + 1] + p[b + 1] + p[c + 1]) / 3 - cy, mz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3 - cz;
    if (nx * mx + ny * my + nz * mz < 0) { const s = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = s; }
  }
}
function hoofGeometry() {
  const N = 32, pos = [], idx = [];
  for (let i = 0; i < N; i++) {                       // wall: ground ring + coronet ring
    const a = i / N * TAU, ca = Math.cos(a), sa = Math.sin(a), back = Math.max(0, -ca);
    pos.push(0.012 + 0.067 * ca * (1 - 0.1 * back), -0.08, 0.061 * sa * (1 - 0.14 * back));
    pos.push(-0.004 + 0.05 * ca, lerp(-0.028, 0.016, (ca + 1) / 2), 0.048 * sa);
  }
  for (let i = 0; i < N; i++) { const a = i * 2, b = ((i + 1) % N) * 2; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  const cap = (ring, cx, cy) => { const c0 = pos.length / 3; pos.push(cx, cy, 0);
    for (let i = 0; i < N; i++) pos.push(pos[(i * 2 + ring) * 3], pos[(i * 2 + ring) * 3 + 1], pos[(i * 2 + ring) * 3 + 2]);
    for (let i = 0; i < N; i++) idx.push(c0, c0 + 1 + i, c0 + 1 + (i + 1) % N); };
  cap(0, 0.012, -0.08); cap(1, -0.004, 0.0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  orientOutward(g, 0, -0.035, 0); g.computeVertexNormals(); return g;
}
function earGeometry() {
  const rows = 12, cols = 14, H = 0.17, pos = [], col = [], idx = [], c = new THREE.Color();
  for (let r = 0; r <= rows; r++) {
    const v = r / rows, rad = 0.037 * Math.pow(Math.sin(Math.PI * (0.14 + 0.86 * v)), 0.85) * (1 - 0.15 * v);
    for (let q = 0; q <= cols; q++) {
      const u = q / cols, al = (-155 + 310 * u) * D2R;
      pos.push(-Math.cos(al) * rad * 0.75 + 0.03 * v * v, H * v, Math.sin(al) * rad);
      c.copy(C_BODY).lerp(C_BLACK, clamp(sstep(0.55, 1, v) + sstep(0.3, 0.5, Math.abs(u - 0.5)) * 0.8, 0, 1));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const a = r * (cols + 1) + q, b = a + 1, d = a + cols + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  const mid = (rows / 2) * (cols + 1) + cols / 2;     // the back of the ear must face -X
  if (g.attributes.normal.getX(mid) > 0) { const ix = g.index.array;
    for (let t = 0; t < ix.length; t += 3) { const s = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = s; }
    g.computeVertexNormals(); }
  return g;
}

function buildHorse() {
  defineAnatomy();
  const { pos, idx } = meshField(0.0085);
  const nv = pos.length / 3;
  const col = new Float32Array(nv * 3), si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    coatColor(x, y, z, col, i * 3); weightsAt(x, y, z, si, sw, i * 4);
    for (let n = 0; n < 4; n++) if (si[i * 4 + n] === boneIndex.tail0) {      // the dock is black on a bay
      const k = 1 - sstep(0.25, 0.75, sw[i * 4 + n]); col[i * 3] = lerp(C_BLACK.r, col[i * 3], k);
      col[i * 3 + 1] = lerp(C_BLACK.g, col[i * 3 + 1], k); col[i * 3 + 2] = lerp(C_BLACK.b, col[i * 3 + 2], k); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const nor = new Float32Array(nv * 3), nn = [0, 0, 0];             // exact normals straight from the field gradient
  for (let i = 0; i < nv; i++) { fieldNormal(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], nn); nor.set(nn, i * 3); }
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));

  horse.updateMatrixWorld(true);
  skeleton = new THREE.Skeleton(boneList);
  coatMat = makeCoatMaterial();
  bodyMesh = new THREE.SkinnedMesh(geo, coatMat);
  bodyMesh.castShadow = bodyMesh.receiveShadow = true; bodyMesh.frustumCulled = false;
  horse.add(bodyMesh); bodyMesh.bind(skeleton);

  // hooves
  const hg = hoofGeometry();
  const hoofDark = new THREE.MeshStandardMaterial({ color: 0x1e1815, roughness: 0.36 });
  const hoofPale = new THREE.MeshStandardMaterial({ color: 0xb8a487, roughness: 0.4 });
  for (const n of ['hoofR', 'hoofL', 'hhoofR', 'hhoofL']) {
    const m = new THREE.Mesh(hg, n === 'hhoofL' ? hoofPale : hoofDark);
    m.castShadow = m.receiveShadow = true; B[n].add(m); hoofMeshes.push(m);
  }
  // eyes
  const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x140b06, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.2 });
  const eyeGeo = new THREE.SphereGeometry(0.03, 28, 18);
  const ez = sideZ(EYE[0], EYE[1]);
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(eyeGeo, eyeMat); m.scale.set(1.15, 0.92, 1);
    m.position.set(EYE[0] - REST.head[0], EYE[1] - REST.head[1], s * (ez - 0.0165)); m.rotation.z = -51.5 * D2R;
    B.head.add(m); eyeMeshes.push(m);
  }
  // ears
  const eg = earGeometry(), earIn = new THREE.MeshStandardMaterial({ color: 0x241a17, roughness: 0.8, side: THREE.BackSide });
  for (const s of [1, -1]) {
    const bone = B['ear' + (s > 0 ? 'R' : 'L')], r = REST[bone.name];
    const holder = new THREE.Group();
    holder.position.y = topY(r[0], r[2]) - r[1] - 0.022;
    holder.rotation.set(s * 0.26, -s * 0.55, -0.18);
    const outer = new THREE.Mesh(eg, coatMat); outer.castShadow = true;
    holder.add(outer, new THREE.Mesh(eg, earIn)); bone.add(holder);
  }
  // mane + forelock
  const cHair = new THREE.Color(), hA = new THREE.Color(0x0b0908), hB = new THREE.Color(0x35251a);
  const skinAt = p => { const i = [0, 0, 0, 0], w = [0, 0, 0, 0]; weightsAt(p[0], p[1], p[2], i, w, 0); return [...i, ...w]; };
  const mane = new Strands(), nrm = [0, 0, 0];
  for (let i = 0; i < 460; i++) {
    const t = rnd(), x = lerp(0.50, 1.17, t), ry = topY(x) - 0.004, rz = lerp(-0.012, 0.02, rnd());
    const L = (0.17 + 0.14 * rnd()) * (0.72 + 0.28 * Math.sin(Math.PI * t)), layer = rnd(), wig = (rnd() - 0.5) * 0.05;
    const pts = [], ns = [];
    for (let j = 0; j <= 9; j++) {
      const s = j / 9;
      const p = [x - 0.06 * s * (L / 0.25) + wig * s * s, ry - L * Math.pow(s, 1.25), rz + 0.03 * s + 0.055 * Math.sin(Math.min(1, s * 2.5) * Math.PI / 2)];
      pushOut(p, 0.004 + layer * 0.011 + 0.004 * s); pts.push(p);
      fieldNormal(p[0], p[1], p[2], nrm); ns.push([nrm[0] * 0.8, nrm[1] * 0.8 + 0.2, nrm[2] * 0.8 + 0.3]);
    }
    cHair.copy(hA).lerp(hB, rnd() * rnd());
    mane.add(pts, [0.74, 0.67, 0], ns, 0.021, 0.006, cHair, rnd(), skinAt);
  }
  for (let i = 0; i < 60; i++) {
    const x = lerp(1.20, 1.262, rnd()), z0 = (rnd() - 0.5) * 0.07, L = 0.11 + 0.1 * rnd(), layer = rnd();
    const pts = [], ns = [];
    for (let j = 0; j <= 7; j++) {
      const s = j / 7, p = [x + HD[0] * L * s, topY(x, z0) + 0.002 + HD[1] * L * s, z0 * (1 + 0.5 * s)];
      pushOut(p, 0.004 + layer * 0.009); pts.push(p); fieldNormal(p[0], p[1], p[2], nrm); ns.push([nrm[0], nrm[1], nrm[2]]);
    }
    cHair.copy(hA).lerp(hB, rnd() * rnd());
    mane.add(pts, [0, 0, 1], ns, 0.018, 0.005, cHair, rnd(), skinAt, s => s * 0.5);
  }
  mane.mesh(makeHairMaterial(1));
  // tail
  const tail = new Strands(), tb = [0, 1, 2, 3, 4].map(k => boneIndex['tail' + k]), ty = [1.46, 1.30, 1.10, 0.88, 0.66];
  const tailSkin = p => { const y = p[1];
    if (y >= ty[0]) return [tb[0], 0, 0, 0, 1, 0, 0, 0];
    for (let k = 0; k < 4; k++) if (y >= ty[k + 1]) { const t = (ty[k] - y) / (ty[k] - ty[k + 1]); return [tb[k], tb[k + 1], 0, 0, 1 - t, t, 0, 0]; }
    return [tb[4], 0, 0, 0, 1, 0, 0, 0]; };
  for (let i = 0; i < 1000; i++) {
    const t = Math.pow(rnd(), 0.75), cx0 = lerp(-0.90, -0.98, t), cy0 = lerp(1.475, 1.26, t), be = rnd() * TAU;
    const cb = Math.cos(be), sb = Math.sin(be), yEnd = 0.27 + 0.36 * rnd() * rnd(), Rm = 0.02 + 0.10 * Math.sqrt(rnd()), kink = (rnd() - 0.5) * 0.06;
    const pts = [], sides = [], ph = rnd() * TAU;
    for (let j = 0; j <= 13; j++) {
      const s = j / 13, R = 0.02 + Rm * sstep(0, 0.5, s) * (1 - 0.3 * sstep(0.65, 1, s));
      const xc = lerp(cx0, -1.04, sstep(0, 0.45, s)) - 0.02 * Math.sin(Math.PI * s);
      pts.push([Math.min(xc + cb * R * 0.85, lerp(-0.90, -0.955, sstep(0, 0.25, s)) - 0.0) + kink * s * s, lerp(cy0, yEnd, Math.pow(s, 0.95)),
        sb * R * 1.05 + 0.012 * Math.sin(s * 5 + ph) * s]);
      const tw = be + s * 1.2 * (kink * 20); sides.push([-Math.sin(tw), 0, Math.cos(tw)]);
    }
    cHair.copy(hA).lerp(hB, rnd() * rnd());
    tail.add(pts, sides, [cb * 0.8 - 0.25, 0.2, sb * 0.9], 0.019, 0.007, cHair, rnd(), tailSkin, s => s * 0.45);
  }
  tail.mesh(makeHairMaterial(0.25));
}

/* ───────────────────────────── locomotion ───────────────────────────── */
const GAITS = [{ name: 'Stand', v: 0 }, { name: 'Walk', v: 1.5 }, { name: 'Trot', v: 3.4 }, { name: 'Canter', v: 6.0 }, { name: 'Gallop', v: 11.0 }];
// footfall offsets are [FL, FR, HL, HR] as fractions of the stride; duty = share of the stride each hoof is grounded
const KEYS = [
  { v: 0.0, T: 1.45, duty: 0.80, off: [0.25, 0.75, 0, 0.5], hF: 0.06, hH: 0.045, knee: 40, load: 5, base: 0, amp: 0, W: 0.5, spine: 0, neck: 0 },
  { v: 1.5, T: 1.10, duty: 0.63, off: [0.25, 0.75, 0, 0.5], hF: 0.10, hH: 0.07, knee: 58, load: 8, base: -0.03, amp: 0.03, W: 0.5, spine: 0, neck: 2 },
  { v: 3.4, T: 0.70, duty: 0.42, off: [0.50, 1.00, 0, 0.5], hF: 0.17, hH: 0.11, knee: 82, load: 13, base: 0.02, amp: -0.06, W: 0.5, spine: 0, neck: 4 },
  { v: 6.0, T: 0.56, duty: 0.31, off: [0.28, 0.56, 0, 0.28], hF: 0.21, hH: 0.14, knee: 96, load: 16, base: 0.01, amp: -0.05, W: 0.6, spine: 6, neck: 10 },
  { v: 11.0, T: 0.44, duty: 0.21, off: [0.40, 0.53, 0, 0.13], hF: 0.23, hH: 0.16, knee: 108, load: 19, base: 0.0, amp: -0.05, W: 0.6, spine: 10, neck: 22 },
];
const G = { off: [0, 0, 0, 0] };
function sampleGait(v) {
  let i = 0; while (i < KEYS.length - 2 && v > KEYS[i + 1].v) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = clamp((v - a.v) / (b.v - a.v), 0, 1);
  for (const k of ['T', 'duty', 'hF', 'hH', 'knee', 'load', 'base', 'amp', 'W', 'spine', 'neck']) G[k] = lerp(a[k], b[k], t);
  for (let n = 0; n < 4; n++) G.off[n] = lerp(a.off[n], b.off[n], t);
}
const state = { x: 0, z: 0, yaw: 0, v: 0, omega: 0, accel: 0, gait: 0, steer: 0, phase: 0.1, idle: true, act: 0,
  dropF: 0, dropH: 0, time: 0, rear: -1, pendingRear: false, resume: -1, rearR: 0, rearOff: 0,
  lookYaw: 0, lookPitch: 0, wind: 0, swish: 9, nextSwish: 3, earT: [2, 3.5], earF: [9, 9], pitch: 0 };

const HOOF_H = 0.08, G_X = 0.012, TOE_X = 0.078, HEEL_X = -0.05;
const legs = [];
const hyp = v => Math.hypot(v[0], v[1]), ang = v => Math.atan2(v[1], v[0]);
function makeLeg(i, front, s) {
  const x = s > 0 ? 'R' : 'L';
  const names = (front ? ['scap', 'hum', 'rad', 'can', 'pas', 'hoof'] : ['fem', 'tib', 'hcan', 'hpas', 'hhoof']).map(n => n + x);
  const r = names.map(n => REST[n]), n = names.length, C = r[n - 1], F = r[n - 2];
  const v2 = (a, b) => [r[b][0] - r[a][0], r[b][1] - r[a][1]];
  const L = { i, front, s, bones: names.map(n => B[n]), ang: new Array(n).fill(0), phi: 0, stance: true, sw: 0, u: 0.5, p: 0,
    lock: new V3(), p0: new V3(), gNow: new V3(), stepScale: 1, psi: 0, gx: 0, gy: 0, glideW: 1, restPos: B[names[0]].position.clone(),
    home: new V3(C[0] + G_X, 0, C[2]), z0: C[2] - r[0][2], pv: [C[0] - F[0], C[1] - F[1]] };
  if (front) {
    L.sv = v2(0, 1); L.hv = v2(1, 2); L.rv = v2(2, 3); L.cv = v2(3, 4);
    L.L1 = hyp(L.hv); L.a = hyp(L.rv); L.b = hyp(L.cv);
    L.rHum = ang(L.hv); L.rRad = ang(L.rv); L.rCan = ang(L.cv); L.rTF = Math.atan2(F[1] - r[0][1], F[0] - r[0][0]);
  } else {
    L.fv = v2(0, 1); L.tv = v2(1, 2); L.cv = v2(2, 3); L.ch = [0, 0];
    L.dmax = hindChain(L, -1); L.dmin = hindChain(L, 1.3);
  }
  return L;
}
// hind limb as a pantograph: the stifle and hock open and close together (the reciprocal apparatus)
function hindChain(L, f) {
  const a = (f >= 0 ? 60 : 39) * f * D2R, b = (f >= 0 ? 75 : 28) * f * D2R;
  const c1 = Math.cos(-a), s1 = Math.sin(-a), c2 = Math.cos(b - a), s2 = Math.sin(b - a);
  L.ch[0] = L.fv[0] + L.tv[0] * c1 - L.tv[1] * s1 + L.cv[0] * c2 - L.cv[1] * s2;
  L.ch[1] = L.fv[1] + L.tv[0] * s1 + L.tv[1] * c1 + L.cv[0] * s2 + L.cv[1] * c2;
  L.fa = a; L.fb = b; return Math.hypot(L.ch[0], L.ch[1]);
}
const _p = new V3(), _g = new V3(), _t = new V3(), _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qx = new THREE.Quaternion(),
  _gqi = new THREE.Quaternion(), XA = new V3(1, 0, 0), YA = new V3(0, 1, 0), ZA = new V3(0, 0, 1);

/* Solve one leg toward a hoof target `g` (horse space, bottom-centre of the hoof).
   psi = hoof pitch, thPas = pastern angle, kappa = knee fold (front). Returns how far the leg over-reaches. */
function solveLeg(L, g, psi, thPas, kappa, swing) {
  _p.setFromMatrixPosition(L.bones[0].matrixWorld); horse.worldToLocal(_p);
  const dx = g.x - _p.x, dy = g.y - _p.y, dz = g.z - _p.z, z0 = L.z0;
  const v = -Math.sqrt(Math.max(dy * dy + dz * dz - z0 * z0, 1e-6));
  L.phi = wrapPi(Math.atan2(dz, dy) - Math.atan2(z0, v));
  const c = Math.cos(psi), s = Math.sin(psi);
  let px, ox;                                          // pivot (in-plane x) and its rest offset to the coffin joint
  if (swing) { px = dx; ox = -G_X; }
  else if (psi < 0) { px = dx + (TOE_X - G_X); ox = -TOE_X; }
  else { px = dx + (HEEL_X - G_X); ox = -HEEL_X; }
  const Cx = px + ox * c - HOOF_H * s, Cy = v + ox * s + HOOF_H * c;
  const cp = Math.cos(thPas), sp = Math.sin(thPas);
  const Fx = Cx - (L.pv[0] * cp - L.pv[1] * sp), Fy = Cy - (L.pv[0] * sp + L.pv[1] * cp);
  const n = L.ang.length; L.ang[n - 1] = psi; L.ang[n - 2] = thPas; L.psi = psi;
  let over = 0;
  if (L.front) {
    const rho = clamp(0.5 * wrapPi(Math.atan2(Fy, Fx) - L.rTF), -0.36, 0.36), cr = Math.cos(rho), sr = Math.sin(rho);
    const Sx = L.sv[0] * cr - L.sv[1] * sr, Sy = L.sv[0] * sr + L.sv[1] * cr;
    const L2 = Math.sqrt(L.a * L.a + L.b * L.b + 2 * L.a * L.b * Math.cos(kappa));
    let ddx = Fx - Sx, ddy = Fy - Sy, D = Math.hypot(ddx, ddy);
    const glide = clamp(D - (L.L1 + L2) * 0.985, 0, 0.075);   // the shoulder blade slides over the ribcage for extra reach
    L.gx = ddx / D * glide; L.gy = ddy / D * glide; ddx -= L.gx; ddy -= L.gy; D -= glide;
    const delta = Math.atan2(L.b * Math.sin(kappa), L.a + L.b * Math.cos(kappa));
    over = D - (L.L1 + L2) * 0.994;
    const Dc = clamp(D, Math.abs(L.L1 - L2) + 1e-3, (L.L1 + L2) * 0.9995);
    const A = Math.acos(clamp((L.L1 * L.L1 + Dc * Dc - L2 * L2) / (2 * L.L1 * Dc), -1, 1));
    const aSF = Math.atan2(ddy, ddx), aHum = aSF - A;
    const aRad = Math.atan2(Dc * Math.sin(aSF) - L.L1 * Math.sin(aHum), Dc * Math.cos(aSF) - L.L1 * Math.cos(aHum)) + delta;
    L.ang[0] = rho; L.ang[1] = wrapPi(aHum - L.rHum); L.ang[2] = wrapPi(aRad - L.rRad); L.ang[3] = wrapPi(aRad - kappa - L.rCan);
  } else {
    const Dt = Math.hypot(Fx, Fy); let f;
    over = Dt - L.dmax * 0.996;
    if (Dt >= L.dmax) f = -1; else if (Dt <= L.dmin) f = 1.3;
    else { let lo = -1, hi = 1.3; for (let it = 0; it < 22; it++) { f = (lo + hi) / 2; if (hindChain(L, f) > Dt) lo = f; else hi = f; } }
    hindChain(L, f);
    const rho = wrapPi(Math.atan2(Fy, Fx) - Math.atan2(L.ch[1], L.ch[0]));
    L.ang[0] = rho; L.ang[1] = rho - L.fa; L.ang[2] = rho - L.fa + L.fb;
  }
  return over;
}
function applyLeg(L) {
  L.bones[0].parent.getWorldQuaternion(_qp); _qp.premultiply(_gqi).invert();
  _qx.setFromAxisAngle(XA, L.phi);
  for (let i = 0; i < L.bones.length; i++) {
    if (i === 0) { _q.setFromAxisAngle(ZA, L.ang[0]).premultiply(_qx).premultiply(_qp);
      if (L.front) { _t.set(L.gx * L.glideW, L.gy * L.glideW, 0).applyQuaternion(_qp); L.bones[0].position.copy(L.restPos).add(_t); } }
    else _q.setFromAxisAngle(ZA, L.ang[i] - L.ang[i - 1]);
    L.bones[i].quaternion.copy(_q);
  }
}
function homeWorld(L, out, tAhead = 0, lead = 0) {
  const yaw = state.yaw + state.omega * tAhead, c = Math.cos(yaw), s = Math.sin(yaw);
  const fx = state.x + Math.cos(state.yaw) * state.v * tAhead, fz = state.z - Math.sin(state.yaw) * state.v * tAhead;
  const lx = L.home.x + lead, lz = L.home.z;
  return out.set(fx + c * lx + s * lz, 0, fz - s * lx + c * lz);
}
const bump = (p, duty, W) => { const x = frac(p - duty / 2 + 0.5) - 0.5; return Math.abs(x) > W / 2 ? 0 : 0.5 * (1 + Math.cos(TAU * x / W)); };

const REAR_FK = [6, 30, 78, -42, -84, -100].map(d => d * D2R);
function updateLegStates(dt, moving) {
  let allDown = true, settled = true;
  for (const L of legs) {
    const p = frac(state.phase - G.off[L.i]); L.p = p;
    if (L.stance) {
      L.u = p < G.duty ? p / G.duty : (p > (G.duty + 1) / 2 ? 0 : 1);
      const far = homeWorld(L, _t).distanceTo(L.lock);
      if (far > 0.045) settled = false;
      if (!state.idle && state.rear < 0 && p >= G.duty) {
        const sExp = (p - G.duty) / (1 - G.duty);
        if (sExp < 0.4 && (moving || far > 0.045)) {
          L.stance = false; L.sw = sExp; L.p0.copy(L.gNow); L.stepScale = moving ? 1 : clamp(far / 0.3, 0.2, 1);
        }
      }
    } else {
      L.sw += dt / ((1 - G.duty) * G.T);
      if (L.sw >= 1) { L.stance = true; L.sw = 0; L.u = 0;
        homeWorld(L, L.lock, 0, state.v * G.duty * G.T * 0.5);
        hoofSound(0.25 + 0.75 * clamp(state.v / 9, 0, 1) * L.stepScale + (moving ? 0 : -0.1)); }
    }
    if (!L.stance) allDown = false;
  }
  if (moving) state.idle = false; else if (allDown && settled && state.rear < 0) state.idle = true;
}
function poseTrunk() {
  const a = state.act; let bf = 0, bh = 0;
  for (const L of legs) { const b = bump(L.p, G.duty, G.W); if (L.front) bf += b; else bh += b; }
  const offF = a * (G.base + G.amp * bf) - state.dropF + state.rearOff, offH = a * (G.base + G.amp * bh) - state.dropH;
  const r = state.rearR;
  const pitch = Math.asin(clamp((offF - offH) / 1.08, -0.4, 0.4)) + r * 50 * D2R - clamp(state.accel, -4, 4) * 0.006 * a;
  state.pitch = pitch;
  const sp = a * G.spine * D2R * Math.cos(TAU * (state.phase - 0.9));
  B.loin.rotation.z = sp + r * 0.12; B.chest.rotation.z = -0.45 * sp - r * 0.1;
  const cl = Math.cos(B.loin.rotation.z), sl = Math.sin(B.loin.rotation.z);
  const rx = -0.32 + (-0.36 * cl + 0.07 * sl), ry = 0.06 + (-0.36 * sl - 0.07 * cl);   // hip joint relative to the body bone
  const hx = -0.66 - 0.11 * r, hy = 1.27 + offH - 0.085 * r, c = Math.cos(pitch), s = Math.sin(pitch);
  const sway = a * Math.sin(TAU * state.phase) * (state.v < 2.5 ? 0.012 : 0.004);
  B.body.position.set(hx - (c * rx - s * ry), hy - (s * rx + c * ry), sway + Math.sin(state.time * 0.4) * 0.004 * (1 - a));
  B.body.rotation.set(-state.omega * state.v * 0.012 + a * 0.012 * Math.sin(TAU * state.phase + 1), a * 0.014 * Math.sin(TAU * state.phase), pitch);
}
function solveAllLegs() {
  let oF = 0, oH = 0;
  const a = state.act, gi = G.knee / 100, wFK = sstep(0.02, 0.3, state.rearR), bodyPitch = state.pitch + B.chest.rotation.z;
  for (const L of legs) {
    let psi, thPas, kappa = 0, swing = !L.stance;
    if (!swing) {
      const u = L.u;
      psi = a * keys([[0, 5], [0.12, 0], [0.70, 0], [1, -38]], u) * D2R;
      thPas = keys([[0, -8 * a], [0.25, G.load * a], [0.6, G.load * a], [1, -14 * a]], u) * D2R;
      _g.copy(L.lock); horse.worldToLocal(_g);
      L.gNow.set(_g.x + (TOE_X - G_X) * (1 - Math.cos(psi)) * (psi < 0 ? 1 : 0), psi < 0 ? -(TOE_X - G_X) * Math.sin(psi) : 0, _g.z);
      horse.localToWorld(L.gNow);
    } else {
      const s = L.sw, e = s * s * (3 - 2 * s);
      psi = keys([[0, -38 * a], [0.3, -38 * a - 34 * gi], [0.7, -22 * gi], [0.92, 6 * a], [1, 5 * a]], s) * D2R;
      thPas = keys([[0, -14 * a], [0.35, -14 - 40 * gi], [0.75, -20], [1, -8 * a]], s) * D2R;
      if (L.front) kappa = G.knee * D2R * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.85)), 1.1) * L.stepScale;
      homeWorld(L, _t, (1 - s) * (1 - G.duty) * G.T, state.v * G.duty * G.T * 0.5);
      _g.lerpVectors(L.p0, _t, e);
      _g.y = lerp(L.p0.y, 0, e) + (L.front ? G.hF : G.hH) * L.stepScale * Math.sin(Math.PI * s) * (1 + 0.35 * Math.cos(Math.PI * s));
      L.gNow.copy(_g); horse.worldToLocal(_g);
    }
    L.glideW = 1;
    const over = solveLeg(L, _g, psi, thPas, kappa, swing);
    if (L.front && wFK > 0) {                          // rearing: forelegs fold up and paw
      const paw = Math.sin(state.time * 7 + (L.s > 0 ? 0 : 2.2)) * state.rearR;
      for (let i = 0; i < 6; i++) {
        let t = bodyPitch + REAR_FK[i]; if (i === 2) t += 0.22 * paw; if (i >= 3) t -= 0.2 * paw;
        L.ang[i] = lerp(L.ang[i], t, wFK);
      }
      L.phi *= 1 - wFK; L.glideW = 1 - wFK;
    } else if (L.stance) { if (L.front) oF = Math.max(oF, over); else oH = Math.max(oH, over); }
    applyLeg(L);
  }
  return [oF, oH];
}

const lookTarget = new V3(), pointer = new THREE.Vector2(0, 0), raycaster = new THREE.Raycaster();
let pointerTime = -99;
function poseSecondary(dt) {
  const a = state.act, r = state.rearR, t = state.time, w = state.wind;
  // neck + head: nod with the gait, stretch out at speed, follow the cursor
  let nod = 0;
  if (state.v < 2.6) nod = a * 3.5 * D2R * Math.sin(2 * TAU * (state.phase - G.off[0]) + 0.6);
  else nod = a * (2 + G.neck * 0.25) * D2R * Math.sin(TAU * (state.phase - 0.5));
  let ty = 0, tp = 0;
  if (t - pointerTime < 5 && r < 0.05) {
    raycaster.setFromCamera(pointer, camera);
    B.head.getWorldPosition(_t);
    lookTarget.copy(raycaster.ray.direction).multiplyScalar(Math.max(2, camera.position.distanceTo(_t) * 0.85)).add(raycaster.ray.origin);
    horse.worldToLocal(lookTarget); horse.worldToLocal(_t); lookTarget.sub(_t);
    const k = 1 - 0.75 * sstep(1, 8, state.v);
    ty = clamp(Math.atan2(-lookTarget.z, lookTarget.x), -1.25, 1.25) * k;
    tp = clamp(Math.atan2(lookTarget.y, Math.hypot(lookTarget.x, lookTarget.z)) + 0.1, -0.5, 0.42) * k;
  }
  state.lookYaw = damp(state.lookYaw, ty, 4, dt); state.lookPitch = damp(state.lookPitch, tp, 4, dt);
  const ly = state.lookYaw, lp = state.lookPitch, low = G.neck * D2R * a, idle = (1 - a) * Math.sin(t * 0.6) * 0.012;
  const comp = -state.pitch * 0.5;
  B.neck1.rotation.set(0, ly * 0.22, -low * 0.55 + nod + lp * 0.3 + comp * 0.6 - r * 0.3 + idle);
  B.neck2.rotation.set(0, ly * 0.24, -low * 0.3 + nod * 0.4 + lp * 0.25 - r * 0.2);
  B.neck3.rotation.set(0, ly * 0.24, -low * 0.15 + lp * 0.2 - r * 0.1);
  B.head.rotation.set(ly * 0.12, ly * 0.3, low * 0.75 - nod * 0.9 + lp * 0.25 + comp * 0.4 - r * 0.08);
  // ears: track the cursor, pin back at speed, flick now and then
  for (let i = 0; i < 2; i++) {
    const s = i ? -1 : 1, bone = i ? B.earL : B.earR;
    state.earT[i] -= dt; state.earF[i] += dt;
    if (state.earT[i] < 0) { state.earT[i] = 1.5 + Math.random() * 5; state.earF[i] = 0; }
    const fl = state.earF[i] < 0.3 ? Math.sin(state.earF[i] / 0.3 * Math.PI) : 0;
    const back = sstep(4.5, 10, state.v) * 0.75 + r * 0.5;
    bone.rotation.set(s * (0.1 * back - 0.12 * fl), ly * 0.35 + s * (0.55 * fl + 1.0 * back), back * 0.65 + 0.12 * fl);
  }
  // breathing
  const br = Math.sin(t * TAU * (0.24 + 0.9 * w)) * (0.011 + 0.012 * w);
  B.ribs.scale.set(1, 1 + br * 0.5, 1 + br);
  // tail: carried higher and streaming with speed, the odd swish when idle
  state.swish += dt; state.nextSwish -= dt;
  if (state.nextSwish < 0) { state.nextSwish = 3 + Math.random() * 6; state.swish = 0; state.swishDir = Math.random() < 0.5 ? -1 : 1; }
  const lift = [0.62, 0.16, 0.02, -0.05, -0.07], wv = TAU * state.phase, hang = -(state.pitch + B.loin.rotation.z);
  for (let k = 0; k < 5; k++) {
    const tau = Math.max(0, state.swish - k * 0.09);
    const sw = (state.swishDir || 1) * 0.5 * Math.sin(TAU * 1.5 * tau) * Math.exp(-2.4 * tau) * (1 - 0.6 * w);
    const wave = Math.sin(2 * wv - k * 0.9) * (0.02 + 0.06 * w) * (k ? 1 : 0.4) * a;
    B['tail' + k].rotation.set(sw * (k ? 0.5 : 0.7) + 0.02 * Math.sin(t * 0.9 + k) * (1 - a), 0,
      -lift[k] * w + (k ? 0 : hang) + wave);
  }
}

function updateRear(dt) {
  if (state.pendingRear && state.idle && state.rear < 0) { state.pendingRear = false; state.rear = 0; whinny(); }
  if (state.rear < 0) { state.rearR = 0; state.rearOff = 0; return; }
  const t = (state.rear += dt);
  const up = sstep(0.22, 0.95, t), down = sstep(1.55, 2.2, t);
  state.rearR = (up - down) * (1 + 0.03 * Math.sin(t * 9) * (t > 0.9 && t < 1.6 ? 1 : 0));
  state.rearOff = (t < 0.28 ? -0.05 * Math.sin(Math.PI * t / 0.28) : 0) + (t > 2.2 ? -0.06 * Math.sin(Math.PI * (t - 2.2) / 0.45) * Math.exp(-(t - 2.2) * 2) : 0);
  if (t > 2.14 && !state.rearLanded) { state.rearLanded = true; hoofSound(1); setTimeout(() => hoofSound(0.9), 70); }
  if (t > 2.65) { state.rear = -1; state.rearLanded = false; state.rearR = 0; state.rearOff = 0;
    if (state.resume >= 0) { setGait(state.resume); state.resume = -1; } }
}

function updateHorse(dt) {
  state.time += dt;
  updateRear(dt);
  const target = (state.rear >= 0 || state.pendingRear) ? 0 : GAITS[state.gait].v, v0 = state.v;
  const acc = target > state.v ? 1.3 + state.v * 0.4 : 2.4 + state.v * 0.55;
  state.v = state.v < target ? Math.min(target, state.v + acc * dt) : Math.max(target, state.v - acc * dt);
  state.accel = damp(state.accel, (state.v - v0) / dt, 6, dt);
  const om = state.steer * 0.95 * sstep(0.05, 1.2, state.v) * (1 - 0.4 * sstep(4, 11, state.v));
  state.omega = damp(state.omega, om, 3.5, dt);
  state.yaw += state.omega * dt;
  state.x += Math.cos(state.yaw) * state.v * dt; state.z -= Math.sin(state.yaw) * state.v * dt;
  horse.position.set(state.x, 0, state.z); horse.rotation.y = state.yaw;
  horse.updateMatrixWorld(true); _gqi.copy(horse.quaternion).invert();
  state.act = sstep(0.1, 1.0, state.v);
  state.wind = damp(state.wind, clamp(state.v / 11, 0, 1), 3, dt);
  sampleGait(state.v);
  const moving = target > 0 || state.v > 0.03;
  if (!state.idle) state.phase = frac(state.phase + dt / G.T);
  updateLegStates(dt, moving);

  poseTrunk(); poseSecondary(dt); horse.updateMatrixWorld(true);
  const [oF, oH] = solveAllLegs();
  // if a planted leg cannot reach, sink that end of the body just enough (this is what makes the trunk vault)
  const dF = oF > 0 ? Math.min(oF * 1.2, 0.9 * dt) : -0.3 * dt, dH = oH > 0 ? Math.min(oH * 1.2, 0.9 * dt) : -0.3 * dt;
  state.dropF = clamp(state.dropF + dF, 0, 0.2); state.dropH = clamp(state.dropH + dH, 0, 0.2);
  if (oF > 0 || oH > 0) { poseTrunk(); horse.updateMatrixWorld(true); solveAllLegs(); }
  for (const u of hairU) { u.uTime.value = state.time; u.uWind.value = state.wind; }
}

/* ───────────────────────────── sound ───────────────────────────── */
let actx = null, noiseBuf = null, master = null, soundOn = true;
function initAudio() {
  if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  actx = new AC(); master = actx.createGain(); master.gain.value = 0.55; master.connect(actx.destination);
  noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function hoofSound(vol) {
  if (!actx || !soundOn || vol <= 0.02) return;
  const t = actx.currentTime, src = actx.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = 0.7 + Math.random() * 0.5;
  const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240 + Math.random() * 220 + vol * 300; lp.Q.value = 1.1;
  const g = actx.createGain(); g.gain.setValueAtTime(0.9 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  src.connect(lp).connect(g).connect(master); src.start(t, Math.random() * 0.5, 0.12);
  const o = actx.createOscillator(), og = actx.createGain(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.09);
  og.gain.setValueAtTime(0.7 * vol, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
  o.connect(og).connect(master); o.start(t); o.stop(t + 0.12);
}
function whinny() {
  if (!actx || !soundOn) return;
  const t = actx.currentTime, dur = 1.7, out = actx.createGain();
  out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(0.22, t + 0.08);
  out.gain.setValueAtTime(0.22, t + 0.7); out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const f1 = actx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 1500; f1.Q.value = 1.4;
  const f2 = actx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 2900; f2.Q.value = 2.5;
  const trem = actx.createGain(); trem.gain.value = 0.7;
  const lfo = actx.createOscillator(), lg = actx.createGain(), tg = actx.createGain();
  lfo.frequency.setValueAtTime(9, t); lfo.frequency.linearRampToValueAtTime(15, t + dur);
  lg.gain.setValueAtTime(20, t); lg.gain.linearRampToValueAtTime(90, t + dur); tg.gain.value = 0.3; lfo.connect(tg).connect(trem.gain);
  for (const [mul, type] of [[1, 'sawtooth'], [1.5, 'square']]) {
    const o = actx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(620 * mul, t); o.frequency.exponentialRampToValueAtTime(1500 * mul, t + 0.16);
    o.frequency.exponentialRampToValueAtTime(1150 * mul, t + 0.75); o.frequency.exponentialRampToValueAtTime(420 * mul, t + dur);
    lfo.connect(lg).connect(o.frequency); const g = actx.createGain(); g.gain.value = mul === 1 ? 1 : 0.25;
    o.connect(g).connect(trem); o.start(t); o.stop(t + dur);
  }
  trem.connect(f1).connect(out); trem.connect(f2).connect(out); out.connect(master); lfo.start(t); lfo.stop(t + dur);
}

/* ───────────────────────────── input / UI ───────────────────────────── */
const gaitButtons = [...root.querySelectorAll('[data-g]')];
function setGait(i) {
  state.gait = clamp(i, 0, 4);
  if (state.rear >= 0 || state.pendingRear) state.resume = -1;
  gaitButtons.forEach(b => b.classList.toggle('on', +b.dataset.g === state.gait));
}
function rearUp() {
  if (state.rear >= 0 || state.pendingRear) return;
  if (state.gait !== 0) { const g = state.gait; setGait(0); state.resume = g; }
  state.pendingRear = true;
}
gaitButtons.forEach(b => b.addEventListener('click', () => { initAudio(); setGait(+b.dataset.g); }));
root.querySelector('#ts-rear').addEventListener('click', () => { initAudio(); rearUp(); });
const hold = (id, dir) => { const el = root.querySelector('#ts-' + id);
  el.addEventListener('pointerdown', e => { initAudio(); state.steer = dir; el.setPointerCapture(e.pointerId); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => { if (state.steer === dir) state.steer = 0; }); };
hold('left', 1); hold('right', -1);
const wireBtn = root.querySelector('#ts-wire'), soundBtn = root.querySelector('#ts-sound');
let xray = false, boneLines = null;
const toggleWire = () => {
  xray = !xray; wireBtn.classList.toggle('on', xray);
  if (!boneLines) { boneLines = new THREE.SkeletonHelper(horse); boneLines.material.toneMapped = false; scene.add(boneLines); }
  boneLines.visible = xray;
  coatMat.transparent = xray; coatMat.opacity = xray ? 0.3 : 1; coatMat.depthWrite = !xray; coatMat.needsUpdate = true;
};
wireBtn.addEventListener('click', toggleWire);
soundBtn.addEventListener('click', () => { soundOn = !soundOn; soundBtn.classList.toggle('on', soundOn); if (soundOn) initAudio(); });

const keysDown = new Set();
const syncSteer = () => { state.steer = (keysDown.has('KeyA') || keysDown.has('ArrowLeft') ? 1 : 0) - (keysDown.has('KeyD') || keysDown.has('ArrowRight') ? 1 : 0); };
window.addEventListener('keydown', e => {
  if (!active) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  initAudio();
  if (e.code.startsWith('Digit')) { const n = +e.code.slice(5); if (n >= 1 && n <= 5) setGait(n - 1); return; }
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) rearUp(); return; }
  if (e.repeat) return;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') setGait(state.gait + 1);
  else if (e.code === 'KeyS' || e.code === 'ArrowDown') setGait(state.gait - 1);
  else if (e.code === 'KeyX') toggleWire();
  else { keysDown.add(e.code); syncSteer(); }
});
window.addEventListener('keyup', e => { if (!active) return; keysDown.delete(e.code); syncSteer(); });
window.addEventListener('blur', () => { keysDown.clear(); syncSteer(); });

const PICK = [['head', 0.12, -0.12, 0.2], ['neck2', 0, 0, 0.24], ['chest', 0.05, -0.12, 0.42], ['body', 0, -0.05, 0.4], ['hips', 0, -0.1, 0.42]];
function overHorse() {
  raycaster.setFromCamera(pointer, camera);
  for (const [n, ox, oy, rad] of PICK) {
    B[n].getWorldPosition(_t); _t.y += oy; _t.x += Math.cos(state.yaw) * ox; _t.z -= Math.sin(state.yaw) * ox;
    if (raycaster.ray.distanceSqToPoint(_t) < rad * rad) return true;
  }
  return false;
}
let downAt = null;
const setPointer = e => { pointer.set(e.clientX / window.innerWidth * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1); pointerTime = state.time; };
canvas.addEventListener('pointermove', e => { setPointer(e); if (e.pointerType === 'mouse' && !e.buttons) canvas.style.cursor = overHorse() ? 'pointer' : 'grab'; });
canvas.addEventListener('pointerdown', e => { initAudio(); setPointer(e); downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', e => {
  if (!downAt) return; const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]); downAt = null;
  if (moved < 6) { setPointer(e); if (overHorse()) rearUp(); }
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ───────────────────────────── main loop ───────────────────────────── */
const speedEl = root.querySelector('#ts-speed');
let last = performance.now(), shownKmh = -1;
const prev = new V3();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
  prev.copy(horse.position);
  updateHorse(dt);
  // the world follows the horse: camera, light, ground, grass, hills
  _t.subVectors(horse.position, prev); camera.position.add(_t); controls.target.add(_t); controls.update();
  const hx = horse.position.x, hz = horse.position.z;
  sun.target.position.set(hx, 0.9, hz); sun.position.copy(sun.target.position).addScaledVector(sunDir, 40);
  ground.position.set(Math.round(hx / GROUND_TILE) * GROUND_TILE, 0, Math.round(hz / GROUND_TILE) * GROUND_TILE);
  hills.position.set(hx, 0, hz); sky.position.set(hx, 0, hz);
  const bx = Math.round(hx / GRASS_S) * GRASS_S, bz = Math.round(hz / GRASS_S) * GRASS_S;
  for (const t of grassTiles) t.position.set(bx + t.userData.o[0] * GRASS_S, 0, bz + t.userData.o[1] * GRASS_S);
  grassU.uTime.value = state.time; grassU.uCenter.value.set(hx, hz);
  const kmh = Math.round(state.v * 3.6);
  if (kmh !== shownKmh) { shownKmh = kmh; speedEl.textContent = kmh + ' km/h'; }
  renderer.render(scene, camera);
  rafId = requestAnimationFrame(frame);
}

renderer.render(scene, camera);
// REA PORT: the horse is built on first activation, not on module load
let buildStarted = false, horseReady = false;
function ensureBuilt() {
  if (buildStarted) return;
  buildStarted = true;
  setTimeout(() => {
  try {
    const t0 = performance.now();
    buildHorse();
    legs.push(makeLeg(0, true, -1), makeLeg(1, true, 1), makeLeg(2, false, -1), makeLeg(3, false, 1));
    horse.updateMatrixWorld(true);
    for (const L of legs) { homeWorld(L, L.lock); L.gNow.copy(L.lock); }
    console.log(`horse built in ${Math.round(performance.now() - t0)} ms — ${bodyMesh.geometry.attributes.position.count} vertices, ${bodyMesh.geometry.index.count / 3} triangles, ${boneList.length} bones`);
    window.horse = { state, setGait, rearUp, camera, controls, legs, B, renderer, scene };
    root.querySelector('#ts-loader').classList.add('done');
    horseReady = true;
    last = performance.now();
    if (active) rafId = requestAnimationFrame(frame);
  } catch (err) {
    console.error(err);
    root.querySelector('#ts-loaderSub').textContent = 'Something broke: ' + err.message;
  }
  }, 60);
}

// REA PORT: the tab switcher drives the loop
return {
  element: root,
  setActive(on) {
    if (on === active) return;
    active = on;
    root.style.display = on ? 'block' : 'none';
    if (on) {
      ensureBuilt();
      last = performance.now();
      if (horseReady && !rafId) rafId = requestAnimationFrame(frame);
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  },
  dispose() {
    active = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    root.remove();
  },
};
}


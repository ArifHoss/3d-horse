/**
 * Hair: mane, forelock and tail.
 *
 * Strands are built in rest space as tapered ribbons and skinned to the neck
 * and tail bones. The roots are anchored to the real skin by marching the
 * signed distance field outward, so hair sits on the surface instead of
 * disappearing inside it.
 */

import type { MeshData } from "../core/isosurface";
import { buildSdf } from "./anatomy";
import { clamp, hash3, TAU } from "../core/math";
import { FACE_ANGLE, NECK_CREST, facePoint, type Joints, type Vec3 } from "./anatomy";

type Sdf = (x: number, y: number, z: number) => number;

interface RibbonBuilder {
  positions: number[];
  normals: number[];
  /** baked occlusion: dark at the root, open at the tip — the gradient that
   * stops a mane reading as one flat patch at a distance */
  ao: number[];
  indices: number[];
  count: number;
}

/** Numerical normal of the distance field (points out of the body). */
function fieldNormal(sdf: Sdf, p: Vec3): Vec3 {
  const e = 0.004;
  const nx = sdf(p[0] + e, p[1], p[2]) - sdf(p[0] - e, p[1], p[2]);
  const ny = sdf(p[0], p[1] + e, p[2]) - sdf(p[0], p[1] - e, p[2]);
  const nz = sdf(p[0], p[1], p[2] + e) - sdf(p[0], p[1], p[2] - e);
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/**
 * One tapered hair card along `pts`, with a per-vertex normal.
 *
 * The old strands were two crossed ribbons with every normal set to (0,0,1):
 * each strand therefore lit like a flat black blade no matter which way it
 * faced, which is exactly how the mane read. A card needs the body's own
 * normal at its root so it shades with the neck it is lying on.
 */
function addCard(b: RibbonBuilder, pts: Vec3[], widths: number[], normal: Vec3) {
  const n = pts.length;
  const base = b.count;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    // the width runs along the strand's tangent, perpendicular to the normal
    const dir = i < pts.length - 1
      ? norm([pts[i + 1][0] - p[0], pts[i + 1][1] - p[1], pts[i + 1][2] - p[2]])
      : norm([p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]]);
    let t = cross(normal, dir);
    if (Math.hypot(t[0], t[1], t[2]) < 0.2) t = cross(normal, [1, 0, 0]);
    t = norm(t);
    const w = widths[i] * 0.5;
    b.positions.push(p[0] - t[0] * w, p[1] - t[1] * w, p[2] - t[2] * w);
    b.positions.push(p[0] + t[0] * w, p[1] + t[1] * w, p[2] + t[2] * w);
    b.normals.push(normal[0], normal[1], normal[2], normal[0], normal[1], normal[2]);
    const shade = 0.45 + 0.55 * (i / Math.max(1, n - 1));
    b.ao.push(shade, shade);
    b.count += 2;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = base + i * 2;
    b.indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
}

function toMeshData(b: RibbonBuilder): MeshData {
  const positions = new Float32Array(b.positions);
  const normals = new Float32Array(b.normals);
  return {
    positions,
    normals,
    indices: new Uint32Array(b.indices),
    ao: new Float32Array(b.ao),
    curv: new Float32Array(b.count),
    vertexCount: b.count,
    triangleCount: b.indices.length / 3,
    bounds: { min: [0, 0, 0], max: [0, 0, 0] },
  };
}

/**
 * March from `p` along `dir` until the field is `clearance` outside the skin.
 * Used to find where the body's surface is, so hair can lie on top of it.
 */
function pushOut(sdf: Sdf, p: Vec3, dir: Vec3, clearance = 0.008, maxDist = 0.5): Vec3 {
  const at = (t: number) => sdf(p[0] + dir[0] * t, p[1] + dir[1] * t, p[2] + dir[2] * t);
  if (at(0) >= clearance) return [p[0], p[1], p[2]];
  let lo = 0;
  let hi = maxDist;
  if (at(hi) < clearance) return [p[0] + dir[0] * lo, p[1] + dir[1] * lo, p[2] + dir[2] * lo];
  // coarse scan then bisect
  let t = lo;
  for (let i = 0; i < 24; i++) {
    const next = lo + ((hi - lo) * (i + 1)) / 24;
    if (at(next) >= clearance) {
      hi = next;
      break;
    }
    lo = next;
    t = next;
  }
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) * 0.5;
    if (at(mid) >= clearance) hi = mid;
    else lo = mid;
  }
  t = hi;
  return [p[0] + dir[0] * t, p[1] + dir[1] * t, p[2] + dir[2] * t];
}

/**
 * The top of the neck, found by marching the field upward from inside the
 * neck — the crest ridge sits above the lofted sections, so hand-placed
 * numbers drift off the surface.
 */
function crestPoint(sdf: Sdf, t: number): Vec3 {
  const x = NECK_CREST.x0 + (NECK_CREST.x1 - NECK_CREST.x0) * t;
  const yTop = NECK_CREST.y0 + (NECK_CREST.y1 - NECK_CREST.y0) * t;
  // start well above the crest and march down until we are on the skin
  let hi = yTop + 0.12;
  let lo = hi - 0.30;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) * 0.5;
    if (sdf(x, mid, 0) < 0.004) lo = mid;
    else hi = mid;
  }
  return [x, Math.min(hi, yTop + 0.02), 0];
}

export function buildMane(joints: Joints, seed = 1): MeshData {
  const sdf = buildSdf();
  const b: RibbonBuilder = { positions: [], normals: [], ao: [], indices: [], count: 0 };
  // a dense mane: many strands, layered, sheeting to the off side so it reads
  // as a falling curtain of hair rather than a row of spikes on the ridge.
  const strands = 1150;

  for (let i = 0; i < strands; i++) {
    const u = i / (strands - 1);
    const t = 0.005 + u * 0.985;
    const root = crestPoint(sdf, t);
    const h1 = hash3(i, seed, 1);
    const h2 = hash3(i, seed, 2);
    const h3 = hash3(i, seed, 3);

    // Length: a real mane falls 10–25 cm past the crest, thinning at both ends
    // without ever going bald. Anything longer turns into a curtain over the
    // shoulder.
    const endFade = 0.55 + 0.45 * Math.min(1, Math.sin(clamp(u, 0, 1) * Math.PI) * 1.6);
    // long locks and short ones side by side: an even length is what makes
    // the hem a straight line at any distance
    const length = (0.045 + h2 * h2 * h2 * 0.24) * endFade + 0.02;
    const width = 0.010 + h1 * 0.010;
    // The mane lies on the off (right, +z) side of the crest in CLUMPS: a
    // low-frequency wave along the crest gives neighbouring strands a shared
    // drape, so the hair falls in locks instead of an even curtain. A few
    // strands break back across the crest so the parting line is not a seam.
    const side = h3 > 0.88 ? -1 : 1;
    const clump = Math.sin(u * TAU * 7 + h1 * 0.6) * 0.5 + 0.5; // 0..1 lock mask
    // a slow mask that leaves partings: without them every strand fills the
    // gap and the mane reads as one painted wedge at a distance
    const parting = Math.sin(u * TAU * 4.3 + 1.1) * 0.5 + 0.5;
    if (parting > 0.945) continue;
    // a second, slower wave so locks sit at slightly different lengths
    const lockLen = 0.82 + 0.18 * (Math.sin(u * TAU * 3.3 + h2 * 1.7) * 0.5 + 0.5);
    // the TOTAL sideways drift of the strand, spread over the fall — a constant
    // per-segment drift accumulates into a horizontal spike
    const drift = (0.012 + clump * 0.018 + h1 * 0.008) * side;
    // stand the locks off the neck so the mane has depth and self-shadow
    const layer = 0.006 + clump * 0.010 + h1 * 0.006 + parting * 0.012;
    // the neck leans forward as it rises, so a strand hanging under gravity
    // does not follow a vertical line in x
    const lean = (root[0] - 0.31) * 0.10;

    const pts: Vec3[] = [];
    const widths: number[] = [];
    const segments = 6;
    let lastZ = 0.012 + h1 * 0.016 * side;
    for (let s = 0; s <= segments; s++) {
      const v = s / segments;
      const x = root[0] + lean * v * v + (h2 - 0.5) * 0.02 * v;
      const y = root[1] - v * length * lockLen;
      let z: number;
      if (s === 0) {
        // root a centimetre below the crest and just off the midline: the
        // crest then shows as skin above the hair instead of a seam
        z = lastZ;
        pts.push([x, root[1] - 0.012, z]);
        widths.push(width);
        continue;
      } else if (sdf(x, y, 0) < 0.004) {
        // still over the neck: lie on its surface, a hair's breadth clear
        z = pushOut(sdf, [x, y, 0], [0, 0, side], 0.004 + layer)[2] + drift * v;
      } else {
        // past the neck's underline: fall free, keeping the last offset
        z = lastZ + drift * 0.05;
      }
      lastZ = z;
      pts.push([x, y, z]);
      widths.push(width * (1 - v * 0.45));
    }
    addCard(b, pts, widths, fieldNormal(sdf, root));
  }

  // ---- forelock: strands over the forehead, between the ears ----
  // These have to be built on the FACE AXIS. The old ones were hard-coded to
  // the previous poll and pushed out along a fixed 52° direction, so when the
  // head moved they became a fan of bristles standing in the air in front of
  // the eye.
  {
    const up: Vec3 = [-Math.sin(FACE_ANGLE), Math.cos(FACE_ANGLE), 0];
    for (let i = 0; i < 90; i++) {
      const h1 = hash3(i, seed + 31, 41);
      const h2 = hash3(i, seed + 31, 42);
      const h3 = hash3(i, seed + 31, 43);
      // roots sit on the crown between the ears, spread across the forehead
      const a0 = 0.015 + h1 * 0.05;
      const z0 = (h2 - 0.5) * 0.075;
      const root = pushOut(sdf, facePoint(a0, -0.02, z0), up, 0.006);
      const pts: Vec3[] = [root];
      const widths: number[] = [0.012 + h3 * 0.010];
      // fall forward and down over the face, staying on the skin
      const steps = 5;
      const span = 0.10 + h3 * 0.09;
      for (let k = 1; k <= steps; k++) {
        const v = k / steps;
        const a = a0 + span * v;
        const drift = (h2 - 0.5) * 0.03 * v;
        const p = pushOut(sdf, facePoint(a, -0.03, z0 + drift), up, 0.006 + 0.004 * v);
        pts.push(p);
        widths.push((0.012 + h3 * 0.010) * (1 - v * 0.7));
      }
      addCard(b, pts, widths, fieldNormal(sdf, root));
    }
  }

  void joints;
  return toMeshData(b);
}

/** continue from the previous anchored point with a gentle outward drift */
function anchoredZ(pts: Vec3[], v: number): number {
  const last = pts[pts.length - 1];
  if (!last) return 0.16;
  return last[2] + 0.004 + v * 0.01;
}

export function buildTail(joints: Joints, seed = 2): MeshData {
  const b: RibbonBuilder = { positions: [], normals: [], ao: [], indices: [], count: 0 };
  // A tail is a MASS: it leaves the dock as thick as the dock is, holds its
  // width most of the way down, and only then breaks into wisps. Built as a
  // few hundred narrow cards it read as a brush; the volume has to come from
  // density on an oval cross-section and a width profile that does not taper
  // early.
  const dockTop: Vec3 = [-0.912, 1.445, 0];
  const dockBot: Vec3 = [-1.02, 1.30, 0];
  const clumps = 40;
  const perClump = 30; // 1 200 strands

  for (let c = 0; c < clumps; c++) {
    const ch1 = hash3(c, seed, 21);
    const ch2 = hash3(c, seed, 22);
    const ch3 = hash3(c, seed, 23);
    // roots on an OVAL around the dock: as deep front-to-back as it is wide
    const ang = ch1 * TAU;
    const czBase = Math.sin(ang) * 0.080;
    const cxBase = Math.cos(ang) * 0.062;
    // how far the clump drifts to its side as it falls, and its length
    const czDrift = czBase * 0.9 + (ch3 - 0.5) * 0.05;
    const clumpLen = 0.86 + ch3 * 0.34;
    // each clump waves on its own phase and rate
    const waveAmp = 0.010 + ch2 * 0.018;
    const wavePh = ch1 * TAU;
    const waveFreq = 2.0 + ch3 * 2.2;
    const waveSign = c % 2 === 0 ? 1 : -1;

    for (let i = 0; i < perClump; i++) {
      const h1 = hash3(c * 97 + i, seed, 11);
      const h2 = hash3(c * 97 + i, seed, 12);
      const h3 = hash3(c * 97 + i, seed, 13);
      // root along the dock, biased toward the top so the tail is fullest
      // where it leaves the croup
      const du = Math.pow(h3, 0.7);
      const root: Vec3 = [
        dockTop[0] + (dockBot[0] - dockTop[0]) * du + cxBase + (h1 - 0.5) * 0.016,
        dockTop[1] + (dockBot[1] - dockTop[1]) * du + (h2 - 0.5) * 0.014,
        czBase + (h1 - 0.5) * 0.024,
      ];
      // a wide spread of lengths per strand, but no strand short enough to
      // leave a gap in the mass
      const outer = Math.min(1, Math.abs(czBase) / 0.08);
      const length = clumpLen * (0.74 + h2 * 0.36 + outer * 0.12);
      const width = 0.026 + h1 * 0.020;
      const pts: Vec3[] = [];
      const widths: number[] = [];
      const segments = 8;
      for (let s = 0; s <= segments; s++) {
        const v = s / segments;
        // hang down, sweep back, drift to the clump's side, ripple
        const wave = Math.sin(wavePh + v * waveFreq * Math.PI) * waveAmp * v * waveSign;
        // a bulge instead of a linear fan: the mass is narrow at the dock,
        // widest a third of the way down, then breaks up
        const bulge = Math.sin(Math.PI * Math.min(1, v * 1.05));
        const radialX = cxBase / 0.062;
        const x = root[0] - (0.02 + 0.09 * v) * v + radialX * 0.055 * bulge - (h2 - 0.5) * 0.03 * v;
        const y = root[1] - length * v * (0.94 + 0.06 * (1 - v));
        const radialZ = czBase / 0.080;
        const z = root[2] + radialZ * 0.055 * bulge + czDrift * bulge * 0.35 + wave * (0.5 + h3);
        pts.push([x, y, z]);
        // hold the width for most of the fall, then break into wisps: a
        // profile that tapers from the root is what made it a brush
        const fullness = v < 0.68 ? 1 - v * 0.18 : (1 - 0.68 * 0.18) * (1 - (v - 0.68) / 0.32 * 0.85);
        widths.push(width * fullness);
      }
      // the card's normal points radially away from the dock's axis, so the
      // tail shades as a rounded mass instead of a black slab
      const radial = norm([pts[0][0] + 0.95, 0, pts[0][2]]);
      addCard(b, pts, widths, radial);
    }
  }

  void joints;
  return toMeshData(b);
}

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

interface RibbonBuilder {
  positions: number[];
  indices: number[];
  count: number;
}

/**
 * One tapered ribbon along `pts`. `axis` picks which way the ribbon's width
 * runs; hair uses two perpendicular ribbons per strand so it has volume from
 * every angle instead of vanishing edge-on.
 */
function addRibbon(b: RibbonBuilder, pts: Vec3[], widths: number[], axis: "z" | "x" = "z") {
  const base = b.count;
  for (let i = 0; i < pts.length; i++) {
    const w = widths[i];
    if (axis === "z") {
      b.positions.push(pts[i][0], pts[i][1], pts[i][2] - w * 0.5);
      b.positions.push(pts[i][0], pts[i][1], pts[i][2] + w * 0.5);
    } else {
      b.positions.push(pts[i][0] - w * 0.5, pts[i][1], pts[i][2]);
      b.positions.push(pts[i][0] + w * 0.5, pts[i][1], pts[i][2]);
    }
    b.count += 2;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = base + i * 2;
    b.indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
}

/** A quad grid: rows run along the crest, columns down the neck. */
function addSheet(b: RibbonBuilder, grid: Vec3[][], colorLevel = 1) {
  const rows = grid.length;
  const cols = grid[0].length;
  const base = b.count;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = grid[r][c];
      b.positions.push(p[0], p[1], p[2]);
      b.count++;
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = base + r * cols + c;
      const bb = a + cols;
      b.indices.push(a, bb, a + 1, a + 1, bb, bb + 1);
    }
  }
  void colorLevel;
}

function toMeshData(b: RibbonBuilder): MeshData {
  const positions = new Float32Array(b.positions);
  const normals = new Float32Array(positions.length);
  for (let v = 0; v < b.count; v++) {
    normals[v * 3] = 0;
    normals[v * 3 + 1] = 0;
    normals[v * 3 + 2] = 1;
  }
  return {
    positions,
    normals,
    indices: new Uint32Array(b.indices),
    ao: new Float32Array(b.count).fill(1),
    vertexCount: b.count,
    triangleCount: b.indices.length / 3,
    bounds: { min: [0, 0, 0], max: [0, 0, 0] },
  };
}

type Sdf = (x: number, y: number, z: number) => number;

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
  const b: RibbonBuilder = { positions: [], indices: [], count: 0 };
  // a dense mane: many strands, layered, sheeting to the off side so it reads
  // as a falling curtain of hair rather than a row of spikes on the ridge.
  const strands = 430;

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
    const length = (0.035 + h2 * h2 * 0.115) * endFade + 0.015;
    const width = 0.008 + h1 * 0.008;
    // The mane lies on the off (right, +z) side of the crest in CLUMPS: a
    // low-frequency wave along the crest gives neighbouring strands a shared
    // drape, so the hair falls in locks instead of an even curtain. A few
    // strands break back across the crest so the parting line is not a seam.
    const side = h3 > 0.88 ? -1 : 1;
    const clump = Math.sin(u * TAU * 7 + h1 * 0.6) * 0.5 + 0.5; // 0..1 lock mask
    // a slow mask that leaves partings: without them every strand fills the
    // gap and the mane reads as one painted wedge at a distance
    const parting = Math.sin(u * TAU * 4.3 + 1.1) * 0.5 + 0.5;
    if (parting > 0.95) continue;
    // a second, slower wave so locks sit at slightly different lengths
    const lockLen = 0.82 + 0.18 * (Math.sin(u * TAU * 3.3 + h2 * 1.7) * 0.5 + 0.5);
    // the TOTAL sideways drift of the strand, spread over the fall — a constant
    // per-segment drift accumulates into a horizontal spike
    const drift = (0.012 + clump * 0.018 + h1 * 0.008) * side;
    const layer = 0.003 + clump * 0.005 + h1 * 0.003 + parting * 0.006;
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
    addRibbon(b, pts, widths, "z");
    addRibbon(b, pts, widths.map((w) => w * 0.75), "x");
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
      addRibbon(b, pts, widths, "z");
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
  const b: RibbonBuilder = { positions: [], indices: [], count: 0 };
  // The tail is built as CLUMPS of narrow tapered ribbons rather than one
  // slab. Each clump leaves the skin-covered dock as a loca of hair that
  // falls, sweeps back and fans out, with its own length, waviness and drift,
  // so the whole tail reads as a thick flowing mass with depth.
  //
  // The dock continues the croup line: hair roots from the TOP of the buttocks
  // (x ≈ -0.93) down the back of the dock. It is carried slightly away from
  // the body (a gentle backward sweep).
  const dockTop: Vec3 = [-0.915, 1.44, 0];
  const dockBot: Vec3 = [-1.02, 1.30, 0];
  const clumps = 26;
  const perClump = 26; // ≈780 strands

  for (let c = 0; c < clumps; c++) {
    const ch1 = hash3(c, seed, 21);
    const ch2 = hash3(c, seed, 22);
    const ch3 = hash3(c, seed, 23);
    // where the clump leaves the dock: spread sideways (z) and in depth (x)
    // roots on an OVAL around the dock: a tail is as deep as it is wide where
    // it leaves the body, and a narrow band is what made it read as a paddle
    const ang = ch1 * TAU;
    const czBase = Math.sin(ang) * 0.065;
    const cxBase = Math.cos(ang) * 0.055;
    // how far the clump drifts to its side as it falls, and its length
    const czDrift = czBase * 1.2 + (ch3 - 0.5) * 0.03;
    const clumpLen = 0.58 + ch3 * 0.34;
    // each clump waves on its own phase and rate
    const waveAmp = 0.008 + ch2 * 0.014;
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
        dockTop[0] + (dockBot[0] - dockTop[0]) * du + cxBase + (h1 - 0.5) * 0.014,
        dockTop[1] + (dockBot[1] - dockTop[1]) * du + (h2 - 0.5) * 0.012,
        czBase + (h1 - 0.5) * 0.022,
      ];
      // a wide spread of lengths per strand: a hem of equal lengths is what
      // made the tail read as a blade
      const length = clumpLen * (0.52 + h2 * 0.72);
      const width = 0.020 + h1 * 0.022;
      const pts: Vec3[] = [];
      const widths: number[] = [];
      const segments = 8;
      for (let s = 0; s <= segments; s++) {
        const v = s / segments;
        // hang down, sweep back (carried away from the body), drift to the
        // clump's side, and ripple with the clump's wave
        const wave = Math.sin(wavePh + v * waveFreq * Math.PI) * waveAmp * v * waveSign;
        const x = root[0] - (0.02 + 0.10 * v) * v - (h2 - 0.5) * 0.04 * v;
        const y = root[1] - length * v * (0.94 + 0.06 * (1 - v));
        const z = root[2] + czDrift * v * (0.6 + h1 * 0.9) + wave * (0.5 + h3);
        pts.push([x, y, z]);
        // narrow at the dock, fullest in the upper-middle, wispy at the end
        widths.push(width * (0.55 + 0.8 * Math.sin(Math.PI * Math.min(1, v * 1.08))) * (1 - v * 0.28));
      }
      addRibbon(b, pts, widths, "z");
      addRibbon(b, pts, widths.map((w) => w * 0.8), "x");
    }
  }

  void joints;
  return toMeshData(b);
}

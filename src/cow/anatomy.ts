/**
 * Cow anatomy, expressed as signed distance field primitives.
 *
 * Units are metres, in a Holstein-type cow's proportions (1.38 m at the
 * withers). X points forward (the cow faces +X), Y up, Z to the cow's right.
 *
 * The cow shares the horse's body plan — lofted trunk, lofted neck, chain-of-
 * sections head, tapered-cone limbs — but the masses are different: a deeper,
 * squarer barrel that hangs low over the legs, a shorter more horizontal neck
 * with a dewlap, hip bones that stick out of a sloping rump, an udder between
 * the hind legs, horns and sideways-held ears.
 *
 * Conformation landmarks (side view, x/y):
 *   withers       0.10 / 1.38      hip bone      -0.56 / 1.42
 *   point of shoulder 0.38 / 1.15  pin bone      -0.86 / 1.20
 *   elbow         0.39 / 0.72      tail head     -0.98 / 1.24
 *   knee (carpus) 0.40 / 0.53      hock          -0.63 / 0.48
 *   fetlock       0.405 / 0.165    hind coronet  -0.60 / 0.09
 *   poll          0.78 / 1.60      muzzle tip    1.40 / 1.14
 */

import { capsule, compile, cone, ellipsoid, sphere, subtract, xloft, type AxisSection, type Prim, type Sdf } from "../core/sdf";
import type { Joints, Vec3 } from "../horse/anatomy";

const SIDES = [1, -1] as const;

/* ------------------------------------------------------------------ *
 * Lofting
 * ------------------------------------------------------------------ */

type Section = {
  c: Vec3;
  ry: number;
  rz: number;
  rot?: number;
  rx?: number;
};

/** Interpolate a chain of sections into overlapping ellipsoids. */
function loft(sections: Section[], steps: number, rx: number, k: number): Prim[] {
  const out: Prim[] = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i];
    const b = sections[i + 1];
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      const e = t * t * (3 - 2 * t);
      const ax = a.rx ?? rx;
      const bx = b.rx ?? rx;
      out.push(
        ellipsoid(
          [
            a.c[0] + (b.c[0] - a.c[0]) * t,
            a.c[1] + (b.c[1] - a.c[1]) * t,
            a.c[2] + (b.c[2] - a.c[2]) * t,
          ],
          [ax + (bx - ax) * e, a.ry + (b.ry - a.ry) * e, a.rz + (b.rz - a.rz) * e],
          [0, 0, (a.rot ?? 0) + ((b.rot ?? 0) - (a.rot ?? 0)) * e],
          k,
        ),
      );
    }
  }
  const last = sections[sections.length - 1];
  out.push(ellipsoid(last.c, [last.rx ?? rx, last.ry, last.rz], [0, 0, last.rot ?? 0], k));
  return out;
}

/** Section from a topline/bottom/half-width spec. */
const sec = (x: number, top: number, bottom: number, hw: number, rot = 0, rx?: number): Section => ({
  c: [x, (top + bottom) / 2, 0],
  ry: (top - bottom) / 2,
  rz: hw,
  rot,
  rx,
});

/* ------------------------------------------------------------------ *
 * Trunk — front to back
 * ------------------------------------------------------------------ */

/**
 * The trunk as a lofted surface. A cow's barrel is deep and slab-sided:
 * the underline sits at ~0.62 m, only just above the knees, and the
 * superellipse exponent is higher than the horse's so the flanks read flat.
 */
const BODY_LOFT: AxisSection[] = [
  { x: 0.55, cy: 1.08, cz: 0, a: 0.115, b: 0.20, b2: 0.21, n: 2.6 }, // brisket
  { x: 0.42, cy: 1.09, cz: 0, a: 0.16, b: 0.26, b2: 0.28, n: 2.6 },
  { x: 0.28, cy: 1.07, cz: 0, a: 0.195, b: 0.30, b2: 0.36, n: 2.6 }, // girth
  { x: 0.08, cy: 1.06, cz: 0, a: 0.205, b: 0.31, b2: 0.42, n: 2.6 }, // barrel
  { x: -0.14, cy: 1.06, cz: 0, a: 0.205, b: 0.305, b2: 0.43, n: 2.6 },
  { x: -0.36, cy: 1.08, cz: 0, a: 0.195, b: 0.30, b2: 0.40, n: 2.6 }, // flank
  { x: -0.56, cy: 1.11, cz: 0, a: 0.185, b: 0.29, b2: 0.34, n: 2.6 }, // hip
  { x: -0.72, cy: 1.12, cz: 0, a: 0.17, b: 0.26, b2: 0.28, n: 2.6 }, // rump
  { x: -0.86, cy: 1.13, cz: 0, a: 0.15, b: 0.21, b2: 0.21, n: 2.6 }, // pin bones
  { x: -0.96, cy: 1.12, cz: 0, a: 0.11, b: 0.15, b2: 0.16, n: 2.6 }, // tail head
  { x: -1.0, cy: 1.115, cz: 0, a: 0.085, b: 0.115, b2: 0.125, n: 2.6 },
];

function trunkPrims(): Prim[] {
  const out: Prim[] = [xloft(BODY_LOFT, 0.13)];
  // withers: low and broad on a cow, not the ridge a horse has
  out.push(capsule([0.0, 1.385, 0], [0.24, 1.39, 0], 0.04, 0.13));
  // shoulder blades — the sloped mass in front of the barrel
  out.push(ellipsoid([0.36, 1.22, 0.14], [0.19, 0.20, 0.07], [0, 0, 0.55], 0.15));
  out.push(ellipsoid([0.36, 1.22, -0.14], [0.19, 0.20, 0.07], [0, 0, 0.55], 0.15));
  // the hip bones (tuber coxae): the two sharp points of a dairy cow's rump
  for (const side of SIDES) {
    out.push(ellipsoid([-0.56, 1.395, 0.155 * side], [0.085, 0.038, 0.042], [0.5 * side, 0, 0.2], 0.08));
  }
  // the pin bones, further back and lower
  for (const side of SIDES) {
    out.push(ellipsoid([-0.85, 1.20, 0.155 * side], [0.065, 0.035, 0.038], [0.5 * side, 0, 0.2], 0.08));
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Neck and head
 * ------------------------------------------------------------------ */

// shorter and more horizontal than the horse's
const NECK_ANGLE = 0.38;
const NECK: Section[] = [
  sec(0.12, 1.42, 1.02, 0.20, NECK_ANGLE),
  sec(0.30, 1.49, 1.13, 0.185, NECK_ANGLE),
  sec(0.48, 1.555, 1.25, 0.165, NECK_ANGLE),
  sec(0.62, 1.605, 1.35, 0.15, NECK_ANGLE),
  sec(0.72, 1.635, 1.42, 0.13, NECK_ANGLE),
];

function neckPrims(): Prim[] {
  const out = loft(NECK, 4, 0.16, 0.10);
  // the dewlap: a loose fold running from the jaw down to the brisket
  out.push(capsule([0.60, 1.28, 0], [0.30, 0.99, 0], 0.055, 0.10));
  out.push(capsule([0.54, 1.20, 0], [0.26, 0.96, 0], 0.038, 0.09));
  out.push(ellipsoid([0.30, 1.00, 0], [0.11, 0.055, 0.10], [0, 0, 0.35], 0.10));
  return out;
}

/** The face axis: from the poll, 30° below horizontal. */
export const FACE_ANGLE = -0.4249;
export const FACE_DIR: Vec3 = [Math.cos(FACE_ANGLE), Math.sin(FACE_ANGLE), 0];
export const POLL: Vec3 = [0.78, 1.66, 0];

/** A point `along` the face axis, `up` perpendicular to it. */
function facePoint(along: number, up: number): Vec3 {
  const nx = -Math.sin(FACE_ANGLE);
  const ny = Math.cos(FACE_ANGLE);
  return [POLL[0] + FACE_DIR[0] * along + nx * up, POLL[1] + FACE_DIR[1] * along + ny * up, 0];
}
function headPrims(): Prim[] {
  const out: Prim[] = [];
  // sections along the face axis: along, halfThickness, halfWidth, blend.
  // A cow's head is long and straight, and broadens towards the muzzle.
  const face: Array<[number, number, number, number]> = [
    [0.0, 0.10, 0.098, 0.09], // poll
    [0.15, 0.115, 0.102, 0.10], // forehead
    [0.30, 0.108, 0.10, 0.11], // mid face
    [0.44, 0.098, 0.104, 0.10], // nose bridge
    [0.57, 0.085, 0.105, 0.08], // muzzle
  ];
  for (const [along, ry, rz, k] of face) {
    const c = facePoint(along, 0);
    out.push(ellipsoid([c[0], c[1], 0], [0.12, ry, rz], [0, 0, FACE_ANGLE], k));
  }
  // the broad, blunt muzzle end
  const nose = facePoint(0.60, -0.005);
  out.push(ellipsoid([nose[0], nose[1], 0], [0.058, 0.058, 0.098], [0, 0, FACE_ANGLE], 0.05));
  // jowl: the big round mass behind the jaw
  const jowl = facePoint(0.08, -0.078);
  out.push(ellipsoid([jowl[0], jowl[1], 0], [0.14, 0.13, 0.112], [0, 0, FACE_ANGLE], 0.10));
  // cheek
  const cheek = facePoint(0.25, -0.048);
  out.push(ellipsoid([cheek[0], cheek[1], 0], [0.125, 0.10, 0.09], [0, 0, FACE_ANGLE], 0.09));
  // the jaw's lower edge, from the throat forward to the chin
  const jawA = facePoint(0.10, -0.128);
  const jawB = facePoint(0.57, -0.052);
  out.push(cone([jawA[0], jawA[1], 0], [jawB[0], jawB[1], 0], 0.062, 0.045, 0.07));
  // brow ridge above the eyes — cattle brows protrude
  const browA = facePoint(0.18, 0.082);
  const browB = facePoint(0.32, 0.066);
  out.push(capsule([browA[0], browA[1], 0.064], [browB[0], browB[1], 0.064], 0.028, 0.05));
  out.push(capsule([browA[0], browA[1], -0.064], [browB[0], browB[1], -0.064], 0.028, 0.05));

  // horns: short, curving out and up, then tipping forward
  for (const side of SIDES) {
    out.push(cone([0.755, 1.675, 0.075 * side], [0.705, 1.735, 0.16 * side], 0.040, 0.028, 0.03));
    out.push(cone([0.705, 1.735, 0.16 * side], [0.728, 1.762, 0.235 * side], 0.028, 0.012, 0.03));
  }

  // ears: held sideways, drooping a little
  for (const side of SIDES) {
    out.push(cone([0.76, 1.655, 0.10 * side], [0.71, 1.63, 0.26 * side], 0.058, 0.017, 0.035));
  }
  // eye sockets (eyeballs are separate meshes)
  const eye = facePoint(0.30, 0.012);
  out.push(subtract(sphere([eye[0], eye[1], 0.086], 0.032, 0.02), 0.014));
  out.push(subtract(sphere([eye[0], eye[1], -0.086], 0.032, 0.02), 0.014));

  // nostrils: dimples on the broad muzzle
  // nostrils: dimples on the broad muzzle
  const nostril = facePoint(0.55, 0.005);
  out.push(subtract(ellipsoid([nostril[0], nostril[1], 0.062], [0.034, 0.045, 0.03], [0, 0.3, 0], 0.018), 0.02));
  out.push(subtract(ellipsoid([nostril[0], nostril[1], -0.062], [0.034, 0.045, 0.03], [0, -0.3, 0], 0.018), 0.02));
  // mouth line
  const mouth = facePoint(0.53, -0.052);
  out.push(subtract(capsule([mouth[0], mouth[1], 0.058], [mouth[0], mouth[1], -0.058], 0.012, 0.02), 0.025));
  return out;
}

/* ------------------------------------------------------------------ *
 * Limbs — shorter and thicker than the horse's, with cloven hooves
 * ------------------------------------------------------------------ */

const TOE_GAP = 0.022;

function legPrims(side: number, front: boolean): Prim[] {
  const z = (front ? 0.16 : 0.165) * side;
  const s = (x: number, y: number): Vec3 => [x, y, z];
  if (front) {
    return [
      // shoulder mass, merged into the chest
      ellipsoid([0.36, 1.06, z], [0.125, 0.17, 0.10], [0, 0, 0.22], 0.16),
      // upper leg
      cone(s(0.38, 0.98), s(0.40, 0.55), 0.125, 0.065, 0.06),
      // knee
      sphere(s(0.402, 0.53), 0.064, 0.03),
      // cannon
      cone(s(0.402, 0.50), s(0.406, 0.18), 0.055, 0.044, 0.02),
      // fetlock
      sphere(s(0.406, 0.165), 0.054, 0.02),
      // pastern
      cone(s(0.406, 0.15), s(0.41, 0.09), 0.047, 0.05, 0.02),
      // cloven hoof: two toes side by side
      cone([0.412, 0.082, z + TOE_GAP], [0.416, 0.012, z + TOE_GAP], 0.040, 0.048, 0.014),
      cone([0.412, 0.082, z - TOE_GAP], [0.416, 0.012, z - TOE_GAP], 0.040, 0.048, 0.014),
    ];
  }
  return [
    // quarter / thigh mass
    ellipsoid([-0.46, 1.02, z], [0.22, 0.21, 0.13], [0, 0, 0.18], 0.24),
    // gaskin
    cone(s(-0.52, 0.90), s(-0.625, 0.51), 0.115, 0.056, 0.06),
    // hock
    sphere(s(-0.635, 0.485), 0.056, 0.03),
    // the point of the hock, sticking back
    ellipsoid([-0.695, 0.525, z], [0.034, 0.048, 0.028], [0, 0, -0.3], 0.015),
    // cannon, dropping down and slightly forward
    cone(s(-0.632, 0.455), s(-0.604, 0.20), 0.046, 0.038, 0.018),
    sphere(s(-0.603, 0.18), 0.048, 0.02),
    cone(s(-0.602, 0.165), s(-0.60, 0.095), 0.044, 0.048, 0.018),
    // cloven hoof
    cone([-0.598, 0.09, z + TOE_GAP], [-0.596, 0.012, z + TOE_GAP], 0.038, 0.046, 0.014),
    cone([-0.598, 0.09, z - TOE_GAP], [-0.596, 0.012, z - TOE_GAP], 0.038, 0.046, 0.014),
  ];
}

/* ------------------------------------------------------------------ *
 * Udder
 * ------------------------------------------------------------------ */

function udderPrims(): Prim[] {
  const out: Prim[] = [
    // the main mass between the hind legs, rising into the belly
    ellipsoid([-0.42, 0.52, 0], [0.18, 0.155, 0.135], null, 0.10),
    // the rear attachment, rising towards the perineum
    ellipsoid([-0.51, 0.52, 0], [0.09, 0.12, 0.11], null, 0.08),
  ];
  // four teats
  for (const x of [-0.35, -0.47]) {
    for (const side of SIDES) {
      out.push(cone([x, 0.37, 0.062 * side], [x - 0.006, 0.295, 0.066 * side], 0.023, 0.017, 0.015));
    }
  }
  return out;
}

/** The whole cow, as a primitive list in rest pose. */
export function cowPrims(): Prim[] {
  const prims: Prim[] = [];
  prims.push(...trunkPrims());
  for (const side of SIDES) {
    prims.push(...legPrims(side, true));
    prims.push(...legPrims(side, false));
  }
  prims.push(...udderPrims());
  prims.push(...neckPrims());
  prims.push(...headPrims());
  return prims;
}

export function buildCowSdf(): Sdf {
  return compile(cowPrims());
}

/** Rest-pose joint positions — the rig's ground truth. */
export function cowJoints(): Joints {
  return {
    frontL: {
      root: [0.38, 1.02, -0.15],
      mid: [0.40, 0.53, -0.15],
      fetlock: [0.405, 0.165, -0.15],
      coronet: [0.41, 0.085, -0.15],
    },
    frontR: {
      root: [0.38, 1.02, 0.15],
      mid: [0.40, 0.53, 0.15],
      fetlock: [0.405, 0.165, 0.15],
      coronet: [0.41, 0.085, 0.15],
    },
    hindL: {
      root: [-0.46, 1.04, -0.16],
      mid: [-0.63, 0.48, -0.15],
      fetlock: [-0.603, 0.18, -0.15],
      coronet: [-0.60, 0.09, -0.15],
    },
    hindR: {
      root: [-0.46, 1.04, 0.16],
      mid: [-0.63, 0.48, 0.15],
      fetlock: [-0.603, 0.18, 0.15],
      coronet: [-0.60, 0.09, 0.15],
    },
    pelvis: [-0.52, 1.10, 0],
    spine: [-0.05, 1.10, 0],
    chest: [0.28, 1.08, 0],
    neck1: [0.12, 1.26, 0],
    neck2: [0.42, 1.48, 0],
    head: [0.78, 1.66, 0],
    muzzle: facePoint(0.66, -0.03),
    tail1: [-1.0, 1.22, 0],
    tail2: [-1.02, 0.95, 0],
    tail3: [-1.03, 0.68, 0],
    earL: [0.755, 1.655, -0.105],
    earR: [0.755, 1.655, 0.105],
    scapula: [0.18, 1.32, 0],
    earTipL: [0.705, 1.625, -0.265],
    earTipR: [0.705, 1.625, 0.265],
  };
}

export const COW_BOUNDS: { min: Vec3; max: Vec3 } = {
  min: [-1.28, -0.05, -0.42],
  max: [1.58, 1.88, 0.42],
};

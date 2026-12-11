/**
 * Horse anatomy, expressed as signed distance field primitives.
 *
 * Units are metres, in a 16hh (1.63 m at the withers) horse's proportions.
 * X points forward (the horse faces +X), Y up, Z to the horse's right.
 *
 * The trunk and neck are lofted chains of elliptical sections — that is how a
 * body reads in silhouette, and it keeps topline, barrel and flank under
 * independent control. Limbs are tapered cones; the head is a chain of
 * sections along the face axis.
 *
 * Conformation landmarks (side view, x/y):
 *   withers       0.25 / 1.63      croup         -0.52 / 1.63
 *   point of shoulder 0.45 / 1.14  point of buttock -0.90 / 1.27
 *   girth         0.30 / 0.97      flank         -0.40 / 1.10
 *   carpus        0.47 / 0.58      hock          -0.80 / 0.58
 *   fetlock       0.48 / 0.23      coronet        0.49 / 0.095
 *   poll          0.94 / 1.95      muzzle         1.35 / 1.47
 */

import { capsule, compile, cone, ellipsoid, sphere, subtract, xloft, type AxisSection, type Prim, type Sdf } from "../core/sdf";

export type Vec3 = [number, number, number];

export interface LegJoints {
  root: Vec3;
  mid: Vec3;
  fetlock: Vec3;
  coronet: Vec3;
}

export interface Joints {
  frontL: LegJoints;
  frontR: LegJoints;
  hindL: LegJoints;
  hindR: LegJoints;
  pelvis: Vec3;
  spine: Vec3;
  chest: Vec3;
  neck1: Vec3;
  neck2: Vec3;
  head: Vec3;
  muzzle: Vec3;
  tail1: Vec3;
  tail2: Vec3;
  tail3: Vec3;
  earL: Vec3;
  earR: Vec3;
  /** top of the shoulder blade, where the scapula bone starts (defaults to the horse's) */
  scapula?: Vec3;
  /** where each ear points (defaults to the horse's upright ears) */
  earTipL?: Vec3;
  earTipR?: Vec3;
}

const SIDES = [1, -1] as const;

/* ------------------------------------------------------------------ *
 * Lofting
 * ------------------------------------------------------------------ */

type Section = {
  /** centre of the cross-section */
  c: Vec3;
  /** half height (top-bottom) and half width (side-side) */
  ry: number;
  rz: number;
  /** rotation of the section about Z (radians) */
  rot?: number;
  /** override for how far this section's ellipsoid reaches along X */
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
 * The trunk, as a lofted surface: each row is (x, topline, underline,
 * half-width, superellipse exponent). Because the surface *is* these
 * numbers, the croup and buttock lines are authored instead of emerging
 * from blended masses. b2 (the underline) is what opens the gap between the
 * hindquarter and the leg.
 */
const BODY_LOFT: AxisSection[] = [
  { x: 0.64, cy: 1.30, cz: 0, a: 0.10, b: 0.13, b2: 0.13, n: 2.45 }, // breast
  { x: 0.56, cy: 1.30, cz: 0, a: 0.14, b: 0.25, b2: 0.26, n: 2.45 },
  { x: 0.44, cy: 1.29, cz: 0, a: 0.168, b: 0.28, b2: 0.26, n: 2.45 }, // chest
  { x: 0.30, cy: 1.30, cz: 0, a: 0.182, b: 0.325, b2: 0.30, n: 2.45 }, // withers / girth
  { x: 0.10, cy: 1.30, cz: 0, a: 0.192, b: 0.30, b2: 0.29, n: 2.45 }, // barrel
  { x: -0.10, cy: 1.30, cz: 0, a: 0.194, b: 0.295, b2: 0.285, n: 2.45 },
  { x: -0.30, cy: 1.315, cz: 0, a: 0.19, b: 0.275, b2: 0.255, n: 2.45 }, // loin
  { x: -0.50, cy: 1.335, cz: 0, a: 0.18, b: 0.285, b2: 0.235, n: 2.45 },
  { x: -0.62, cy: 1.35, cz: 0, a: 0.172, b: 0.27, b2: 0.215, n: 2.45 }, // croup
  { x: -0.76, cy: 1.36, cz: 0, a: 0.16, b: 0.225, b2: 0.2, n: 2.45 }, // buttock
  { x: -0.88, cy: 1.355, cz: 0, a: 0.128, b: 0.165, b2: 0.165, n: 2.45 }, // point of buttock
  { x: -0.95, cy: 1.355, cz: 0, a: 0.085, b: 0.105, b2: 0.115, n: 2.45 }, // tail head
  { x: -1.00, cy: 1.355, cz: 0, a: 0.05, b: 0.06, b2: 0.07, n: 2.45 },
];

/** Withers, crest and throat are separate so they can read as ridges. */
function trunkPrims(): Prim[] {
  const out: Prim[] = [xloft(BODY_LOFT, 0.12)];
  // withers ridge
  out.push(capsule([0.14, 1.60, 0], [0.36, 1.625, 0], 0.055, 0.13));
  // shoulder blades — the sloped mass in front of the barrel
  out.push(ellipsoid([0.42, 1.30, 0.135], [0.19, 0.235, 0.075], [0, 0, 0.55], 0.15));
  out.push(ellipsoid([0.42, 1.30, -0.135], [0.19, 0.235, 0.075], [0, 0, 0.55], 0.15));
  // the back muscles along the spine behind the withers
  out.push(capsule([0.14, 1.48, 0], [-0.44, 1.50, 0], 0.075, 0.10));
  // pectoral mass under the chest, in front of the elbows
  for (const side of SIDES) {
    out.push(ellipsoid([0.58, 1.04, 0.075 * side], [0.10, 0.12, 0.08], [0, 0, 0.1], 0.09));
  }
  // hindquarter: the two masses that give the croup its width
  for (const side of SIDES) {
    out.push(ellipsoid([-0.58, 1.40, 0.115 * side], [0.24, 0.19, 0.115], [0, 0, 0.12], 0.12));
  }
  // hamstrings behind the thigh
  for (const side of SIDES) {
    out.push(cone([-0.80, 1.28, 0.10 * side], [-0.76, 0.98, 0.145 * side], 0.11, 0.07, 0.09));
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Neck and head
 * ------------------------------------------------------------------ */

const NECK_ANGLE = 0.66;
const NECK: Section[] = [
  sec(0.25, 1.63, 1.16, 0.185, NECK_ANGLE),
  sec(0.47, 1.78, 1.30, 0.175, NECK_ANGLE),
  sec(0.66, 1.90, 1.44, 0.16, NECK_ANGLE),
  sec(0.83, 1.99, 1.61, 0.135, NECK_ANGLE),
  sec(0.94, 2.03, 1.745, 0.112, NECK_ANGLE),
];

function neckPrims(): Prim[] {
  const out = loft(NECK, 4, 0.16, 0.10);
  // crest: a soft ridge along the top line of the neck
  out.push(capsule([0.26, 1.615, 0], [0.95, 1.99, 0], 0.075, 0.17));
  // throat: fill under the neck where it meets the chest
  out.push(ellipsoid([0.48, 1.36, 0], [0.24, 0.20, 0.155], [0, 0, 0.5], 0.19));
  // the neck thickens where it leaves the chest (brachiocephalus)
  out.push(ellipsoid([0.40, 1.46, 0], [0.20, 0.19, 0.16], [0, 0, NECK_ANGLE * 0.4], 0.16));
  return out;
}

/** The face axis: from the poll, 52° below horizontal. */
const FACE_ANGLE = -0.9076;
const FACE_DIR: Vec3 = [Math.cos(FACE_ANGLE), Math.sin(FACE_ANGLE), 0];
const POLL: Vec3 = [0.98, 1.98, 0];

/** A point `along` the face axis, `up` perpendicular to it. */
function facePoint(along: number, up: number): Vec3 {
  const nx = -Math.sin(FACE_ANGLE);
  const ny = Math.cos(FACE_ANGLE);
  return [POLL[0] + FACE_DIR[0] * along + nx * up, POLL[1] + FACE_DIR[1] * along + ny * up, 0];
}

function headPrims(): Prim[] {
  const out: Prim[] = [];
  // sections along the face axis: along, halfThickness, halfWidth, blend
  const face: Array<[number, number, number, number]> = [
    [0.0, 0.088, 0.09, 0.09], // poll
    [0.16, 0.115, 0.092, 0.10], // brow
    [0.33, 0.095, 0.072, 0.11], // mid face (dished)
    [0.455, 0.082, 0.058, 0.10], // nose bridge
    [0.552, 0.075, 0.05, 0.08], // muzzle
  ];
  for (const [along, ry, rz, k] of face) {
    const c = facePoint(along, 0);
    out.push(ellipsoid([c[0], c[1], 0], [0.115, ry, rz], [0, 0, FACE_ANGLE], k));
  }
  // jowl: the big round mass behind the jaw
  const jowl = facePoint(0.085, -0.088);
  out.push(ellipsoid([jowl[0], jowl[1], 0], [0.15, 0.15, 0.108], [0, 0, FACE_ANGLE], 0.10));
  // cheek
  const cheek = facePoint(0.30, -0.055);
  out.push(ellipsoid([cheek[0], cheek[1], 0], [0.122, 0.112, 0.086], [0, 0, FACE_ANGLE], 0.09));
  // the jaw's lower edge, from the throat forward to the chin
  const jawEdgeA = facePoint(0.12, -0.138);
  const jawEdgeB = facePoint(0.53, -0.044);
  out.push(cone([jawEdgeA[0], jawEdgeA[1], 0], [jawEdgeB[0], jawEdgeB[1], 0], 0.046, 0.03, 0.03));
  // the cheekbone runs from under the eye back to the jaw hinge
  const cheekA = facePoint(0.235, -0.062);
  const cheekB = facePoint(0.10, -0.105);
  out.push(cone([cheekA[0], cheekA[1], 0], [cheekB[0], cheekB[1], 0], 0.026, 0.022, 0.022));
  // brow ridge above the eye
  for (const side of SIDES) {
    const bA = facePoint(0.20, 0.036);
    const bB = facePoint(0.10, 0.028);
    out.push(ellipsoid([(bA[0] + bB[0]) / 2, (bA[1] + bB[1]) / 2, 0.076 * side], [0.036, 0.011, 0.018], [0, 0, FACE_ANGLE], 0.04));
  }
  // lower jaw line
  const jawA = facePoint(0.085, -0.137);
  const jawB = facePoint(0.585, -0.046);
  out.push(cone([jawA[0], jawA[1], 0], [jawB[0], jawB[1], 0], 0.066, 0.044, 0.08));
  // nose end
  // the nose ends in a rounded button, not a ball
  const nose = facePoint(0.582, 0.008);
  out.push(ellipsoid([nose[0], nose[1], 0], [0.032, 0.038, 0.042], [0, 0, FACE_ANGLE], 0.04));

  // ears
  out.push(cone([0.95, 2.015, 0.052], [0.878, 2.255, 0.082], 0.058, 0.008, 0.03));
  out.push(cone([0.95, 2.015, -0.052], [0.878, 2.255, -0.082], 0.058, 0.008, 0.03));
  // the cup of each ear, scooped out of the front face
  const earCup = (s: number): number[] => [0.956, 2.085, 0.054 * s];
  out.push(subtract(ellipsoid(earCup(1), [0.032, 0.055, 0.018], [0, 0.18, 0], 0.012), 0.02));
  out.push(subtract(ellipsoid(earCup(-1), [0.032, 0.055, 0.018], [0, -0.18, 0], 0.012), 0.02));

  // eye sockets (eyeballs are separate meshes)
  const eye = facePoint(0.175, 0.012);
  out.push(subtract(sphere([eye[0], eye[1], 0.088], 0.034, 0.02), 0.014));
  out.push(subtract(sphere([eye[0], eye[1], -0.088], 0.034, 0.02), 0.014));

  // nostrils: shallow dimples on the surface only — cutting deeper hollows
  // the muzzle out from the inside
  const nostril = facePoint(0.5, 0.008);
  out.push(subtract(ellipsoid([nostril[0], nostril[1], 0.062], [0.030, 0.040, 0.026], [0, 0.3, 0], 0.012), 0.012));
  out.push(subtract(ellipsoid([nostril[0], nostril[1], -0.062], [0.030, 0.040, 0.026], [0, -0.3, 0], 0.012), 0.012));

  // mouth line
  const mouth = facePoint(0.6, -0.038);
  out.push(subtract(capsule([mouth[0], mouth[1], 0.052], [mouth[0], mouth[1], -0.052], 0.010, 0.02), 0.018));
  return out;
}

/* ------------------------------------------------------------------ *
 * Limbs
 * ------------------------------------------------------------------ */

function legPrims(side: number, front: boolean): Prim[] {
  const z = (front ? 0.175 : 0.18) * side;
  const s = (x: number, y: number): Vec3 => [x, y, z];
  if (front) {
    return [
      // shoulder mass, merged into the chest
      ellipsoid([0.435, 1.25, z], [0.125, 0.195, 0.095], [0, 0, 0.22], 0.16),
      // triceps: the mass that slides under the skin behind the scapula
      ellipsoid([0.36, 1.06, z], [0.12, 0.16, 0.072], [0, 0, 0.35], 0.09),
      // forearm
      cone(s(0.45, 1.17), s(0.47, 0.61), 0.155, 0.07, 0.07),
      // forearm muscle on the upper half
      ellipsoid([0.472, 0.90, z], [0.06, 0.13, 0.058], [0, 0, 0.05], 0.06),
      // elbow: the point of the arm
      ellipsoid([0.435, 0.62, z], [0.055, 0.07, 0.048], [0, 0, 0.2], 0.06),
      // carpus
      sphere(s(0.472, 0.585), 0.074, 0.03),
      // the tendon ridge down the back of the cannon
      cone(s(0.455, 0.55), s(0.470, 0.26), 0.021, 0.024, 0.03),
      // cannon
      cone(s(0.475, 0.56), s(0.483, 0.25), 0.06, 0.05, 0.02),
      // fetlock
      sphere(s(0.485, 0.228), 0.063, 0.022),
      // pastern
      cone(s(0.486, 0.21), s(0.489, 0.10), 0.052, 0.06, 0.02),
      // coronary band + hoof wall
      cone(s(0.49, 0.095), s(0.493, 0.015), 0.062, 0.075, 0.015),
    ];
  }
  return [
    // quarter / thigh mass: the buttock and the stifle in one smooth form
    ellipsoid([-0.60, 1.26, z], [0.25, 0.235, 0.125], [0, 0, 0.16], 0.24),
    // gaskin (tibia)
    cone(s(-0.63, 1.08), s(-0.795, 0.575), 0.145, 0.058, 0.07),
    // stifle: the thigh-to-gaskin junction reads as a bulge
    ellipsoid([-0.56, 1.00, z], [0.07, 0.08, 0.06], [0, 0, 0.1], 0.06),
    // gaskin muscle on the upper half
    ellipsoid([-0.68, 0.90, z], [0.07, 0.13, 0.06], [0, 0, -0.08], 0.06),
    // achilles: the tendon running into the point of hock
    cone(s(-0.79, 0.94), s(-0.856, 0.60), 0.05, 0.026, 0.04),
    // point of hock
    sphere(s(-0.80, 0.555), 0.062, 0.03),
    // the calcaneus, sticking back from the joint
    ellipsoid([-0.856, 0.605, z], [0.036, 0.05, 0.028], [0, 0, -0.3], 0.015),
    ellipsoid([-0.822, 0.60, z], [0.05, 0.055, 0.042], [0, 0, 0.25], 0.03),
    // cannon
    cone(s(-0.802, 0.53), s(-0.786, 0.22), 0.046, 0.038, 0.018),
    sphere(s(-0.782, 0.198), 0.05, 0.02),
    cone(s(-0.781, 0.182), s(-0.777, 0.088), 0.042, 0.048, 0.018),
    cone(s(-0.775, 0.082), s(-0.772, 0.012), 0.05, 0.062, 0.014),
  ];
}

/** The whole horse, as a primitive list in rest pose. */
export function horsePrims(): Prim[] {
  const prims: Prim[] = [];
  prims.push(...trunkPrims());
  for (const side of SIDES) {
    prims.push(...legPrims(side, true));
    prims.push(...legPrims(side, false));
  }
  prims.push(...neckPrims());
  prims.push(...headPrims());
  return prims;
}

export function buildSdf(): Sdf {
  return compile(horsePrims());
}

/** Rest-pose joint positions — the rig's ground truth. */
export function joints(): Joints {
  return {
    frontL: {
      root: [0.45, 1.20, -0.16],
      mid: [0.475, 0.545, -0.155],
      fetlock: [0.49, 0.198, -0.15],
      coronet: [0.495, 0.082, -0.15],
    },
    frontR: {
      root: [0.45, 1.20, 0.16],
      mid: [0.475, 0.545, 0.155],
      fetlock: [0.49, 0.198, 0.15],
      coronet: [0.495, 0.082, 0.15],
    },
    hindL: {
      root: [-0.52, 1.28, -0.165],
      mid: [-0.80, 0.555, -0.15],
      fetlock: [-0.782, 0.198, -0.15],
      coronet: [-0.777, 0.082, -0.15],
    },
    hindR: {
      root: [-0.52, 1.28, 0.165],
      mid: [-0.80, 0.555, 0.15],
      fetlock: [-0.782, 0.198, 0.15],
      coronet: [-0.777, 0.082, 0.15],
    },
    pelvis: [-0.58, 1.31, 0],
    spine: [-0.05, 1.29, 0],
    chest: [0.34, 1.27, 0],
    neck1: [0.30, 1.45, 0],
    neck2: [0.62, 1.71, 0],
    head: [0.95, 1.96, 0],
    muzzle: [1.35, 1.50, 0],
    tail1: [-1.0, 1.44, 0],
    tail2: [-1.07, 1.24, 0],
    tail3: [-1.09, 0.97, 0],
    earL: [0.935, 2.07, -0.062],
    earR: [0.935, 2.07, 0.062],
  };
}

export const SDF_BOUNDS: { min: Vec3; max: Vec3 } = {
  min: [-1.26, -0.05, -0.42],
  max: [1.52, 2.30, 0.42],
};

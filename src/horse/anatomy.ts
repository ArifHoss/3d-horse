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

import { box, capsule, compile, cone, ellipsoid, sphere, subtract, xloft, type AxisSection, type Prim, type Sdf } from "../core/sdf";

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
  // x, centreline Y, (cz), half-width Z (a), top above centre (b), underline
  // below centre (b2), superellipse exponent (n: 2=round, higher=flatter).
  // Proportions follow the reference photographs: the trunk is as long as the
  // horse is tall (point of shoulder to point of buttock ≈ 1.63 m), the barrel
  // is deep and round at the girth and the underline rises into the flank, so
  // the belly is a slung curve and the legs stay long. a widens through the
  // rib cage and narrows again over the loin.
  { x: 0.87, cy: 1.270, cz: 0, a: 0.070, b: 0.150, b2: 0.150, n: 2.2 }, // breast point
  { x: 0.80, cy: 1.265, cz: 0, a: 0.125, b: 0.245, b2: 0.255, n: 2.3 }, // breast
  { x: 0.70, cy: 1.262, cz: 0, a: 0.166, b: 0.318, b2: 0.330, n: 2.4 }, // chest, girth front
  { x: 0.56, cy: 1.258, cz: 0, a: 0.190, b: 0.337, b2: 0.342, n: 2.4 }, // girth
  { x: 0.40, cy: 1.253, cz: 0, a: 0.208, b: 0.357, b2: 0.360, n: 2.35 }, // rib cage
  { x: 0.20, cy: 1.252, cz: 0, a: 0.222, b: 0.372, b2: 0.362, n: 2.3 }, // barrel (widest)
  { x: 0.02, cy: 1.256, cz: 0, a: 0.224, b: 0.368, b2: 0.366, n: 2.3 }, // barrel, belly lowest
  { x: -0.16, cy: 1.264, cz: 0, a: 0.218, b: 0.356, b2: 0.354, n: 2.35 }, // ribs to loin
  { x: -0.32, cy: 1.282, cz: 0, a: 0.207, b: 0.336, b2: 0.332, n: 2.45 }, // flank (belly rising)
  { x: -0.46, cy: 1.312, cz: 0, a: 0.193, b: 0.302, b2: 0.292, n: 2.5 }, // loin
  { x: -0.58, cy: 1.325, cz: 0, a: 0.180, b: 0.292, b2: 0.272, n: 2.55 }, // croup
  { x: -0.70, cy: 1.298, cz: 0, a: 0.160, b: 0.294, b2: 0.278, n: 2.6 }, // hip
  { x: -0.82, cy: 1.262, cz: 0, a: 0.120, b: 0.262, b2: 0.262, n: 2.6 }, // buttock
  { x: -0.92, cy: 1.250, cz: 0, a: 0.070, b: 0.215, b2: 0.220, n: 2.6 }, // tail head
];

/** Withers, crest and throat are separate so they can read as ridges. */
function trunkPrims(): Prim[] {
  const out: Prim[] = [xloft(BODY_LOFT, 0.12)];
  // withers ridge: a defined spine of bone rising above the shoulder blades,
  // tallest just behind the neck base and running back over the rib cage. A
  // tight blend (k) keeps it reading as a ridge, not a lump.
  // withers: the bony ridge where the neck's ligament anchors, standing a
  // little proud of the shoulder blades behind it and fading into the back
  out.push(capsule([0.10, 1.588, 0], [0.34, 1.575, 0], 0.048, 0.10));
  // shoulder blades — the scapula plane, sloping DOWN and FORWARD from the
  // withers to the point of shoulder (a horse's reach lives in this slope), and
  // thin, so it reads as a plane on the front of the barrel rather than a ball
  for (const s of SIDES) {
    out.push(ellipsoid([0.52, 1.335, 0.150 * s], [0.225, 0.195, 0.062], [0, 0, -0.85], 0.13));
    // the point of shoulder: the knob at the bottom of that slope
    out.push(ellipsoid([0.70, 1.075, 0.155 * s], [0.072, 0.085, 0.070], [0, 0, 0.1], 0.075));
  }
  // croup midline: a shallow groove down the top of the croup splits the two
  // gluteal masses, so the rump reads as a sloping plane with a spine instead
  // of a single ball
  out.push(subtract(capsule([-0.42, 1.612, 0], [-0.86, 1.475, 0], 0.012, 0.04), 0.05));
  // tail dock: the skin-covered, tapering base of the tail. It leaves the TOP
  // of the buttocks, continuing the croup line, and is carried slightly away
  // from the body. The tail hair roots on this.
  out.push(cone([-0.88, 1.462, 0], [-1.01, 1.28, 0], 0.055, 0.030, 0.05));
  return out;
}

/* ------------------------------------------------------------------ *
 * Neck and head
 * ------------------------------------------------------------------ */

const NECK_ANGLE = 0.70;
const NECK: Section[] = [
  // Long and well arched: the base is deep where it ties into the shoulder, the
  // crest carries height, and the throat narrows toward the jowl. Sections are
  // tilted to the neck's axis so the loft stays a tube, not a stack of discs.
  sec(0.30, 1.60, 1.14, 0.175, NECK_ANGLE),
  sec(0.44, 1.72, 1.30, 0.168, NECK_ANGLE),
  sec(0.60, 1.83, 1.50, 0.152, NECK_ANGLE),
  sec(0.76, 1.92, 1.68, 0.132, NECK_ANGLE),
  sec(0.90, 1.99, 1.82, 0.112, NECK_ANGLE),
  sec(1.00, 2.03, 1.90, 0.095, NECK_ANGLE),
];

function neckPrims(): Prim[] {
  const out = loft(NECK, 4, 0.145, 0.10);
  // crest: the arched topline of the neck, where the mane roots. Heavier at the
  // base, where the neck's muscle sits, and slimmer toward the poll — two
  // capsules so the arch curves instead of running straight
  out.push(capsule([0.30, 1.565, 0], [0.64, 1.815, 0], 0.072, 0.15));
  out.push(capsule([0.64, 1.815, 0], [1.00, 2.005, 0], 0.050, 0.13));
  // muscular base where the neck ties into the shoulder
  out.push(ellipsoid([0.38, 1.42, 0], [0.20, 0.24, 0.170], [0, 0, 0.45], 0.16));
  // throat: fill under the neck where it meets the chest
  out.push(ellipsoid([0.58, 1.36, 0], [0.245, 0.205, 0.152], [0, 0, 0.5], 0.19));
  // jugular groove: the shallow seam along the lower side of the neck between
  // the muscles, running from the throatlatch forward and down to the chest
  for (const s of SIDES) {
    out.push(subtract(capsule([0.86, 1.74, 0.105 * s], [0.42, 1.36, 0.130 * s], 0.014, 0.04), 0.045));
  }
  return out;
}

/** The face axis: from the poll, 50° below horizontal. */
const FACE_ANGLE = -0.8727;
const FACE_DIR: Vec3 = [Math.cos(FACE_ANGLE), Math.sin(FACE_ANGLE), 0];
const POLL: Vec3 = [1.02, 2.02, 0];
/** A point `along` the face axis, `up` perpendicular to it. */
function facePoint(along: number, up: number): Vec3 {
  const nx = -Math.sin(FACE_ANGLE);
  const ny = Math.cos(FACE_ANGLE);
  return [POLL[0] + FACE_DIR[0] * along + nx * up, POLL[1] + FACE_DIR[1] * along + ny * up, 0];
}

/**
 * Skin landmarks on the face, shared so the carves in the field and the meshes
 * placed on top of it (the eyeballs, the nostril flare morph) cannot drift apart
 * when the head's proportions change.
 */
export function eyeCentre(side: number): Vec3 {
  const p = facePoint(0.19, 0);
  return [p[0], p[1], 0.086 * side];
}

export function nostrilCentre(side: number): Vec3 {
  const p = facePoint(0.5, -0.012);
  return [p[0], p[1], 0.047 * side];
}

/**
 * The head, built as a real horse's head reads: a wedge skull (broad flat
 * forehead, straight nasal bone, narrow muzzle), flat round masseters on the
 * jaw, a facial crest, a socketed eye under a brow, a squared muzzle with
 * front-facing comma nostrils, separated lips and chin, a carved throatlatch,
 * and leaf-shaped cupped ears. Every landmark is named so the shape stays
 * tunable.
 */
function headPrims(): Prim[] {
  const out: Prim[] = [];
  const RZ = FACE_ANGLE;
  // point `along` the face axis, `up` perpendicular, offset `z` to the side
  const fp = (along: number, up: number, z = 0): Vec3 => {
    const c = facePoint(along, up);
    return [c[0], c[1], z];
  };

  // ---- wedge skull: a chain of sections down the face axis ----
  // [along, up, rx(along), ry(thickness), rz(half-width), k]. The forehead is
  // broad and flat (wide rz); the face tapers to a narrow muzzle; the nasal
  // bone carries a touch of convexity (up > 0) between the eyes and the nose.
  const face: Array<[number, number, number, number, number, number]> = [
    [0.02, 0.0, 0.10, 0.088, 0.078, 0.08], // crown / poll
    [0.145, 0.006, 0.11, 0.09, 0.088, 0.09], // forehead (broad, flat)
    [0.27, 0.0, 0.10, 0.077, 0.072, 0.09], // below the eyes
    [0.38, 0.006, 0.093, 0.063, 0.059, 0.07], // nasal bone (slightly convex)
    [0.47, 0.004, 0.085, 0.056, 0.052, 0.06], // nose bridge
    [0.545, -0.004, 0.066, 0.053, 0.05, 0.05], // muzzle root
  ];
  for (const [along, up, rx, ry, rz, k] of face) {
    const c = fp(along, up);
    out.push(ellipsoid(c, [rx, ry, rz], [0, 0, RZ], k));
  }

  for (const s of SIDES) {
    // ---- masseter: the big flat round jaw muscle on the rear of the head.
    // It widens the cheek (the head is widest here from the front) and its
    // lower-rear edge forms the jawline.
    out.push(ellipsoid(fp(0.135, -0.045, 0.05 * s), [0.125, 0.125, 0.06], [0, 0, RZ], 0.08));
    // ---- facial crest: a bony ridge running forward from below the eye about
    // a third of the way down the face.
    out.push(cone(fp(0.225, -0.028, 0.062 * s), fp(0.40, -0.012, 0.048 * s), 0.014, 0.008, 0.012));
    // slight hollow just under the crest
    out.push(subtract(ellipsoid(fp(0.31, -0.06, 0.055 * s), [0.06, 0.03, 0.03], [0, 0, RZ], 0.03), 0.02));
    // ---- brow ridge: the bony arch above and behind the eye
    out.push(ellipsoid(fp(0.12, 0.052, 0.078 * s), [0.052, 0.03, 0.045], [0, 0, RZ], 0.04));
  }

  // ---- lower jaw: the curved jawline from the throat angle to the chin ----
  for (const s of SIDES) {
    out.push(cone(fp(0.06, -0.15, 0.055 * s), fp(0.50, -0.055, 0.03 * s), 0.052, 0.028, 0.05));
  }
  // chin / underside fill between the jaws, back of the muzzle
  out.push(cone(fp(0.42, -0.05, 0), fp(0.555, -0.03, 0), 0.05, 0.04, 0.05));

  // ---- squared muzzle: a soft rounded box, not a sphere ----
  out.push(box(fp(0.552, -0.006), [0.056, 0.052, 0.052], [0, 0, RZ], 0.05));

  // ---- muzzle features: upper lip, lower lip, mouth line, chin ----
  // upper lip: the rounded top of the muzzle front
  out.push(ellipsoid(fp(0.57, 0.006), [0.04, 0.036, 0.047], [0, 0, RZ], 0.04));
  // lower lip
  out.push(ellipsoid(fp(0.585, -0.042), [0.036, 0.03, 0.04], [0, 0, RZ], 0.035));
  // chin: a small rounded prominence below the lower lip (with the chin groove
  // left between them by the gap)
  out.push(ellipsoid(fp(0.545, -0.085), [0.034, 0.03, 0.034], [0, 0, RZ], 0.03));
  for (const s of SIDES) {
    // mouth line: a carved seam running back ~9 cm along the side of the muzzle
    out.push(subtract(capsule(fp(0.57, -0.022, 0.028 * s), fp(0.45, -0.018, 0.044 * s), 0.006, 0.015), 0.02));
  }

  // ---- eyes: socket + the eyeball/lid meshes are added in horse.ts ----
  for (const s of SIDES) {
    const eye = eyeCentre(s);
    // socket: a shallow recess so the eyeball sits in the head, not on it
    out.push(subtract(ellipsoid([eye[0], eye[1] + 0.004, eye[2] * 0.99], [0.045, 0.05, 0.045], [0, 0, RZ], 0.02), 0.018));
  }

  // ---- nostrils: big comma/C-shaped openings low at the FRONT of the muzzle,
  // angled forward and outward, each inside a flared rim (the nostril wing) ----
  for (const s of SIDES) {
    const n = nostrilCentre(s);
    // flared rim: the raised ala wrapping the opening
    out.push(ellipsoid([n[0], n[1], n[2]], [0.036, 0.05, 0.03], [0, 0.35 * s, RZ], 0.03));
    // the round base of the comma, a deep dark opening facing forward
    out.push(subtract(ellipsoid([n[0] + 0.004, n[1], n[2] + 0.004 * s], [0.02, 0.024, 0.024], [0, 0.4 * s, RZ], 0.012), 0.02));
    // the tail of the comma, a slit curling up and back toward the bridge
    out.push(subtract(ellipsoid([n[0] - 0.006, n[1] + 0.03, n[2] + 0.002 * s], [0.01, 0.026, 0.015], [0, 0.4 * s, RZ + 0.4], 0.01), 0.014));
  }

  // ---- throatlatch: the hollow where the jaw separates from the neck ----
  out.push(subtract(ellipsoid([0.86, 1.84, 0], [0.085, 0.11, 0.125], [0, 0, 0.3], 0.05), 0.05));

  // ---- ears: leaf-shaped shells, broad and cupped, opening forward, sitting
  // on top of the poll with the tips curving inward. The thin axis runs
  // front-to-back so the leaf reads broad from the front and the cup faces
  // forward; a touch of outward splay and back-lean sets them on the head. ----
  for (const s of SIDES) {
    const ec: Vec3 = [1.052, 2.078, 0.058 * s];
    const earEuler: [number, number, number] = [0.16 * s, -0.12 * s, 0.1];
    // the leaf: thin front-to-back (rx), tall (ry), wide (rz)
    out.push(ellipsoid(ec, [0.021, 0.098, 0.037], earEuler, 0.022));
    // hollow the front face into a forward-opening cup
    out.push(subtract(ellipsoid([ec[0] + 0.018, ec[1] + 0.004, ec[2] - 0.003 * s], [0.016, 0.08, 0.029], earEuler, 0.012), 0.016));
    // the tip curls inward (toward the other ear)
    out.push(ellipsoid([1.035, 2.175, 0.046 * s], [0.016, 0.03, 0.024], earEuler, 0.014));
  }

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
      // upper arm: the triceps mass filling the space between the point of
      // shoulder and the elbow, tied into the chest
      ellipsoid([0.66, 1.19, z * 0.94], [0.135, 0.20, 0.100], [0, 0, -0.20], 0.14),
      // forearm — muscular at the top (behind the radius), tapering to the knee
      cone(s(0.685, 1.10), s(0.705, 0.60), 0.122, 0.058, 0.06),
      // carpus (knee): broader than the cannon above and below it, with a
      // forward-facing knob — the joint you can find by touch on a real horse
      ellipsoid([0.708, 0.575, z], [0.062, 0.075, 0.058], [0, 0, 0.05], 0.03),
      // cannon — slim, vertical, flat at the sides, wider from the front
      cone(s(0.712, 0.55), s(0.718, 0.245), 0.050, 0.043, 0.02),
      // flexor tendon: the cord running down the back of the cannon, set off
      // from the bone by a groove so the lower leg reads as sinew, not a tube
      cone(s(0.686, 0.53), s(0.696, 0.25), 0.019, 0.016, 0.02),
      // fetlock: broader than the cannon, knuckling over the pastern
      sphere(s(0.720, 0.225), 0.058, 0.022),
      // pastern: short, sloping forward
      cone(s(0.722, 0.205), s(0.726, 0.105), 0.050, 0.056, 0.02),
      // coronet: the crisp band where hair stops and horn begins
      cone(s(0.727, 0.105), s(0.730, 0.075), 0.057, 0.060, 0.010),
      // hoof wall: a wedge, sloped at the toe and square at the heel, longer
      // than it is wide (front hooves are rounder, hind hooves narrower)
      cone(s(0.730, 0.075), s(0.745, 0.004), 0.058, 0.064, 0.012),
      ellipsoid([0.752, 0.028, z], [0.082, 0.044, 0.062], [0, 0, 0], 0.012),
    ];
  }
  return [
    // flank: bridges the barrel's narrowing rib cage into the thigh, so the
    // side of the body has no gap where the two masses meet
    ellipsoid([-0.38, 1.10, z * 0.90], [0.15, 0.17, 0.080], [0, 0, 0.15], 0.10),
    // ---- the hindquarter, built as distinct muscles instead of one ball ----
    // thigh: the big muscle mass that fills the hip and carries the croup down
    // to the stifle. It bulges OUT (in z) below the hip, not upward — the croup
    // plane above it comes from the body loft.
    ellipsoid([-0.66, 1.17, z * 0.82], [0.205, 0.235, 0.115], [0, 0, -0.15], 0.09),
    // point of buttock (tuber ischii): a rounded rear prominence, crisp blend
    ellipsoid([-0.905, 1.075, z * 0.62], [0.064, 0.082, 0.066], [0, 0, 0.2], 0.11),
    // hamstring: runs from the point of buttock down the back of the thigh to
    // the gaskin, flattening the rear outline seen from the side
    cone(s(-0.92, 1.02), s(-0.805, 0.68), 0.098, 0.068, 0.05),
    // stifle: forward and low near the belly line, a visible bump
    ellipsoid([-0.57, 0.995, z * 0.95], [0.082, 0.105, 0.072], [0, 0, 0.1], 0.06),
    // gaskin (tibia) — the muscular second thigh, bulging in and out, tapering
    // to the hock
    cone(s(-0.68, 1.00), s(-0.735, 0.60), 0.112, 0.055, 0.06),
    ellipsoid([-0.715, 0.85, z], [0.072, 0.130, 0.078], [0, 0, 0.12], 0.05), // gaskin belly
    // ---- hock: an angular joint, flat-sided, with a point sticking back ----
    ellipsoid([-0.735, 0.565, z], [0.052, 0.062, 0.048], [0, 0, 0.1], 0.02),
    // point of hock (calcaneal tuber) projecting up and back
    cone(s(-0.742, 0.575), s(-0.800, 0.630), 0.028, 0.020, 0.012),
    // cannon — short, slim, vertical, with a clean narrowing out of the hock
    cone(s(-0.737, 0.53), s(-0.728, 0.24), 0.045, 0.040, 0.016),
    // flexor tendon down the back of the hind cannon
    cone(s(-0.770, 0.51), s(-0.756, 0.25), 0.017, 0.014, 0.02),
    sphere(s(-0.724, 0.22), 0.055, 0.02),
    cone(s(-0.722, 0.20), s(-0.719, 0.10), 0.046, 0.052, 0.018),
    cone(s(-0.718, 0.10), s(-0.719, 0.075), 0.053, 0.056, 0.010),
    cone(s(-0.719, 0.075), s(-0.708, 0.004), 0.056, 0.060, 0.012),
    ellipsoid([-0.702, 0.028, z], [0.076, 0.042, 0.058], [0, 0, 0], 0.012),
  ];
}

/**
 * Bony landmarks and the flank hollow of the hindquarter that read best as
 * separate, crisp additions (point of hip) or carves (flank). Placed per side.
 */
function hindquarterPrims(side: number): Prim[] {
  const z = 0.18 * side;
  return [
    // point of hip (tuber coxae): a bony prominence thrown out to the side at
    // the top of the croup. A broad blend makes it a swelling of the hip, not
    // a disc sitting on the skin.
    ellipsoid([-0.505, 1.425, 0.150 * side], [0.070, 0.062, 0.088], [0, 0.22 * side, 0.08], 0.16),
    // flank hollow: a soft, shallow concavity high in front of the stifle,
    // where the belly tucks up under the loin. Kept shallow so it reads as a
    // hollow, not a crater.
    // The flank hollow is left to the loft's tuck-up. Both a deep carve at
    // body-width and a shallow dish showed as a dented ring on the barrel:
    // at this mesh resolution a subtracted primitive near the skin reads as a
    // crater, not as a shadow.
  ];
}

/** The whole horse, as a primitive list in rest pose. */
export function horsePrims(): Prim[] {
  const prims: Prim[] = [];
  prims.push(...trunkPrims());
  for (const side of SIDES) {
    prims.push(...legPrims(side, true));
    prims.push(...legPrims(side, false));
    prims.push(...hindquarterPrims(side));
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
      root: [0.660, 1.190, -0.16],
      mid: [0.708, 0.575, -0.155],
      fetlock: [0.720, 0.212, -0.155],
      coronet: [0.727, 0.092, -0.155],
    },
    frontR: {
      root: [0.660, 1.190, 0.16],
      mid: [0.708, 0.575, 0.155],
      fetlock: [0.720, 0.212, 0.155],
      coronet: [0.727, 0.092, 0.155],
    },
    hindL: {
      root: [-0.630, 1.200, -0.165],
      mid: [-0.735, 0.565, -0.15],
      fetlock: [-0.724, 0.212, -0.15],
      coronet: [-0.718, 0.092, -0.15],
    },
    hindR: {
      root: [-0.630, 1.200, 0.165],
      mid: [-0.735, 0.565, 0.15],
      fetlock: [-0.724, 0.212, 0.15],
      coronet: [-0.718, 0.092, 0.15],
    },
    pelvis: [-0.62, 1.30, 0],
    spine: [-0.05, 1.30, 0],
    chest: [0.36, 1.28, 0],
    neck1: [0.38, 1.43, 0],
    neck2: [0.70, 1.72, 0],
    head: POLL,
    muzzle: facePoint(0.60, 0),
    tail1: [-0.90, 1.47, 0],
    tail2: [-0.98, 1.25, 0],
    tail3: [-1.01, 0.98, 0],
    earL: [0.975, 2.085, -0.062],
    earR: [0.975, 2.085, 0.062],
  };
}

export const SDF_BOUNDS: { min: Vec3; max: Vec3 } = {
  min: [-1.30, -0.05, -0.44],
  max: [1.58, 2.34, 0.44],
};

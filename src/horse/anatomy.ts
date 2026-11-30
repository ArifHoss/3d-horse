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
  // The barrel is deep and round: the underline drops to its lowest just
  // behind the girth and rises again toward the flank, so the belly reads as
  // a slung curve instead of a flat tube. a widens through the rib cage.
  { x: 0.64, cy: 1.295, cz: 0, a: 0.105, b: 0.145, b2: 0.145, n: 2.6 }, // breast
  { x: 0.56, cy: 1.25, cz: 0, a: 0.150, b: 0.27, b2: 0.27, n: 2.55 }, // lower chest
  { x: 0.44, cy: 1.245, cz: 0, a: 0.178, b: 0.325, b2: 0.325, n: 2.5 }, // chest
  { x: 0.30, cy: 1.25, cz: 0, a: 0.200, b: 0.355, b2: 0.35, n: 2.45 }, // girth
  { x: 0.12, cy: 1.235, cz: 0, a: 0.226, b: 0.375, b2: 0.375, n: 2.35 }, // barrel (belly lowest)
  { x: -0.08, cy: 1.245, cz: 0, a: 0.230, b: 0.365, b2: 0.365, n: 2.35 }, // barrel / spring of rib
  { x: -0.28, cy: 1.285, cz: 0, a: 0.224, b: 0.325, b2: 0.315, n: 2.45 }, // flank (belly rising)
  { x: -0.46, cy: 1.325, cz: 0, a: 0.206, b: 0.295, b2: 0.275, n: 2.5 }, // loin
  { x: -0.62, cy: 1.355, cz: 0, a: 0.176, b: 0.275, b2: 0.215, n: 2.6 }, // croup
  { x: -0.76, cy: 1.36, cz: 0, a: 0.160, b: 0.235, b2: 0.20, n: 2.7 }, // buttock
  { x: -0.88, cy: 1.355, cz: 0, a: 0.128, b: 0.17, b2: 0.165, n: 2.75 }, // point of buttock
  { x: -0.95, cy: 1.355, cz: 0, a: 0.085, b: 0.108, b2: 0.115, n: 2.75 }, // tail head
  { x: -1.00, cy: 1.355, cz: 0, a: 0.05, b: 0.06, b2: 0.07, n: 2.75 },
];

/** Withers, crest and throat are separate so they can read as ridges. */
function trunkPrims(): Prim[] {
  const out: Prim[] = [xloft(BODY_LOFT, 0.12)];
  // withers ridge: a defined spine of bone rising above the shoulder blades,
  // tallest just behind the neck base and running back over the rib cage. A
  // tight blend (k) keeps it reading as a ridge, not a lump.
  out.push(capsule([0.06, 1.665, 0], [0.30, 1.635, 0], 0.042, 0.085));
  out.push(capsule([-0.04, 1.63, 0], [0.12, 1.65, 0], 0.05, 0.11)); // fade into the back
  // shoulder blades — the sloped scapula plane in front of the barrel, set a
  // touch lower than the withers so the ridge stands proud of them
  out.push(ellipsoid([0.42, 1.27, 0.145], [0.20, 0.25, 0.072], [0, 0, 0.6], 0.15));
  out.push(ellipsoid([0.42, 1.27, -0.145], [0.20, 0.25, 0.072], [0, 0, 0.6], 0.15));
  // croup midline: a shallow groove down the top of the croup splits the two
  // gluteal masses, so the rump reads as a sloping plane with a spine instead
  // of a single ball
  out.push(subtract(capsule([-0.46, 1.648, 0], [-0.90, 1.47, 0], 0.012, 0.04), 0.05));
  // tail dock: the skin-covered, tapering base of the tail. It leaves the TOP
  // of the buttocks, continuing the croup line, and is carried slightly away
  // from the body. The tail hair roots on this.
  out.push(cone([-0.92, 1.455, 0], [-1.05, 1.3, 0], 0.056, 0.032, 0.05));
  return out;
}

/* ------------------------------------------------------------------ *
 * Neck and head
 * ------------------------------------------------------------------ */

const NECK_ANGLE = 0.66;
const NECK: Section[] = [
  sec(0.27, 1.62, 1.19, 0.158, NECK_ANGLE),
  sec(0.49, 1.755, 1.315, 0.15, NECK_ANGLE),
  sec(0.67, 1.865, 1.455, 0.138, NECK_ANGLE),
  sec(0.83, 1.952, 1.63, 0.12, NECK_ANGLE),
  sec(0.94, 1.99, 1.755, 0.1, NECK_ANGLE),
];

function neckPrims(): Prim[] {
  const out = loft(NECK, 4, 0.145, 0.10);
  // crest: a soft ridge along the top line of the neck (the mane sits here),
  // heavier toward the base so the neck thickens where it meets the shoulder
  out.push(capsule([0.26, 1.615, 0], [0.95, 1.99, 0], 0.06, 0.17));
  // muscular base where the neck ties into the shoulder
  out.push(ellipsoid([0.30, 1.45, 0], [0.19, 0.22, 0.165], [0, 0, 0.45], 0.16));
  // throat: fill under the neck where it meets the chest
  out.push(ellipsoid([0.48, 1.38, 0], [0.235, 0.195, 0.15], [0, 0, 0.5], 0.19));
  // jugular groove: the shallow seam along the lower side of the neck between
  // the muscles, running from the throatlatch forward and down to the chest
  for (const s of SIDES) {
    out.push(subtract(capsule([0.74, 1.6, 0.11 * s], [0.34, 1.34, 0.125 * s], 0.014, 0.04), 0.045));
  }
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
    const eye = fp(0.19, 0.0, 0.086 * s);
    // socket: a shallow recess so the eyeball sits in the head, not on it
    out.push(subtract(ellipsoid([eye[0], eye[1] + 0.004, eye[2] * 0.99], [0.045, 0.05, 0.045], [0, 0, RZ], 0.02), 0.018));
  }

  // ---- nostrils: big comma/C-shaped openings low at the FRONT of the muzzle,
  // angled forward and outward, each inside a flared rim (the nostril wing) ----
  for (const s of SIDES) {
    const n = fp(0.5, -0.012, 0.047 * s);
    // flared rim: the raised ala wrapping the opening
    out.push(ellipsoid([n[0], n[1], n[2]], [0.036, 0.05, 0.03], [0, 0.35 * s, RZ], 0.03));
    // the round base of the comma, a deep dark opening facing forward
    out.push(subtract(ellipsoid([n[0] + 0.004, n[1], n[2] + 0.004 * s], [0.02, 0.024, 0.024], [0, 0.4 * s, RZ], 0.012), 0.02));
    // the tail of the comma, a slit curling up and back toward the bridge
    out.push(subtract(ellipsoid([n[0] - 0.006, n[1] + 0.03, n[2] + 0.002 * s], [0.01, 0.026, 0.015], [0, 0.4 * s, RZ + 0.4], 0.01), 0.014));
  }

  // ---- throatlatch: the hollow where the jaw separates from the neck ----
  out.push(subtract(ellipsoid([0.80, 1.80, 0], [0.085, 0.11, 0.125], [0, 0, 0.3], 0.05), 0.05));

  // ---- ears: leaf-shaped shells, broad and cupped, opening forward, sitting
  // on top of the poll with the tips curving inward. The thin axis runs
  // front-to-back so the leaf reads broad from the front and the cup faces
  // forward; a touch of outward splay and back-lean sets them on the head. ----
  for (const s of SIDES) {
    const ec: Vec3 = [0.922, 2.135, 0.055 * s];
    const earEuler: [number, number, number] = [0.16 * s, -0.12 * s, 0.1];
    // the leaf: thin front-to-back (rx), tall (ry), wide (rz)
    out.push(ellipsoid(ec, [0.021, 0.098, 0.037], earEuler, 0.022));
    // hollow the front face into a forward-opening cup
    out.push(subtract(ellipsoid([ec[0] + 0.018, ec[1] + 0.004, ec[2] - 0.003 * s], [0.016, 0.08, 0.029], earEuler, 0.012), 0.016));
    // the tip curls inward (toward the other ear)
    out.push(ellipsoid([0.905, 2.23, 0.044 * s], [0.016, 0.03, 0.024], earEuler, 0.014));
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
      // upper arm / shoulder mass, merged into the chest
      ellipsoid([0.435, 1.24, z], [0.135, 0.215, 0.105], [0, 0, 0.22], 0.16),
      // point of shoulder: the bony knob at the front of the shoulder where
      // the scapula meets the arm
      ellipsoid([0.47, 1.15, z * 0.82], [0.06, 0.075, 0.062], [0, 0, 0.1], 0.08),
      // forearm — muscular at the top (behind the radius), tapering to the knee
      cone(s(0.45, 1.16), s(0.472, 0.60), 0.175, 0.078, 0.08),
      // carpus (knee): broader than the cannon above and below it
      sphere(s(0.474, 0.585), 0.084, 0.03),
      // cannon — slim with flat sides, short and vertical
      cone(s(0.478, 0.555), s(0.485, 0.245), 0.058, 0.05, 0.02),
      // flexor tendon: the cord running down the back of the cannon, set off
      // from the bone by a groove so the lower leg reads as sinew, not a tube
      cone(s(0.443, 0.54), s(0.455, 0.255), 0.019, 0.016, 0.02),
      // fetlock: broader than the cannon
      sphere(s(0.487, 0.225), 0.07, 0.022),
      // pastern
      cone(s(0.488, 0.205), s(0.491, 0.10), 0.055, 0.062, 0.02),
      // coronary band + hoof wall (flares toward the ground)
      cone(s(0.492, 0.095), s(0.495, 0.012), 0.064, 0.082, 0.015),
    ];
  }
  return [
    // flank: bridges the barrel's narrowing rib cage into the thigh, so the
    // side of the body has no gap where the two masses meet
    ellipsoid([-0.33, 1.16, z * 0.93], [0.14, 0.175, 0.085], [0, 0, 0.15], 0.1),
    // ---- the hindquarter, built as distinct muscles instead of one ball ----
    // upper thigh / gluteal mass: fills hip to stifle. Centre sits LOW so the
    // croup plane comes from the body loft above it, not from this dome.
    ellipsoid([-0.565, 1.12, z * 0.78], [0.225, 0.265, 0.135], [0, 0, 0.12], 0.04),
    // point of buttock (tuber ischii): a rounded rear prominence, crisp blend
    ellipsoid([-0.895, 1.255, z * 0.62], [0.082, 0.1, 0.082], [0, 0, 0.2], 0.06),
    // hamstring: runs from the point of buttock down the back of the thigh to
    // the gaskin, flattening the rear outline seen from the side
    cone(s(-0.885, 1.2), s(-0.80, 0.72), 0.115, 0.082, 0.05),
    // stifle: forward and low near the belly line, a visible bump
    ellipsoid([-0.44, 0.985, z * 0.95], [0.085, 0.115, 0.075], [0, 0, 0.1], 0.06),
    // gaskin (tibia) — the muscular second thigh, bulging in and out, tapering
    // to the hock
    cone(s(-0.58, 1.02), s(-0.80, 0.585), 0.155, 0.064, 0.07),
    ellipsoid([-0.70, 0.84, z], [0.075, 0.14, 0.085], [0, 0, 0.16], 0.05), // gaskin belly
    // ---- hock: an angular joint, flat-sided, with a point sticking back ----
    sphere(s(-0.805, 0.57), 0.058, 0.02),
    // point of hock (calcaneal tuber) projecting up and back
    cone(s(-0.808, 0.58), s(-0.862, 0.64), 0.03, 0.02, 0.012),
    ellipsoid([-0.835, 0.6, z], [0.05, 0.062, 0.04], [0, 0, 0.3], 0.02), // hock body, flat sides
    // cannon — short, slim, vertical, with a clean narrowing out of the hock
    cone(s(-0.806, 0.52), s(-0.788, 0.215), 0.047, 0.04, 0.016),
    // flexor tendon down the back of the hind cannon
    cone(s(-0.842, 0.5), s(-0.823, 0.225), 0.017, 0.014, 0.02),
    sphere(s(-0.784, 0.195), 0.055, 0.02),
    cone(s(-0.783, 0.18), s(-0.778, 0.086), 0.045, 0.05, 0.018),
    cone(s(-0.776, 0.08), s(-0.773, 0.01), 0.052, 0.066, 0.014),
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
    ellipsoid([-0.495, 1.47, 0.175 * side], [0.075, 0.07, 0.10], [0, 0.22 * side, 0.08], 0.11),
    // flank hollow: a soft, shallow concavity high in front of the stifle,
    // where the belly tucks up under the loin. Kept shallow so it reads as a
    // hollow, not a crater.
    subtract(ellipsoid([-0.33, 1.19, z], [0.14, 0.16, 0.045], [0, 0, 0.18], 0.09), 0.035),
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

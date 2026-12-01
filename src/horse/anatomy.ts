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
  //
  // Read off the reference photograph in withers heights (H = 1.63 m):
  // withers 1.00H, belly line 0.55H, chest depth 0.45H, croup 0.99H, and the
  // trunk (point of shoulder to point of buttock) 1.02H. The topline is a
  // single authored curve — withers, the dip of the back, the rise of the
  // croup and the fall of the buttock — because on a real horse that line is
  // continuous, and any separate ridge primitive breaks it into steps.
  { x: 0.86, cy: 1.300, cz: 0, a: 0.062, b: 0.140, b2: 0.140, n: 2.2 }, // breast point
  { x: 0.79, cy: 1.295, cz: 0, a: 0.120, b: 0.240, b2: 0.250, n: 2.3 }, // breast
  { x: 0.69, cy: 1.290, cz: 0, a: 0.164, b: 0.330, b2: 0.300, n: 2.4 }, // chest / girth front
  { x: 0.55, cy: 1.285, cz: 0, a: 0.190, b: 0.355, b2: 0.320, n: 2.4 }, // girth
  { x: 0.40, cy: 1.280, cz: 0, a: 0.206, b: 0.372, b2: 0.330, n: 2.35 }, // rib cage
  { x: 0.22, cy: 1.278, cz: 0, a: 0.216, b: 0.352, b2: 0.322, n: 2.3 }, // barrel, deepest
  { x: 0.04, cy: 1.282, cz: 0, a: 0.218, b: 0.330, b2: 0.318, n: 2.3 }, // barrel, back dips here
  { x: -0.14, cy: 1.292, cz: 0, a: 0.213, b: 0.335, b2: 0.310, n: 2.35 }, // last rib
  { x: -0.30, cy: 1.312, cz: 0, a: 0.203, b: 0.342, b2: 0.300, n: 2.45 }, // flank
  { x: -0.44, cy: 1.340, cz: 0, a: 0.192, b: 0.335, b2: 0.300, n: 2.5 }, // loin
  { x: -0.56, cy: 1.360, cz: 0, a: 0.184, b: 0.318, b2: 0.278, n: 2.55 }, // croup, highest
  { x: -0.68, cy: 1.345, cz: 0, a: 0.170, b: 0.300, b2: 0.272, n: 2.6 }, // hip
  { x: -0.80, cy: 1.310, cz: 0, a: 0.140, b: 0.270, b2: 0.262, n: 2.6 }, // buttock
  { x: -0.90, cy: 1.280, cz: 0, a: 0.096, b: 0.230, b2: 0.238, n: 2.6 }, // point of buttock
  { x: -0.96, cy: 1.268, cz: 0, a: 0.055, b: 0.180, b2: 0.195, n: 2.6 }, // tail head
];

/** Withers, crest and throat are separate so they can read as ridges. */
function trunkPrims(): Prim[] {
  // 0.06: enough to keep the authored topline a single surface, tight enough
  // that the girth, the flank and the croup still read as separate planes.
  const out: Prim[] = [xloft(BODY_LOFT, 0.06)];
  // croup groove: a shallow seam down the top of the croup between the two
  // gluteal masses. Shallow and wide, so it shades the split instead of
  // cutting a canyon into the back.
  out.push(subtract(capsule([-0.50, 1.640, 0], [-0.84, 1.545, 0], 0.010, 0.06), 0.045));
  // ---- form the loft is too coarse to hold on its own ----
  // These are SWELLS, not ornaments: each sits mostly inside the trunk and
  // raises the skin by about a centimetre across a wide area, blended at
  // 0.11–0.13. At that blend they cannot cross the surface and come back, and
  // they are what gives the shoulder blade, the rib spring and the flank their
  // read.
  for (const s of SIDES) {
    // scapula: a flat plate sloping down and forward behind the shoulder
    out.push(ellipsoid([0.56, 1.36, 0.120 * s], [0.200, 0.170, 0.032], [0, 0, -0.80], 0.16));
    // ribs three: shallow springing bands along the barrel
    out.push(ellipsoid([0.34, 1.22, 0.184 * s], [0.055, 0.150, 0.034], [0, 0, 0], 0.12));
    out.push(ellipsoid([0.22, 1.20, 0.190 * s], [0.055, 0.155, 0.034], [0, 0, 0], 0.12));
    out.push(ellipsoid([0.10, 1.20, 0.190 * s], [0.055, 0.150, 0.034], [0, 0, 0], 0.12));
  }
  // pectorals: the two slabs between and in front of the forelegs. They fill
  // the floor of the chest and give the girth its depth from the front.
  for (const s of SIDES) {
    out.push(ellipsoid([0.70, 1.11, 0.075 * s], [0.115, 0.105, 0.058], [0, 0, 0.35], 0.10));
  }
  // tail dock: the skin-covered base of the tail, leaving the top of the
  // buttocks along the croup line. Tail hair roots on this.
  out.push(cone([-0.90, 1.470, 0], [-1.02, 1.285, 0], 0.050, 0.028, 0.045));
  return out;
}

/* ------------------------------------------------------------------ *
 * Neck and head
 * ------------------------------------------------------------------ */

const NECK_ANGLE = 0.62;
const NECK: Section[] = [
  // The demo horse stretches its neck forward rather than carrying the head
  // high: the crest runs 0.62 m at about 24° from the withers to the poll, and
  // the muzzle ends at 0.87H. Ours sat at 1.02H with the neck at 38°, which
  // reads as a giraffe next to it.
  sec(0.26, 1.660, 1.180, 0.162, NECK_ANGLE),
  sec(0.40, 1.745, 1.310, 0.152, NECK_ANGLE),
  sec(0.54, 1.818, 1.470, 0.140, NECK_ANGLE),
  sec(0.67, 1.878, 1.600, 0.124, NECK_ANGLE),
  sec(0.78, 1.915, 1.720, 0.106, NECK_ANGLE),
  sec(0.86, 1.940, 1.800, 0.092, NECK_ANGLE),
];

/** The crest line the mane roots on, from the withers to the poll. */
export const NECK_CREST = { x0: 0.27, y0: 1.650, x1: 0.855, y1: 1.930 };

function neckPrims(): Prim[] {
  const out = loft(NECK, 4, 0.13, 0.05);
  // crest: the arched topline, heaviest over the nuchal ligament
  out.push(capsule([0.27, 1.635, 0], [0.50, 1.780, 0], 0.050, 0.045));
  out.push(capsule([0.50, 1.780, 0], [0.68, 1.875, 0], 0.040, 0.04));
  out.push(capsule([0.68, 1.875, 0], [0.855, 1.930, 0], 0.032, 0.035));
  // tie-in into the shoulder
  out.push(ellipsoid([0.34, 1.46, 0], [0.175, 0.200, 0.150], [0, 0, 0.45], 0.075));
  // throat: the fill under the neck where it meets the chest
  out.push(ellipsoid([0.52, 1.39, 0], [0.200, 0.165, 0.130], [0, 0, 0.55], 0.085));
  for (const s of SIDES) {
    // brachiocephalicus: the long muscle down the lower side of the neck
    out.push(capsule([0.42, 1.47, 0.088 * s], [0.74, 1.74, 0.072 * s], 0.038, 0.035));
    out.push(subtract(capsule([0.70, 1.64, 0.106 * s], [0.40, 1.38, 0.114 * s], 0.010, 0.03), 0.028));
  }
  return out;
}

/** The face axis: from the poll, 47° below horizontal. */
export const FACE_ANGLE = -0.8727;
/** Design lengths below are in "head units" of this scale. */
const HEAD_LEN = 0.97;
const FACE_DIR: Vec3 = [Math.cos(FACE_ANGLE), Math.sin(FACE_ANGLE), 0];
export const POLL: Vec3 = [0.865, 1.935, 0];
/** A point `along` the face axis, `up` perpendicular to it. */
export function facePoint(along: number, up: number, z = 0): Vec3 {
  const nx = -Math.sin(FACE_ANGLE);
  const ny = Math.cos(FACE_ANGLE);
  const a = along * HEAD_LEN;
  return [POLL[0] + FACE_DIR[0] * a + nx * up, POLL[1] + FACE_DIR[1] * a + ny * up, z];
}

/**
 * Skin landmarks on the face, shared so the carves in the field and the meshes
 * placed on top of it (the eyeballs, the nostril flare morph) cannot drift apart
 * when the head's proportions change.
 */
export function eyeCentre(side: number): Vec3 {
  const p = facePoint(0.225, 0.012);
  return [p[0], p[1], 0.080 * side];
}

/** Project a rest-space point onto the face axis: along the face, and above it. */
export function faceCoords(x: number, y: number): [number, number] {
  const nx = -Math.sin(FACE_ANGLE);
  const ny = Math.cos(FACE_ANGLE);
  const dx = x - POLL[0];
  const dy = y - POLL[1];
  return [(dx * FACE_DIR[0] + dy * FACE_DIR[1]) / HEAD_LEN, dx * nx + dy * ny];
}

export function nostrilCentre(side: number): Vec3 {
  const p = facePoint(0.500, -0.018);
  return [p[0], p[1], 0.046 * side];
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
  // point `along` the face axis, `up` perpendicular to it, offset `z` sideways
  const fp = (along: number, up: number, z = 0): Vec3 => {
    const c = facePoint(along, up);
    return [c[0], c[1], z];
  };

  // ---- the skull: a wedge, not a tube ----
  // A broad, flat forehead; the widest point at the eyes; a slightly dished
  // face; a fine muzzle. [along, up, rx(along), ry(thickness), rz(half-width),
  // k]. Blends are 0.016–0.03: on a 9 cm-wide face a 0.05 blend erases the
  // shape it is meant to join, which is what the old head did.
  const face: Array<[number, number, number, number, number, number]> = [
    [0.010, 0.006, 0.100, 0.098, 0.076, 0.030], // crown, between the ears
    [0.120, 0.010, 0.110, 0.100, 0.088, 0.030], // forehead
    [0.225, 0.000, 0.104, 0.090, 0.092, 0.026], // eyes, widest of the skull
    [0.330, 0.002, 0.098, 0.076, 0.076, 0.022], // below the eye
    [0.420, 0.002, 0.090, 0.063, 0.058, 0.020], // nasal bone
    [0.500, -0.002, 0.080, 0.056, 0.050, 0.018], // nose bridge
    [0.552, -0.010, 0.070, 0.052, 0.046, 0.016], // muzzle root
  ];
  for (const [along, up, rx, ry, rz, k] of face) {
    out.push(ellipsoid(fp(along, up), [rx, ry, rz], [0, 0, RZ], k));
  }

  for (const s of SIDES) {
    // ---- jowl (masseter). On a horse this is the WIDEST part of the head and
    // it hangs BELOW the jawline — that lower lobe is the curve you read in
    // profile. The old one sat forward and high inside the skull, which left
    // the head a smooth wedge with no cheek at all.
    out.push(ellipsoid(fp(0.115, -0.072, 0.072 * s), [0.120, 0.120, 0.058], [0, 0, RZ], 0.030));
    out.push(ellipsoid(fp(0.070, -0.148, 0.050 * s), [0.078, 0.066, 0.044], [0, 0, RZ + 0.22], 0.034));
    // ---- cheek groove: the seam between the cheekbone above and the jowl
    // below. Without this carve the two masses read as one smooth wedge; this
    // is the line that gives the head a cheek.
    out.push(subtract(capsule(fp(0.080, -0.018, 0.088 * s), fp(0.250, -0.060, 0.066 * s), 0.011, 0.030), 0.030));
    // ---- cheekbone (zygomatic arch): the ridge above that groove, running
    // from under the eye back to the ear, proud enough to catch light along its
    // top edge from the front three-quarter
    out.push(capsule(fp(0.085, 0.014, 0.092 * s), fp(0.255, -0.010, 0.078 * s), 0.019, 0.022));
    // ---- brow: the bony arch over the eye, forward of the socket
    out.push(capsule(fp(0.130, 0.052, 0.048 * s), fp(0.205, 0.046, 0.076 * s), 0.020, 0.020));
    // ---- eye socket: a shallow recess so the eyeball sits IN the skull
    const eye = eyeCentre(s);
    out.push(subtract(ellipsoid([eye[0], eye[1] + 0.002, eye[2] * 0.97], [0.038, 0.042, 0.038], [0, 0, RZ], 0.02), 0.016));
    // ---- mandible: the heavy jaw line, widest at the throat and tapering to
    // the chin; it is what the jowl sits on
    out.push(cone(fp(0.095, -0.140, 0.056 * s), fp(0.495, -0.050, 0.028 * s), 0.050, 0.023, 0.030));
    // ---- facial crest: the bony ridge running forward below the eye
    out.push(cone(fp(0.255, -0.030, 0.058 * s), fp(0.400, -0.014, 0.044 * s), 0.013, 0.008, 0.014));
    // ---- nostrils ------------------------------------------------------
    // A horse's nostril is a COMMA: a round opening at the bottom-front
    // curling back and up toward the nasal bone, set inside a raised ala (the
    // wing of the nose) that flares outward and down. The old one was a round
    // hole punched into a box.
    const nc = nostrilCentre(s);
    const nAng = 0.42 * s; // splay outward
    // ala: the raised fold, wrapped around the outside and below the opening
    out.push(ellipsoid([nc[0] - 0.004, nc[1] - 0.004, nc[2] + 0.006 * s],
      [0.034, 0.044, 0.026], [0, nAng, RZ], 0.016));
    // the round part of the comma, opening forward
    out.push(subtract(ellipsoid([nc[0] + 0.008, nc[1] - 0.008, nc[2] + 0.001 * s],
      [0.022, 0.026, 0.021], [0, nAng, RZ], 0.010), 0.012));
    // the tail of the comma, curling up and back along the nasal bone
    out.push(subtract(capsule(
      [nc[0] + 0.002, nc[1] - 0.002, nc[2] * 0.92],
      fp(0.462, 0.030, (Math.abs(nc[2]) - 0.010) * s), 0.0085, 0.010), 0.012));
    // and a deeper pocket behind the opening, so the nostril has depth instead
    // of being a dent in the skin
    out.push(subtract(ellipsoid([nc[0] - 0.014, nc[1] - 0.006, nc[2] + 0.002 * s],
      [0.015, 0.016, 0.013], [0, nAng, RZ], 0.014), 0.014));
    // ---- mouth line: a carved seam from the corner forward to the lips ----
    out.push(subtract(capsule(fp(0.470, -0.030, 0.040 * s), fp(0.552, -0.020, 0.026 * s), 0.0045, 0.012), 0.014));
  }

  // ---- underside of the jaw: fill between the two mandibles ----
  out.push(cone(fp(0.400, -0.044, 0), fp(0.545, -0.024, 0), 0.048, 0.036, 0.028));

  // ---- muzzle ---------------------------------------------------------
  // Not a box: the bone narrows behind the lips, so the profile is a soft
  // hourglass, and the front squares off only at the lips themselves.
  const muzzle: Array<[number, number, number, number, number, number]> = [
    [0.450, -0.004, 0.056, 0.053, 0.056, 0.020], // behind the nostrils
    [0.505, -0.010, 0.050, 0.050, 0.058, 0.018],
    [0.550, -0.016, 0.040, 0.046, 0.056, 0.015], // the lip block
  ];
  for (const [along, up, rx, ry, rz, k] of muzzle) {
    out.push(ellipsoid(fp(along, up), [rx, ry, rz], [0, 0, RZ], k));
  }
  // upper lip: two lobes with a shallow philtrum cleft between them
  for (const s of SIDES) {
    out.push(ellipsoid(fp(0.562, -0.006, 0.020 * s), [0.028, 0.024, 0.034], [0, 0, RZ], 0.014));
  }
  out.push(subtract(capsule(fp(0.586, -0.006), fp(0.548, -0.012), 0.004, 0.009), 0.012));
  // lower lip: one rounded pad, set back under the upper lip
  out.push(ellipsoid(fp(0.556, -0.040), [0.030, 0.022, 0.044], [0, 0, RZ], 0.014));
  // chin, with the chin groove between it and the lower lip
  out.push(ellipsoid(fp(0.508, -0.076), [0.030, 0.024, 0.040], [0, 0, RZ], 0.014));
  out.push(subtract(capsule(fp(0.544, -0.058), fp(0.498, -0.060), 0.006, 0.009), 0.016));

  // ---- throatlatch: the hollow where the jaw separates from the neck ----
  out.push(subtract(ellipsoid(fp(0.030, -0.190), [0.055, 0.085, 0.100], [0, 0, 0.3], 0.04), 0.042));

  // ---- ears: tapered cupped leaves standing on the crown, tilted out and
  // back. Built as three stacked sections along one axis: the old ear put its
  // tip on an offset and carved a hole through the leaf, so at close range it
  // read as three lumps and a hole.
  for (const s of SIDES) {
    const base: Vec3 = [POLL[0] - 0.004, POLL[1] + 0.070, 0.058 * s];
    const euler: [number, number, number] = [0.10 * s, -0.34 * s, 0.12 * s];
    const step: Vec3 = [0.004, 0.052, 0.004 * s];
    const at = (n: number): Vec3 => [base[0] + step[0] * n, base[1] + step[1] * n, base[2] + step[2] * n];
    // lower third, middle third, tip: each narrower than the last
    out.push(ellipsoid(at(0), [0.026, 0.046, 0.050], euler, 0.022));
    out.push(ellipsoid(at(1), [0.023, 0.044, 0.044], euler, 0.018));
    out.push(ellipsoid(at(2), [0.017, 0.038, 0.030], euler, 0.014));
    out.push(ellipsoid(at(2.6), [0.011, 0.026, 0.018], euler, 0.011));
    // scoop the forward face into a shallow cup, well inside the leaf's width
    out.push(subtract(ellipsoid([at(1)[0] + 0.009, at(1)[1], at(1)[2] - 0.002 * s], [0.008, 0.054, 0.015], euler, 0.012), 0.014));
  }

  return out;
}

/* ------------------------------------------------------------------ *
 * Limbs
 * ------------------------------------------------------------------ */

/**
 * A limb as one chain of sections.
 *
 * A leg is a single surface in which the knee and the fetlock are local
 * widenings, not joints bolted onto a cone. Building them as separate
 * primitives gave beads at the knee and the fetlock and a seam ring where each
 * one met the shaft.
 */
function limb(points: Array<[number, number, number]>, z: number, k = 0.028): Prim[] {
  const out: Prim[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, ay, ar] = points[i];
    const [bx, by, br] = points[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.round(len / 0.018));
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      const e = t * t * (3 - 2 * t);
      const r = ar + (br - ar) * e;
      out.push(
        ellipsoid(
          [ax + (bx - ax) * t, ay + (by - ay) * t, z],
          // deeper front-to-back than it is wide, as every horse's leg is
          [r * 1.12, 0.026, r * 0.9],
          [0, 0, 0],
          k,
        ),
      );
    }
  }
  const [lx, ly, lr] = points[points.length - 1];
  out.push(ellipsoid([lx, ly, z], [lr * 1.12, 0.026, lr * 0.9], [0, 0, 0], k));
  return out;
}

function legPrims(side: number, front: boolean): Prim[] {
  const z = (front ? 0.175 : 0.18) * side;
  const s = (x: number, y: number): Vec3 => [x, y, z];
  if (front) {
    return [
      // upper arm: the triceps mass between the point of shoulder and the
      // elbow, tied into the chest, and the elbow's rear swell above the
      // forearm — what makes the leg read as hung on a shoulder
      ellipsoid([0.70, 1.19, z * 0.94], [0.140, 0.205, 0.100], [0, 0, -0.20], 0.06),
      ellipsoid([0.63, 1.02, z * 0.88], [0.075, 0.105, 0.070], [0, 0, 0.25], 0.09),
      // elbow → forearm → knee → cannon → fetlock → pastern → coronet → hoof
      ...limb(
        [
          [0.700, 1.160, 0.112],
          [0.726, 1.020, 0.096],
          [0.746, 0.800, 0.070],
          [0.754, 0.610, 0.055],
          [0.757, 0.550, 0.049],
          [0.762, 0.500, 0.043],
          [0.766, 0.300, 0.040],
          [0.769, 0.225, 0.052],
          [0.772, 0.165, 0.045],
          [0.778, 0.112, 0.049],
        ],
        z,
      ),
      // coronet: the band where the coat stops, and the hoof wall flaring from
      // it to a flat sole. Horn has a hard edge; blending it in at 3 cm melted
      // the hoof into the pastern.
      cone(s(0.779, 0.108), s(0.783, 0.078), 0.050, 0.058, 0.014),
      cone(s(0.783, 0.078), s(0.802, 0.002), 0.058, 0.075, 0.016),
      // flexor tendon: the cord down the back of the cannon, set off by a groove
      cone(s(0.736, 0.52), s(0.748, 0.25), 0.021, 0.017, 0.018),
    ];
  }
  return [
    // flank: bridges the barrel's narrowing rib cage into the thigh
    ellipsoid([-0.38, 1.10, z * 0.90], [0.15, 0.17, 0.080], [0, 0, 0.15], 0.045),
    // thigh: the big muscle mass, blending into the croup above at 8.5 cm
    ellipsoid([-0.640, 1.190, 0.135 * side], [0.190, 0.225, 0.098], [0, 0, -0.15], 0.085),
    // hamstring: from under the point of buttock down the back of the thigh
    cone(s(-0.905, 1.05), s(-0.815, 0.70), 0.085, 0.062, 0.05),
    // stifle: forward and low near the belly line
    ellipsoid([-0.57, 0.995, z * 0.95], [0.082, 0.105, 0.072], [0, 0, 0.1], 0.03),
    // gaskin → hock → cannon → fetlock → pastern → coronet → hoof
    ...limb(
      [
        [-0.660, 1.020, 0.108],
        [-0.700, 0.850, 0.086],
        [-0.726, 0.680, 0.062],
        [-0.736, 0.585, 0.055],
        [-0.734, 0.520, 0.045],
        [-0.731, 0.300, 0.038],
        [-0.727, 0.225, 0.050],
        [-0.722, 0.165, 0.043],
        [-0.719, 0.112, 0.047],
      ],
      z,
    ),
    cone(s(-0.718, 0.108), s(-0.714, 0.078), 0.048, 0.055, 0.014),
    cone(s(-0.714, 0.078), s(-0.702, 0.002), 0.055, 0.068, 0.016),
    // point of hock: the calcaneal tuber projecting up and back
    cone(s(-0.742, 0.575), s(-0.800, 0.630), 0.026, 0.018, 0.014),
    // flexor tendon down the back of the hind cannon
    cone(s(-0.762, 0.50), s(-0.750, 0.25), 0.019, 0.016, 0.018),
  ];
}

/**
 * The hindquarter's muscle. A horse's haunch is two swells — the gluteal over
 * the croup and the thigh below it — and both have to stay INSIDE the loft
 * except where they are meant to bulge. Bolted-on bony landmarks (point of
 * hip, point of buttock) crossed the skin and left a pit and a lump, so the
 * bony prominences now live in the loft's own width and topline instead.
 */
function hindquarterPrims(side: number): Prim[] {
  const z = 0.135 * side;
  return [
    // thigh: the big muscle mass, bulging out below the hip and blending into
    // the croup above at 8.5 cm so it is a swell, not a dome
    ellipsoid([-0.640, 1.190, z], [0.190, 0.225, 0.098], [0, 0, -0.15], 0.085),
  ];
}

/** The whole horse, as a primitive list in rest pose. */
export function horsePrims(): Prim[] {
  const prims: Prim[] = [];
  // flat soles: everything below the ground plane is cut away, so the hooves
  // stand on the ground instead of dipping through it as rounded stumps
  prims.push(subtract(box([0, -0.60, 0], [2.0, 0.60, 2.0], [0, 0, 0], 0.014), 0.014));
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
      root: [0.710, 1.190, -0.16],
      mid: [0.758, 0.575, -0.155],
      fetlock: [0.770, 0.212, -0.155],
      coronet: [0.777, 0.092, -0.155],
    },
    frontR: {
      root: [0.710, 1.190, 0.16],
      mid: [0.758, 0.575, 0.155],
      fetlock: [0.770, 0.212, 0.155],
      coronet: [0.777, 0.092, 0.155],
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
    neck1: [0.34, 1.47, 0],
    neck2: [0.58, 1.70, 0],
    head: POLL,
    muzzle: facePoint(0.60, 0),
    tail1: [-0.90, 1.47, 0],
    tail2: [-0.98, 1.25, 0],
    tail3: [-1.01, 0.98, 0],
    earL: [0.880, 2.010, -0.055],
    earR: [0.880, 2.010, 0.055],
  };
}

export const SDF_BOUNDS: { min: Vec3; max: Vec3 } = {
  min: [-1.30, -0.05, -0.44],
  max: [1.58, 2.34, 0.44],
};

/**
 * Coat colour: base colour, dark points, white markings and the muscle sheen
 * that comes from AO. Everything is computed from the rest position, so the
 * markings are baked into the vertices and travel with the deformation.
 */

import * as THREE from "three";
import type { MeshData } from "../core/isosurface";
import { clamp, hash3, noise3, smoothstep } from "../core/math";
import { eyeCentre, faceCoords, POLL } from "./anatomy";

export interface Coat {
  id: string;
  name: string;
  body: string;
  points: string;
  mane: string;
  muzzle: string;
  hoof: string;
  /** white markings: 0..1 strength */
  socks: [number, number, number, number]; // frontL, frontR, hindL, hindR
  blaze: number;
  star: number;
}

export const COATS: Coat[] = [
  {
    id: "bay", name: "Bay",
    body: "#87522c", points: "#161010", mane: "#100c0a", muzzle: "#1d1411", hoof: "#4a443d",
    socks: [1, 0, 0, 0.55], blaze: 1, star: 0.9,
  },
  {
    id: "chestnut", name: "Chestnut",
    body: "#a2552a", points: "#8e4a22", mane: "#c06a3e", muzzle: "#77401d", hoof: "#5a4a40",
    socks: [1, 0.7, 0, 0], blaze: 1, star: 0.4,
  },
  {
    id: "black", name: "Black",
    body: "#2a2220", points: "#1c1614", mane: "#141110", muzzle: "#241d19", hoof: "#2f2b28",
    socks: [0, 0, 1, 0], blaze: 0.6, star: 0.5,
  },
  {
    id: "grey", name: "Dapple grey",
    body: "#a8a49d", points: "#87837d", mane: "#d5d1c9", muzzle: "#726e68", hoof: "#4c4842",
    socks: [0.5, 0.8, 0.5, 0.6], blaze: 0.8, star: 0.6,
  },
  {
    id: "buckskin", name: "Buckskin",
    body: "#b4834a", points: "#281d16", mane: "#1c1411", muzzle: "#30241c", hoof: "#514437",
    socks: [0, 0, 0, 0], blaze: 0, star: 0.5,
  },
];

const linear = (hex: string) => new THREE.Color(hex).convertSRGBToLinear();

/** Per-vertex colour from the rest position. */
export function coatColors(mesh: MeshData, coat: Coat): Float32Array {
  const body = linear(coat.body);
  const points = linear(coat.points);
  const muzzle = linear(coat.muzzle);
  const hoof = linear(coat.hoof);
  const white = linear("#e9e3d6");
  // a warm, pale tan for the thin-skinned ring around the eye
  const eyePale = linear("#c7a074");
  const out = new Float32Array(mesh.vertexCount * 3);

  // leg centres, for socks
  const legs: Array<[number, number, number, number]> = [
    [0.766, -0.155, coat.socks[0], 0], // front left
    [0.766, 0.155, coat.socks[1], 0], // front right
    [-0.730, -0.155, coat.socks[2], 1], // hind left
    [-0.730, 0.155, coat.socks[3], 1], // hind right
  ];
  const sockTop = [0.26, 0.22, 0.19, 0.23];

  for (let v = 0; v < mesh.vertexCount; v++) {
    const x = mesh.positions[v * 3];
    const y = mesh.positions[v * 3 + 1];
    const z = mesh.positions[v * 3 + 2];

    // start from the body colour, with a little organic variation
    let r = body.r, g = body.g, b = body.b;

    // top-to-bottom gradient: the sun bleaches the back and croup, while the
    // belly, flank and upper legs sit in their own shadow
    const vertical = smoothstep(1.02, 1.58, y);
    const lift = 0.78 + 0.3 * vertical;
    r *= lift; g *= lift; b *= lift;

    // dappling: soft rings of slightly darker coat, characteristic of bays
    const dapN = noise3(x * 13, y * 13, z * 13) + noise3(x * 27, y * 27, z * 27) * 0.5;
    const dapple = smoothstep(0.18, 0.55, Math.abs(dapN)) * 0.055;
    r *= 1 - dapple * 0.5;
    g *= 1 - dapple * 0.35;
    b *= 1 - dapple * 0.2;

    // fine hair grain
    const grain = noise3(x * 26, y * 26, z * 26) * 0.5 + noise3(x * 9, y * 9, z * 9) * 0.5;
    const grain2 = noise3(x * 60 + 4, y * 60, z * 60);
    const k = 1 + grain * 0.035 + grain2 * 0.015;
    r *= k; g *= k; b *= k;

    // dapples for greys
    if (coat.id === "grey") {
      const d = noise3(x * 16, y * 16, z * 16) + noise3(x * 34, y * 34, z * 34) * 0.5;
      if (d > 0.15) {
        r *= 0.86; g *= 0.86; b *= 0.87;
      }
    }

    // dark points: lower legs, muzzle, ear edges
    let pointMix = 0;
    for (const [lx, lz, , ] of legs) {
      const d = Math.hypot(x - lx, z - lz);
      // black from just below the knee / hock down, with a soft corona
      const byHeight = smoothstep(0.60, 0.52, y);
      const byDistance = smoothstep(0.15, 0.10, d);
      pointMix = Math.max(pointMix, byHeight * byDistance);
    }
    // muzzle
    const muzzleMix = smoothstep(1.16, 1.26, x) * smoothstep(1.72, 1.58, y);
    // ears
    // ears: dark points on the ear edges. Keyed off the poll so it follows
    // the head when the head's proportions change.
    const earMix = smoothstep(POLL[1] + 0.04, POLL[1] + 0.09, y) * 0.85;
    pointMix = Math.max(pointMix, earMix);

    r = r + (points.r - r) * pointMix;
    g = g + (points.g - g) * pointMix;
    b = b + (points.b - b) * pointMix;

    // muzzle is a slightly warmer, softer dark
    r = r + (muzzle.r - r) * muzzleMix * 0.8;
    g = g + (muzzle.g - g) * muzzleMix * 0.8;
    b = b + (muzzle.b - b) * muzzleMix * 0.8;

    // a paler "mealy" ring of fine hair around each eye, as on a real bay:
    // the skin thins over the orbital bone so the coat reads lighter there.
    {
      const ec = eyeCentre(1);
      const eyeD = Math.hypot(x - ec[0], (y - ec[1]) * 1.1, (Math.abs(z) - Math.abs(ec[2])) * 0.9);
      // a soft annulus: fades in just outside the lids, out before the forehead
      const ring = smoothstep(0.025, 0.055, eyeD) * smoothstep(0.12, 0.085, eyeD) * 0.5;
      if (ring > 0) {
        r += (eyePale.r - r) * ring;
        g += (eyePale.g - g) * ring;
        b += (eyePale.b - b) * ring;
      }
    }

    // white socks: white HAIR above the coronet only. The lower cutoff fades
    // the white out at the coronary band (~y 0.10) so it never paints the hoof.
    for (let i = 0; i < legs.length; i++) {
      const [lx, lz, strength] = legs[i];
      if (strength <= 0) continue;
      const d = Math.hypot(x - lx, z - lz);
      if (d > 0.2) continue;
      const wobble = noise3(x * 18, y * 40, z * 18) * 0.05;
      const top = sockTop[i] * (0.7 + 0.3 * strength) + wobble;
      const m =
        smoothstep(top + 0.02, top - 0.03, y) *
        smoothstep(0.115, 0.145, y) * // stop at the coronet, above the hoof
        smoothstep(0.2, 0.12, d) *
        strength;
      if (m > 0) {
        r += (white.r - r) * m;
        g += (white.g - g) * m;
        b += (white.b - b) * m;
      }
    }

    // the hoof: a grey/dark horn wall below the coronet, flaring and darkening
    // toward the ground. Painted regardless of coat markings — a hoof is never
    // white, even under a white sock.
    {
      let hoofMix = 0;
      for (const [lx, lz] of legs) {
        if (Math.hypot(x - lx, z - lz) > 0.13) continue;
        hoofMix = Math.max(hoofMix, smoothstep(0.100, 0.078, y));
      }
      if (hoofMix > 0) {
        // a touch darker at the very base of the wall
        const toe = 1 - smoothstep(0.0, 0.07, y) * 0.18;
        r += (hoof.r * toe - r) * hoofMix;
        g += (hoof.g * toe - g) * hoofMix;
        b += (hoof.b * toe - b) * hoofMix;
      }
    }

    // face frame: project the vertex onto the face axis. `up` is how far the
    // point sits above that axis, which is what keeps face markings off the
    // neck — a blaze keyed on |z| alone painted a stripe down the throat.
    const [along, up] = faceCoords(x, y);
    const onFace = smoothstep(0.10, 0.055, Math.abs(up + 0.004));

    // blaze down the face
    if (coat.blaze > 0) {
      const across = Math.abs(z);
      const wobble = noise3(x * 26, y * 26, z * 26) * 0.016;
      const width = 0.012 + Math.max(0, along) * 0.019 + wobble;
      const m =
        smoothstep(width + 0.014, width - 0.014, across) *
        smoothstep(0.06, 0.14, along) *
        smoothstep(0.57, 0.48, along) *
        onFace *
        coat.blaze;
      if (m > 0) {
        r += (white.r - r) * m;
        g += (white.g - g) * m;
        b += (white.b - b) * m;
      }
    }

    // the nose itself stays dark under a blaze, as it does on a real bay
    const noseTip =
      smoothstep(0.44, 0.50, along) *
      smoothstep(0.080, 0.055, Math.abs(up + 0.010)) *
      smoothstep(0.062, 0.034, Math.abs(z)) *
      0.92;
    if (noseTip > 0.001) {
      r += (muzzle.r - r) * noseTip;
      g += (muzzle.g - g) * noseTip;
      b += (muzzle.b - b) * noseTip;
    }

    // lips: a dark line where the mouth closes (the line runs across Z)
    const lipD = Math.abs(up + 0.026);
    if (along > 0.44 && lipD < 0.02) {
      const m = smoothstep(0.019, 0.005, lipD) * smoothstep(0.44, 0.48, along) * 0.8;
      r += (muzzle.r - r) * m;
      g += (muzzle.g - g) * m;
      b += (muzzle.b - b) * m;
    }

    // star on the forehead
    if (coat.star > 0) {
      const d = Math.hypot((along - 0.135) * 1.0, (up - 0.075) * 1.0, Math.abs(z) * 1.2);
      const m = smoothstep(0.055, 0.02, d) * coat.star;
      if (m > 0) {
        r += (white.r - r) * m;
        g += (white.g - g) * m;
        b += (white.b - b) * m;
      }
    }

    // ambient occlusion from the SDF darkens creases; the discrete curvature
    // term darkens the hollows the 6 cm blends leave too shallow for AO alone
    // — the shoulder groove, the flank, the seam under the jaw
    const ao = mesh.ao[v];
    const c = mesh.curv[v];
    const crease = c > 0 ? c : 0;
    const ridge = c < 0 ? -c : 0;
    // creases darken, ridges catch a little light: that pair is what makes a
    // shoulder blade, a rib spring or a haunch read as form rather than hue
    const shade = (0.34 + 0.66 * ao) * (1 - 0.5 * crease) * (1 + 0.10 * ridge);
    r *= shade; g *= shade; b *= shade;

    out[v * 3] = r;
    out[v * 3 + 1] = g;
    out[v * 3 + 2] = b;
  }
  return out;
}

/** Colour for the hair meshes (mane and tail). */
export function hairColors(count: number, base: string, seed = 3): Float32Array {
  const c = linear(base);
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const k = 0.88 + hash3(i, seed, 7) * 0.22;
    out[i * 3] = c.r * k;
    out[i * 3 + 1] = c.g * k;
    out[i * 3 + 2] = c.b * k;
  }
  return out;
}

export function clamp01(v: number) {
  return clamp(v, 0, 1);
}

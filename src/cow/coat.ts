/**
 * Cow coat colour: base colour, optional irregular patches (the Holstein
 * black-and-white pattern), dark muzzle and the shading that comes from AO.
 * Everything is computed from the rest position, so the markings are baked
 * into the vertices and travel with the deformation.
 */

import * as THREE from "three";
import type { MeshData } from "../core/isosurface";
import { clamp, hash3, noise3, smoothstep } from "../core/math";
import { FACE_ANGLE, POLL } from "./anatomy";

export interface CowCoat {
  id: string;
  name: string;
  body: string;
  /** the patch colour; null for a plain coat */
  patch: string | null;
  /** how large the patches read (world-space noise frequency) */
  patchScale: number;
  /** how much of the body the patches cover, 0..1 */
  patchAmount: number;
  muzzle: string;
  hoof: string;
}

export const COW_COATS: CowCoat[] = [
  {
    id: "holstein", name: "Holstein",
    body: "#eae5d9", patch: "#1a1613", patchScale: 1.9, patchAmount: 0.52,
    muzzle: "#b59d8c", hoof: "#241d19",
  },
  {
    id: "jersey", name: "Jersey",
    body: "#b98a55", patch: null, patchScale: 2, patchAmount: 0,
    muzzle: "#2e211a", hoof: "#241c15",
  },
  {
    id: "brownswiss", name: "Brown Swiss",
    body: "#8d7663", patch: "#544436", patchScale: 2.6, patchAmount: 0.3,
    muzzle: "#43332a", hoof: "#2a231d",
  },
  {
    id: "angus", name: "Angus",
    body: "#25201c", patch: null, patchScale: 2, patchAmount: 0,
    muzzle: "#1a1512", hoof: "#17120f",
  },
  {
    id: "hereford", name: "Hereford",
    body: "#99462a", patch: "#e9e1d2", patchScale: 2.2, patchAmount: 0.45,
    muzzle: "#cfc5b2", hoof: "#2a231d",
  },
];

const linear = (hex: string) => new THREE.Color(hex).convertSRGBToLinear();

/** Per-vertex colour from the rest position. */
export function cowCoatColors(mesh: MeshData, coat: CowCoat): Float32Array {
  const body = linear(coat.body);
  const patch = coat.patch ? linear(coat.patch) : null;
  const muzzle = linear(coat.muzzle);
  const out = new Float32Array(mesh.vertexCount * 3);

  for (let v = 0; v < mesh.vertexCount; v++) {
    const x = mesh.positions[v * 3];
    const y = mesh.positions[v * 3 + 1];
    const z = mesh.positions[v * 3 + 2];

    let r = body.r, g = body.g, b = body.b;

    // top-to-bottom gradient: the back catches the sun, the belly sits in
    // its own shadow
    const vertical = smoothstep(0.9, 1.36, y);
    const lift = 0.76 + 0.32 * vertical;
    r *= lift; g *= lift; b *= lift;

    // fine hair grain
    const grain = noise3(x * 26, y * 26, z * 26) * 0.5 + noise3(x * 9, y * 9, z * 9) * 0.5;
    const grain2 = noise3(x * 60 + 4, y * 60, z * 60);
    const k = 1 + grain * 0.035 + grain2 * 0.015;
    r *= k; g *= k; b *= k;

    // ---- the patch pattern -------------------------------------------
    // Large irregular sheets: two octaves of 3D noise, thresholded. The
    // edges wander because the threshold itself is modulated by a slower
    // field, which is what makes real Holstein patches look torn.
    if (patch) {
      const edge = noise3(x * 1.1 + 11, y * 1.1, z * 1.1) * 0.30
        + noise3(x * 2.6, y * 2.6 + 5, z * 2.6) * 0.18;
      const n = noise3(x * coat.patchScale + 7, y * coat.patchScale, z * coat.patchScale)
        + noise3(x * coat.patchScale * 2.2, y * coat.patchScale * 2.2 + 3, z * coat.patchScale * 2.2) * 0.5
        + noise3(x * coat.patchScale * 4.5, y * coat.patchScale * 4.5, z * coat.patchScale * 4.5) * 0.18;
      // legs and belly stay light on a Holstein
      const keepLight = smoothstep(0.75, 0.5, y) * 0.65;
      const th = 0.12 + (1 - coat.patchAmount) * 0.62 + edge - keepLight;
      const m = smoothstep(th - 0.055, th + 0.055, n);
      r += (patch.r - r) * m;
      g += (patch.g - g) * m;
      b += (patch.b - b) * m;
    }

    // ---- the face ------------------------------------------------------
    const fx = x - POLL[0];
    const fy = y - POLL[1];
    const along = fx * Math.cos(FACE_ANGLE) + fy * Math.sin(FACE_ANGLE); // along the face axis

    // the nose stays dark / leathery
    const noseMix = smoothstep(0.50, 0.58, along);
    r += (muzzle.r - r) * noseMix;
    g += (muzzle.g - g) * noseMix;
    b += (muzzle.b - b) * noseMix;

    // Hereford face: white from the eyes forward (a real Hereford mark)
    if (coat.id === "hereford" && patch) {
      const faceM = smoothstep(0.16, 0.30, along);
      r += (patch.r - r) * faceM;
      g += (patch.g - g) * faceM;
      b += (patch.b - b) * faceM;
    }

    // ---- ambient occlusion from the SDF darkens creases ----------------
    const ao = mesh.ao[v];
    const shade = 0.55 + 0.45 * ao;
    r *= shade; g *= shade; b *= shade;

    out[v * 3] = r;
    out[v * 3 + 1] = g;
    out[v * 3 + 2] = b;
  }
  return out;
}

/** Colour for the tail hair. */
export function tailColors(count: number, base: string, seed = 3): Float32Array {
  const c = linear(base);
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const k = 0.82 + hash3(i, seed, 7) * 0.36;
    out[i * 3] = c.r * k;
    out[i * 3 + 1] = c.g * k;
    out[i * 3 + 2] = c.b * k;
  }
  return out;
}

export function clamp01(v: number) {
  return clamp(v, 0, 1);
}

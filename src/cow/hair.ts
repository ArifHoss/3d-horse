/**
 * The cow's tail: a thin switch hanging from the tail head, with a tassel
 * of longer strands at the end. Built as tapered ribbons like the horse's
 * mane and tail — no textures, just geometry.
 */

import type { MeshData } from "../core/isosurface";
import { hash3 } from "../core/math";
import type { Joints, Vec3 } from "../horse/anatomy";

interface RibbonBuilder {
  positions: number[];
  indices: number[];
  count: number;
}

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

/**
 * The tail. `joints` gives the tail bones, so the hair follows whatever
 * rig it is bound to. The dock is thin (a cow's tail is mostly bare) and
 * the tassel starts about two thirds of the way down.
 */
export function buildCowTail(joints: Joints, seed = 2): MeshData {
  const b: RibbonBuilder = { positions: [], indices: [], count: 0 };
  const dockA: Vec3 = [joints.tail1[0] + 0.02, joints.tail1[1] + 0.06, 0];
  const strands = 460;

  for (let i = 0; i < strands; i++) {
    const h1 = hash3(i, seed, 11);
    const h2 = hash3(i, seed, 12);
    const h3 = hash3(i, seed, 13);
    // roots spread along the dock, hidden inside the rump
    const du = 0.04 + h3 * 0.30;
    const root: Vec3 = [
      dockA[0] - 0.015,
      dockA[1] - du * 0.5 + (h2 - 0.5) * 0.015,
      0,
    ];
    // the switch: long, thin, ending in a heavier tassel
    const length = 0.62 + h1 * 0.16;
    const tassel = i % 3 === 0;
    const zoff = (h2 - 0.5) * (tassel ? 0.055 : 0.028);
    const sway = (h1 - 0.5) * 0.06;
    const width = tassel ? 0.042 + h1 * 0.026 : 0.020 + h1 * 0.016;

    const pts: Vec3[] = [];
    const widths: number[] = [];
    const segments = 6;
    for (let s = 0; s <= segments; s++) {
      const v = s / segments;
      // the dock hugs the rump for the first stretch, then hangs free
      const tuck = Math.max(0, 1 - v * 3.2);
      pts.push([
        root[0] - 0.012 * tuck + sway * v * v,
        root[1] - length * v,
        root[2] + zoff * v * (0.4 + v),
      ]);
      widths.push(width * (0.55 + 0.75 * Math.sin(Math.PI * Math.min(1, v * 1.08 + 0.08))));
    }
    addRibbon(b, pts, widths, "z");
    addRibbon(b, pts, widths.map((w) => w * 0.8), "x");
  }

  void joints;
  return toMeshData(b);
}

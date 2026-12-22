// Exact-enough geometry for QA: point↔triangle distance, a mesh's triangle index, and surface
// samples. Bounding boxes lie (a diagonal strut's box touches everything); surfaces don't.

import type { Mesh, Vec3 } from '../core/index.ts';
import { TriangleBvh } from './contact-bvh.ts';

export { pointTriangleDistance } from './point-triangle.ts';
export { samplePoints, surfaceSamples } from './surface-samples.ts';

/** A mesh's triangles under one index, so a point only tests its neighbourhood. */
export class TriangleGrid {
  /** The triangle tree itself, for searches along a segment or in a box. */
  readonly bvh: TriangleBvh;

  constructor(mesh: Mesh) {
    this.bvh = new TriangleBvh(mesh.positions, mesh.indices);
  }

  /** Distance from p to the nearest triangle, if one is within `radius`; else Infinity. */
  nearest(p: Vec3, radius: number): number {
    return this.bvh.nearest(p[0], p[1], p[2], radius);
  }

  /** Least distance from any of the points (xyz after xyz) to the surface, searched out to
   *  `radius` (0 asks for contact alone); Infinity when all are farther. */
  nearestOf(points: Float64Array, radius: number): number {
    let best = radius;
    let found = false;
    for (let i = 0; i < points.length && !(found && best === 0); i += 3) {
      const d = this.bvh.nearest(points[i] ?? 0, points[i + 1] ?? 0, points[i + 2] ?? 0, best);
      if (d === Infinity) continue;
      best = d;
      found = true;
    }
    return found ? best : Infinity;
  }
}

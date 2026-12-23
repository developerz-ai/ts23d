// Everything the path tracer reads, built once per render: the packed scene, its BVH's arrays, the trim
// sheet's mip chains, each triangle's class (classes.ts) and texture mip (its footprint in the
// camera, as the raster's visibility buffer picks it), the analytic studio floor, ray epsilons,
// the camera's alpha test (cutout cards drop out where their texel is under the cut; the
// coverage-preserving mips keep thin strands) and the shadow-ray query (shadow.ts).

import type { CompiledAsset } from '../../core/index.ts';
import { ALPHA_CUT } from '../alpha-mips.ts';
import { type PerspectiveCamera, project } from '../camera.ts';
import { type Scene, sceneOf } from '../scene.ts';
import { type SheetTextures, sample } from '../texture.ts';
import { setAlpha } from '../texture-sets.ts';
import { footprintMip } from '../vis-buffer.ts';
import { type HitFilter, PathBvh } from './bvh.ts';
import { type BvhData, buildBvh } from './bvh-build.ts';
import { CLS, triangleClasses } from './classes.ts';
import { cardTriangles, strandTangents } from './hair.ts';
import { type ShadowPass, shadowPass } from './shadow.ts';
import type { Sky } from './sky.ts';

/** The plain (cloneable, shareable) part of a world: numbers and arrays, no closures. */
export interface WorldData {
  readonly scene: Scene;
  readonly tree: BvhData;
  readonly tex: SheetTextures;
  readonly cls: Uint8Array;
  readonly mip: Uint8Array;
  /** Unit strand tangent per vertex of the hair cards (hair.ts `strandTangents`); empty: no hair. */
  readonly strand: Float32Array;
  /** Per triangle: 1 on a card of our strand strips (hair.ts `cardTriangles`). */
  readonly card: Uint8Array;
  readonly sky: Sky;
  /** Floor plane height (the asset's lowest point); NaN = no floor. */
  readonly floorZ: number;
  readonly floorAlbedo: number;
  /** Ray-origin offset along the geometric normal, metres. */
  readonly eps: number;
  /**
   * Hair and fur cards lie on the skin they grow from: their shadow and bounce rays start this far
   * out along the shading normal so the skin under the card does not shadow it (a raster shadow
   * map's bias does the same). Metres.
   */
  readonly lift: number;
  readonly extent: number;
}

export interface World extends WorldData {
  readonly bvh: PathBvh;
  readonly camHit: HitFilter;
  /** Light reaching a point along a direction: blocked, or a per-channel transmittance. */
  readonly pass: ShadowPass;
}

export interface WorldOptions {
  readonly sky: Sky;
  readonly floor?: boolean;
  readonly floorAlbedo?: number;
}

/** Per-triangle mip from its projected footprint (cutouts anisotropic, like the raster). */
function cameraMips(s: Scene, cam: PerspectiveCamera, size: number, cls: Uint8Array): Uint8Array {
  const out = new Uint8Array(s.triangles).fill(2);
  const P = s.positions;
  const U = s.uvs;
  const I = s.indices;
  // Each vertex projected once: screen x, y and view depth.
  const Q = new Float64Array(P.length);
  for (let i = 0; i < P.length; i += 3)
    Q.set(project(cam, P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0), i);
  for (let t = 0; t < s.triangles; t++) {
    const a = I[t * 3] ?? 0;
    const b = I[t * 3 + 1] ?? 0;
    const c = I[t * 3 + 2] ?? 0;
    if (!((Q[a * 3 + 2] ?? 0) > 1e-4 && (Q[b * 3 + 2] ?? 0) > 1e-4 && (Q[c * 3 + 2] ?? 0) > 1e-4))
      continue;
    const ax = Q[a * 3] ?? 0;
    const ay = Q[a * 3 + 1] ?? 0;
    const sx1 = (Q[b * 3] ?? 0) - ax;
    const sy1 = (Q[b * 3 + 1] ?? 0) - ay;
    const sx2 = (Q[c * 3] ?? 0) - ax;
    const sy2 = (Q[c * 3 + 1] ?? 0) - ay;
    if (Math.abs(sx1 * sy2 - sy1 * sx2) < 1e-12) continue;
    const ua = U[a * 2] ?? 0;
    const va = U[a * 2 + 1] ?? 0;
    out[t] = footprintMip(
      sx1,
      sy1,
      sx2,
      sy2,
      (U[b * 2] ?? 0) - ua,
      (U[b * 2 + 1] ?? 0) - va,
      (U[c * 2] ?? 0) - ua,
      (U[c * 2 + 1] ?? 0) - va,
      s.sets[(s.texSet[t] ?? 0) - 1]?.size ?? size,
      cls[t] === CLS.hair || cls[t] === CLS.foliage,
    );
  }
  return out;
}

/** Scene, tree, classes, mips and constants of a render: what a worker needs to assemble the world. */
export function worldData(
  asset: CompiledAsset,
  cam: PerspectiveCamera,
  tex: SheetTextures,
  o: WorldOptions,
): WorldData {
  const scene = sceneOf(asset);
  const cls = triangleClasses(asset, scene.triangles);
  const extent = Math.max(...scene.max.map((m, k) => m - (scene.min[k] ?? 0)), 1e-3);
  return {
    scene,
    tree: buildBvh(scene.positions, scene.indices),
    tex,
    cls,
    mip: cameraMips(scene, cam, tex.size, cls),
    strand: strandTangents(scene, cls),
    card: cardTriangles(scene, cls, asset.materials),
    sky: o.sky,
    floorZ: o.floor === false ? Number.NaN : scene.min[2],
    floorAlbedo: o.floorAlbedo ?? 0.35,
    eps: 2e-5 * extent + 1e-6,
    lift: 0.004 * extent,
    extent,
  };
}

/** The world from its data: the BVH's queries, the camera's alpha test and the shadow-ray query. */
export function assemble(d: WorldData): World {
  const { scene, cls, mip, tex } = d;
  const texel = new Float32Array(4);
  const opaqueAt = (t: number, b1: number, b2: number): boolean => {
    const c = cls[t];
    if (c !== CLS.hair && c !== CLS.foliage) return true;
    const I = scene.indices;
    const U = scene.uvs;
    const b0 = 1 - b1 - b2;
    const a = (I[t * 3] ?? 0) * 2;
    const b = (I[t * 3 + 1] ?? 0) * 2;
    const e = (I[t * 3 + 2] ?? 0) * 2;
    const u = (U[a] ?? 0) * b0 + (U[b] ?? 0) * b1 + (U[e] ?? 0) * b2;
    const w = (U[a + 1] ?? 0) * b0 + (U[b + 1] ?? 0) * b1 + (U[e + 1] ?? 0) * b2;
    const set = scene.sets[(scene.texSet[t] ?? 0) - 1];
    if (set) return setAlpha(set, mip[t] ?? 0, u, w) >= ALPHA_CUT;
    sample(tex.albedo, mip[t] ?? 0, u, w, texel);
    return (texel[3] ?? 1) >= ALPHA_CUT;
  };
  const bvh = new PathBvh(d.tree);
  return { ...d, bvh, camHit: opaqueAt, pass: shadowPass(bvh, scene, tex, cls, opaqueAt) };
}

export const buildWorld = (
  asset: CompiledAsset,
  cam: PerspectiveCamera,
  tex: SheetTextures,
  o: WorldOptions,
): World => assemble(worldData(asset, cam, tex, o));

/** Distance along (o, d) to the floor plane, Infinity when it is missed or absent. */
export function floorT(w: World, o: ArrayLike<number>, d: ArrayLike<number>): number {
  const dz = d[2] ?? 0;
  if (!(dz < -1e-9)) return Infinity;
  const t = (w.floorZ - (o[2] ?? 0)) / dz;
  return t > 0 ? t : Infinity;
}

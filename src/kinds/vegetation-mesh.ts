// Skeleton → wood meshes: stems as tapered sweeps (LOD sets radial and path resolution), the
// trunk with a bark gradient and marks, the buttressed root flare as a lobed `loft`. The fit onto
// the real height, spread and DBH lives in vegetation-fit.ts.

import { dmath, type Mesh, merge, type Rng, type Vec3 } from '../core/index.ts';
import { loft, ringXY, sweep } from '../primitives/index.ts';
import type { TreeParams } from './vegetation-params.ts';
import type { Stem } from './vegetation-skeleton.ts';

/**
 * Radial segments per [level][lod]. The trunk's 8 (LOD0 and LOD1) keeps ring vertices on ±Y, so
 * its Y extent is the diameter; 6 would have flats there and read 0.866 × DBH.
 */
const RADIAL = [
  [8, 8, 5],
  [6, 4, 4],
  [4, 3, 3],
  [3, 3, 3],
];
export const radialSegments = (level: number, lod: number): number =>
  RADIAL[Math.min(3, level)]?.[lod] ?? 3;

/** Every `step`-th path point (always keeping both ends): LOD1 halves path resolution. */
export function coarsen(st: Stem, step: number): { pts: Vec3[]; radii: number[] } {
  const pts: Vec3[] = [];
  const radii: number[] = [];
  const last = st.pts.length - 1;
  for (let i = 0; i <= last; i += step) {
    pts.push(st.pts[i] ?? [0, 0, 0]);
    radii.push(st.radii[i] ?? 0);
  }
  if (last % step !== 0) {
    pts.push(st.pts[last] ?? [0, 0, 0]);
    radii.push(st.radii[last] ?? 0);
  }
  return { pts, radii };
}

/** What a tree's wood wears: its bark colour and strip. */
export type Bark = Pick<TreeParams, 'bark' | 'barkStrip'>;

/** Bark strips are painted with their fissures along V, `wood` and its kin with their grain along U. */
const isBark = (p: Bark): boolean => p.barkStrip?.startsWith('bark_') ?? false;

/** Colour and strip for a stem's mesh, the figure along the limb whichever way it is painted. */
export const barkOn = (p: Bark) =>
  ({ color: p.bark, strip: p.barkStrip ?? 'wood', uv: isBark(p) ? 'row' : 'length' }) as const;

/** All stems with level in [lo, hi], merged. */
export function stemsMesh(
  stems: readonly Stem[],
  lo: number,
  hi: number,
  lod: number,
  p: Bark,
): Mesh {
  const out: Mesh[] = [];
  for (const st of stems) {
    if (st.level < lo || st.level > hi) continue;
    const { pts, radii } = coarsen(st, lod === 0 ? 1 : 2);
    out.push(
      sweep({
        section: { radius: 1, segments: radialSegments(st.level, lod) },
        path: pts,
        scale: radii,
        ...barkOn(p),
        // Closed stems: the child's buried root reads as embedded in its parent's solid.
        caps: true,
      }),
    );
  }
  return merge(out);
}

const mix = (a: Vec3, b: Vec3, t: number): [number, number, number] => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** A colour's hue as a multiplier for a strip that has its own colour (≤ 0.94: the tint varies ± 6%). */
function tintOf(c: Vec3): [number, number, number] {
  const top = Math.max(...c, 1e-3);
  return [0.52 + (0.42 * c[0]) / top, 0.52 + (0.42 * c[1]) / top, 0.52 + (0.42 * c[2]) / top];
}

/** The colour of a mark on bark `base`: its own, or on a strip as much darker than `tint` as it is
 *  than the bark (the hue is the strip's). */
function markOn(p: TreeParams, base: Vec3, tint: Vec3): Vec3 {
  const mark = p.barkMarks?.color ?? base;
  if (!isBark(p)) return mark;
  const [of, on] = [Math.max(...mark), Math.max(...base)];
  const dark = of < on ? of / on : 1;
  return [tint[0] * dark, tint[1] * dark, tint[2] * dark];
}

/**
 * Bark colour by height (bark → barkTop) with seeded marks; rewrites the mesh's colours. A bark
 * strip has its own colour, so there only the hue is laid over it: half strength, brightness out.
 */
export function barkTint(m: Mesh, p: TreeParams, top: number, rng: Rng): Mesh {
  const hi = p.barkTop ?? p.bark;
  for (let i = 0; i < m.colors.length / 3; i++) {
    const z = m.positions[i * 3 + 2] ?? 0;
    const t = Math.min(1, Math.max(0, (z / Math.max(0.1, top) - 0.3) / 0.4));
    const base = mix(p.bark, hi, t * t * (3 - 2 * t));
    let c = isBark(p) ? tintOf(base) : base;
    if (p.barkMarks && rng.next() < p.barkMarks.amount) c = mix(c, markOn(p, base, c), 0.85);
    const k = 1 + rng.range(-0.06, 0.06);
    m.colors.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
  }
  return m;
}

/** The trunk, radius scaled by `radiusScale` (the fit picks it so DBH is exact after scaling). */
export function trunkMesh(
  trunk: Stem,
  p: TreeParams,
  lod: number,
  radiusScale: number,
  rng: Rng,
): Mesh {
  const { pts, radii } = coarsen(trunk, lod === 0 ? 1 : 2);
  const m = sweep({
    section: { radius: 1, segments: radialSegments(0, lod) },
    path: pts,
    scale: radii.map((r) => r * radiusScale),
    ...barkOn(p),
    caps: true,
  });
  return barkTint(m, p, pts[pts.length - 1]?.[2] ?? 1, rng);
}

/** Trunk axis point at height z (linear between path points). */
export function axisAt(trunk: Stem, z: number): Vec3 {
  for (let i = 1; i < trunk.pts.length; i++) {
    const a = trunk.pts[i - 1] ?? [0, 0, 0];
    const b = trunk.pts[i] ?? a;
    if (b[2] >= z || i === trunk.pts.length - 1) {
      const f = Math.min(1, Math.max(0, (z - a[2]) / (b[2] - a[2] || 1)));
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, z];
    }
  }
  return [0, 0, z];
}

/**
 * Buttressed flare: `p.roots` lobes, wide at the ground, melting into the trunk by ~1.2·DBH.
 * `radiusScale` widens the rings only: the flare's height comes from the real trunk radius.
 */
export function rootsMesh(
  trunk: Stem,
  p: TreeParams,
  lod: number,
  radiusScale: number,
  rng: Rng,
): Mesh {
  const r0 = trunk.radii[0] ?? 0.2;
  const rr = r0 * radiusScale;
  const lobes = p.roots ?? 0;
  const phase = rng.range(0, Math.PI * 2);
  const levels = [
    { z: -0.1, k: 1.7, amp: 0.7 },
    { z: 0.5 * r0, k: 1.3, amp: 0.4 },
    { z: 1.3 * r0, k: 1.04, amp: 0.15 },
    { z: 2.4 * r0, k: 0.9, amp: 0 },
  ];
  const segs = lod === 0 ? 16 : 10;
  const rings = levels.map(({ z, k, amp }) => {
    const c = axisAt(trunk, z);
    const lobe = (a: number): number =>
      1 + amp * dmath.pow(Math.max(0, dmath.cos(lobes * (a - phase))), 2);
    return ringXY(c, rr * k, rr * k, segs, lobe);
  });
  // 'swap', not 'row': U stays put from ring to ring, or the fissures slant as the flare widens.
  const m = loft({ rings, ...barkOn(p), uv: isBark(p) ? 'swap' : 'length' });
  return barkTint(m, p, trunk.pts[trunk.pts.length - 1]?.[2] ?? 1, rng);
}

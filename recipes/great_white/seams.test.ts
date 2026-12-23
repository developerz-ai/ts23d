// The shark is one animal, not parts stuck together: no slit inside the tail fin or between the
// jaws and the head, at rest, swimming or biting; no mouth interior showing behind the mouth
// corners; no upper tooth through the lower lip. Posed with the clip sampler, slits found by the
// `gaps` scan (inside parts too, which the gate skips), what a viewer sees by casting rays. `bun test recipes/great_white/seams.test.ts`.

import { describe, expect, it } from 'bun:test';
import {
  type Clip,
  type CompiledAsset,
  type Mesh,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { clipPose, jointWorlds } from '../../src/qa/clip-pose.ts';
import { type Gap, scanGaps } from '../../src/qa/gaps.ts';
import { posedAsset } from '../../src/render/pose-strip.ts';
import { COLOUR, MOUTH, X_HINGE, X_MOUTH } from './anatomy.ts';
import { CLIPS, great_white } from './great_white.ts';

/** The asset posed at `share` (0..1) of the clip's length. */
function poseAt(asset: CompiledAsset, clip: Clip, share: number): CompiledAsset {
  const sk = asset.skeleton;
  if (!sk) throw new Error(`${asset.name} has no skeleton`);
  const joints = jointWorlds(sk, clipPose(clip, share * clip.seconds));
  return posedAsset(asset, { label: clip.name, joints });
}

/** Every slit, including those inside one part, from all six sides. Wider than the gate's
 *  default (12 cm) so a jaw pulling off the head shows, not only hairline seams. */
const slits = (asset: CompiledAsset): Gap[] =>
  scanGaps(asset, {
    withinParts: true,
    views: ['+X', '-X', '+Y', '-Y', '+Z', '-Z'],
    px: 0.003,
    maxWidth: 0.12,
    minLength: 0.03,
    minDepth: 0.03,
    rimSpan: 0.06,
  }).gaps;

interface Hit {
  readonly part: string;
  readonly colour: Vec3;
  /** Distance along the ray. */
  readonly t: number;
}

interface Tri {
  readonly part: string;
  readonly a: Vec3;
  readonly b: Vec3;
  readonly c: Vec3;
  readonly colour: Vec3;
}

const at3 = (a: ArrayLike<number>, i: number): Vec3 => [
  a[i * 3] ?? 0,
  a[i * 3 + 1] ?? 0,
  a[i * 3 + 2] ?? 0,
];

/** Rays along one axis through a posed asset: the triangles are posed once and binned by their
 *  footprint across that axis in 1 cm cells, so a ray tests only the few in its cell. */
class AxisRays {
  private readonly cells = new Map<string, Tri[]>();
  private readonly across: readonly [number, number];

  /** `keep` picks the triangles a ray can hit (by part, mesh and first corner); the rest are looked through. */
  constructor(
    asset: CompiledAsset,
    axis: 0 | 1 | 2,
    keep: (part: string, m: Mesh, corner: number) => boolean = () => true,
  ) {
    this.across = axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1];
    const [i, j] = this.across;
    for (const [part, m] of worldMeshes(asset.parts)) {
      const ix = m.indices;
      for (let k = 0; k < ix.length; k += 3) {
        const ia = ix[k] ?? 0;
        if (!keep(part, m, ia)) continue;
        const pts = [
          at3(m.positions, ia),
          at3(m.positions, ix[k + 1] ?? 0),
          at3(m.positions, ix[k + 2] ?? 0),
        ];
        const tri: Tri = {
          part,
          a: pts[0] ?? [0, 0, 0],
          b: pts[1] ?? [0, 0, 0],
          c: pts[2] ?? [0, 0, 0],
          colour: at3(m.colors, ia),
        };
        const lo = (n: number): number => Math.floor(Math.min(...pts.map((p) => p[n] ?? 0)) / CELL);
        const hi = (n: number): number => Math.floor(Math.max(...pts.map((p) => p[n] ?? 0)) / CELL);
        for (let u = lo(i); u <= hi(i); u++)
          for (let v = lo(j); v <= hi(j); v++) {
            const list = this.cells.get(`${u},${v}`);
            if (list) list.push(tri);
            else this.cells.set(`${u},${v}`, [tri]);
          }
      }
    }
  }

  /** First surface a ray from `from` along `dir` (± the axis) meets; null when it passes through. */
  cast(from: Vec3, dir: Vec3): Hit | null {
    const [i, j] = this.across;
    const key = `${Math.floor((from[i] ?? 0) / CELL)},${Math.floor((from[j] ?? 0) / CELL)}`;
    let best: Hit | null = null;
    let bestT = Infinity;
    for (const tri of this.cells.get(key) ?? []) {
      const t = hitT(tri, from, dir);
      if (t !== null && t < bestT) [bestT, best] = [t, { part: tri.part, colour: tri.colour, t }];
    }
    return best;
  }
}

const CELL = 0.01;
/** A height over the whole shark, where the downward tooth rays start. */
const ABOVE = 20;

/** Möller–Trumbore: where the ray meets the triangle (t > 0), or null. */
function hitT({ a, b, c }: Tri, o: Vec3, d: Vec3): number | null {
  const e1: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const e2: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const p: Vec3 = [
    d[1] * e2[2] - d[2] * e2[1],
    d[2] * e2[0] - d[0] * e2[2],
    d[0] * e2[1] - d[1] * e2[0],
  ];
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
  if (Math.abs(det) < 1e-12) return null;
  const s: Vec3 = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
  const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
  if (u < 0 || u > 1) return null;
  const q: Vec3 = [
    s[1] * e1[2] - s[2] * e1[1],
    s[2] * e1[0] - s[0] * e1[2],
    s[0] * e1[1] - s[1] * e1[0],
  ];
  const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
  if (v < 0 || u + v > 1) return null;
  const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
  return t > 1e-6 ? t : null;
}

const lod0 = compiled(great_white, 0);
const clip = (name: string): Clip => {
  const c = CLIPS.find((x) => x.name === name);
  if (!c) throw new Error(`no clip ${name}`);
  return c;
};
const frames = (name: string, shares: readonly number[]): [string, CompiledAsset][] =>
  shares.map((s) => [`${name} ${s}`, poseAt(lod0, clip(name), s)]);

const describeSlits = (label: string, a: CompiledAsset, keep: (p: readonly string[]) => boolean) =>
  slits(a)
    .filter((g) => keep(g.parts))
    .map(
      (g) =>
        `${label}: ${g.parts.join('|')} ${(g.width * 100).toFixed(1)} cm wide, ${(g.length * 100).toFixed(1)} cm long from ${g.view}${g.floor === null ? ', see-through' : ''}`,
    );

describe('tail', () => {
  const swim: [string, CompiledAsset][] = [
    ['rest', lod0],
    ...frames('cruise', [0, 0.25, 0.5, 0.75]),
    ...frames('burst', [0.3]),
    ...frames('cstart_l', [0.15, 0.3]),
  ];

  it('grows both caudal lobes out of the peduncle as one fin: no slit you can see through', () => {
    const found = swim.flatMap(([label, a]) =>
      describeSlits(label, a, (p) => p.includes('caudal_fin')),
    );
    expect(found).toEqual([]);
  }, 120_000);
});

describe('jaws', () => {
  const bite = [0.1, 0.2, 0.3, 0.4, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.9];
  const posed: [string, CompiledAsset][] = [
    ['rest', lod0],
    ...frames('cruise', [0.25, 0.5]),
    ...frames('bite', bite),
  ];
  // The open mouth between the two jaws is the one opening a bite is meant to show.
  const seam = (p: readonly string[]): boolean =>
    p.some((n) => n.startsWith('jaw_')) && !(p.includes('jaw_lower') && p.includes('jaw_upper'));

  it('keeps both jaws on the head: no slit between a jaw and the skin, resting, swimming or biting', () => {
    expect(posed.flatMap(([label, a]) => describeSlits(label, a, seam))).toEqual([]);
  }, 120_000);

  it('shows no mouth interior behind the mouth corners at rest', () => {
    const corner = X_MOUTH - MOUTH.depth;
    const red = (c: Vec3): boolean => c[0] > 0.04 && c[0] > 1.8 * c[1];
    const seen: string[] = [];
    const rays = new AxisRays(lod0, 1);
    for (let x = X_HINGE - 0.02; x <= corner - 0.01; x += 0.01)
      for (let k = 0; k <= 70; k++) {
        const z = 0.3 + k * 0.01;
        for (const [from, dir] of [
          [
            [x, -2, z],
            [0, 1, 0],
          ],
          [
            [x, 2, z],
            [0, -1, 0],
          ],
        ] as [Vec3, Vec3][]) {
          const hit = rays.cast(from, dir);
          if (hit && red(hit.colour))
            seen.push(`${hit.part} at x ${x.toFixed(3)} z ${z.toFixed(3)}`);
        }
      }
    expect(seen).toEqual([]);
  }, 120_000);

  it("keeps every upper tooth over the lower jaw's skin, resting and through the bite", () => {
    const tooth = (m: Mesh, v: number): boolean =>
      [0, 1, 2].every((k) => Math.abs((m.colors[v * 3 + k] ?? 0) - (COLOUR.tooth[k] ?? 0)) < 1e-4);
    const through: string[] = [];
    for (const [label, a] of [['rest', lod0] as const, ...frames('bite', bite)]) {
      const m = worldMeshes(a.parts).get('jaw_upper');
      if (!m) throw new Error('no upper jaw');
      // Only the lower jaw's skin counts: the body, fins or a lower tooth under a tooth do not.
      const lip = new AxisRays(a, 2, (part, lm, v) => part === 'jaw_lower' && !tooth(lm, v));
      for (let v = 0; v < m.positions.length / 3; v++) {
        if (!tooth(m, v)) continue;
        const p = at3(m.positions, v);
        // The first lower-jaw skin met from above is its top (lip, mouth floor): a tooth must sit
        // on or over it, 2 mm of tolerance. Casting from the vertex down would accept a tooth
        // through the mouth floor whose ray still meets the chin below.
        const hit = lip.cast([p[0], p[1], ABOVE], [0, 0, -1]);
        if (!hit || p[2] + 0.002 < ABOVE - hit.t)
          through.push(`${label}: ${p.map((x) => x.toFixed(3)).join(', ')}`);
      }
    }
    expect(through).toEqual([]);
  }, 120_000);
});

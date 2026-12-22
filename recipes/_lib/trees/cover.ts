// How much of a crown's outside carries leaves: the check that would have caught an oak with foliage
// at its branch tips only and a pine hollow over its bole. Seen from the heart of the crown, the sky is
// cut into equal cells; one counts as leafy when the leaf cards in it, in the outer half of the
// crown's envelope, would cover it.

import {
  add,
  type CompiledAsset,
  cross,
  dmath,
  length,
  type Mesh,
  scale,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';

const RINGS = 9;
const SECTORS = 24;

interface Sample {
  readonly p: Vec3;
  /** Leaf card area it stands for, m². */
  readonly w: number;
}

/** Points spread over the leaf cards, about one per 0.3 m, so large far cards count as what they show. */
function samples(m: Mesh): Sample[] {
  const at = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  const out: Sample[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [at(m.indices[t] ?? 0), at(m.indices[t + 1] ?? 0), at(m.indices[t + 2] ?? 0)];
    const [p, q] = [sub(b, a), sub(c, a)];
    const n = Math.max(1, Math.ceil(Math.max(length(p), length(q)) / 0.3));
    const w = length(cross(p, q)) / (n * (n + 1));
    for (let i = 0; i < n; i++)
      for (let j = 0; i + j < n; j++)
        out.push({ p: add(a, add(scale(p, (i + 1 / 3) / n), scale(q, (j + 1 / 3) / n))), w });
  }
  return out;
}

/** Share (0..1) of the upper crown's directions, from 20° under level to straight up, that show leaves. */
export function crownCover(asset: CompiledAsset, leaves = 'leaves'): number {
  const cards = asset.parts
    .filter((p) => p.name === leaves && p.mesh)
    .flatMap((p) => (p.mesh ? samples(p.mesh) : []));
  const span = (k: 0 | 1 | 2): [number, number] => {
    let [lo, hi] = [Infinity, -Infinity];
    for (const { p } of cards) [lo, hi] = [Math.min(lo, p[k]), Math.max(hi, p[k])];
    return [lo, hi];
  };
  const [x, y, z] = [span(0), span(1), span(2)];
  const mid = (r: readonly [number, number]): number => (r[0] + r[1]) / 2;
  const half = (r: readonly [number, number]): number => Math.max(1e-6, (r[1] - r[0]) / 2);
  const low = dmath.sin((-20 * Math.PI) / 180);
  const [a, b, h] = [half(x), half(y), half(z)];
  // One cell's share of the envelope's surface, m².
  const cell = (2 * Math.PI * (1 - low) * (a * b + a * h + b * h)) / 3 / (RINGS * SECTORS);
  const leaf = new Float64Array(RINGS * SECTORS);
  for (const { p: c, w } of cards) {
    const d = [(c[0] - mid(x)) / a, (c[1] - mid(y)) / b, (c[2] - mid(z)) / h];
    const r = dmath.hypot(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0);
    // Equal steps of height on the unit sphere are equal areas.
    const up = (d[2] ?? 0) / Math.max(1e-6, r);
    if (r < 0.5 || up < low) continue;
    const ring = Math.min(RINGS - 1, Math.floor(((up - low) / (1 - low)) * RINGS));
    const turn = dmath.atan2(d[1] ?? 0, d[0] ?? 0) / (2 * Math.PI) + 0.5;
    const at = ring * SECTORS + Math.min(SECTORS - 1, Math.floor(turn * SECTORS));
    leaf[at] = (leaf[at] ?? 0) + w;
  }
  return leaf.filter((w) => w > cell).length / leaf.length;
}

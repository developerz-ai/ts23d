// How much of a crown's outside carries leaves: the check that would have caught an oak with foliage
// at its branch tips only and a pine hollow over its bole. Seen from the heart of the crown, the sky is
// cut into equal cells; one counts as leafy when the painted leaves in it, in the outer half of the
// crown's envelope, hide enough of it. Leaves behind one another hide the same sky once, and the clear
// part of a card hides none.

import {
  add,
  type CompiledAsset,
  cross,
  dmath,
  dot,
  length,
  type Mesh,
  scale,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import {
  DEFAULT_SHEET,
  paintedRegions,
  regionsSampled,
  sheetFor,
} from '@developerz.ai/ts23d/material';

const RINGS = 9;
const SECTORS = 24;
/** Points of sky along each side of a cell. */
const FINE = 12;
/** Share of a cell's sky that leaves hide in a crown one cannot see through. */
const HIDDEN = 0.4;
/** Sine of the angle (3°) under which a card counts as seen edge-on. */
const EDGE_ON = 0.05;
/** Edge of the sheet the leaves are read from, texels. */
const SIZE = 2048;

/** Whether the sheet is leaf (not clear) at a texture coordinate. */
function painting(asset: CompiledAsset): (u: number, v: number) => boolean {
  const sheet = sheetFor(asset, { ...DEFAULT_SHEET, size: SIZE });
  const { albedo } = paintedRegions(sheet, regionsSampled(asset));
  const texel = (t: number): number => Math.min(SIZE - 1, Math.floor((t - Math.floor(t)) * SIZE));
  return (u, v) => (albedo[(texel(v) * SIZE + texel(u)) * 4 + 3] ?? 0) >= 128;
}

/** Points on the painted leaves of `m` that show their face to `eye`, one per `gap` metres. */
function leafPoints(
  m: Mesh,
  leaf: (u: number, v: number) => boolean,
  gap: number,
  eye: Vec3,
): Vec3[] {
  const at = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  const out: Vec3[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [i, j, k] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const [a, p, q] = [at(i), sub(at(j), at(i)), sub(at(k), at(i))];
    const uv = (c: 0 | 1, x: number, y: number): number =>
      (m.uvs[i * 2 + c] ?? 0) * (1 - x - y) +
      (m.uvs[j * 2 + c] ?? 0) * x +
      (m.uvs[k * 2 + c] ?? 0) * y;
    // In line with the eye a card is a thread, and hides nothing.
    const [off, square] = [sub(a, eye), cross(p, q)];
    if (Math.abs(dot(square, off)) < EDGE_ON * length(square) * length(off)) continue;
    const n = Math.max(1, Math.ceil(Math.max(length(p), length(q)) / gap));
    for (let g = 0; g < n; g++)
      for (let h = 0; g + h < n; h++) {
        const [x, y] = [(g + 1 / 3) / n, (h + 1 / 3) / n];
        if (leaf(uv(0, x, y), uv(1, x, y))) out.push(add(a, add(scale(p, x), scale(q, y))));
      }
  }
  return out;
}

/** Share (0..1) of the upper crown's directions, from 20° under level to straight up, that show leaves. */
export function crownCover(asset: CompiledAsset, leaves = 'leaves'): number {
  const cards = { ...asset, parts: asset.parts.filter((p) => p.name === leaves && p.mesh) };
  const [lo, hi]: [number[], number[]] = [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ];
  for (const { mesh } of cards.parts)
    mesh?.positions.forEach((v, i) => {
      lo[i % 3] = Math.min(lo[i % 3] ?? v, v);
      hi[i % 3] = Math.max(hi[i % 3] ?? v, v);
    });
  const mid = (k: number): number => ((lo[k] ?? 0) + (hi[k] ?? 0)) / 2;
  const half = (k: number): number => Math.max(1e-6, ((hi[k] ?? 0) - (lo[k] ?? 0)) / 2);
  const low = dmath.sin((-20 * Math.PI) / 180);
  const [rows, columns] = [RINGS * FINE, SECTORS * FINE];
  const hidden = new Uint8Array(rows * columns);
  // Two points to a step of sky at the rim of the crown, where the steps are widest.
  const gap = (Math.PI * Math.max(half(0), half(1))) / columns;
  const leaf = painting(cards);
  for (const { mesh } of cards.parts)
    for (const p of mesh ? leafPoints(mesh, leaf, gap, [mid(0), mid(1), mid(2)]) : []) {
      const d = [0, 1, 2].map((k) => ((p[k] ?? 0) - mid(k)) / half(k));
      const r = dmath.hypot(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0);
      // Equal steps of height on the unit sphere are equal areas.
      const up = (d[2] ?? 0) / Math.max(1e-6, r);
      if (r < 0.5 || up < low) continue;
      const row = Math.min(rows - 1, Math.floor(((up - low) / (1 - low)) * rows));
      const turn = dmath.atan2(d[1] ?? 0, d[0] ?? 0) / (2 * Math.PI) + 0.5;
      hidden[row * columns + Math.min(columns - 1, Math.floor(turn * columns))] = 1;
    }
  const share = new Float64Array(RINGS * SECTORS);
  hidden.forEach((v, i) => {
    const cell = Math.floor(i / columns / FINE) * SECTORS + Math.floor((i % columns) / FINE);
    share[cell] = (share[cell] ?? 0) + v / (FINE * FINE);
  });
  return share.filter((s) => s >= HIDDEN).length / share.length;
}

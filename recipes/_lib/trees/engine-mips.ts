// What an engine leaves of a far crown. Our renderers rescale every mip's alpha to keep the leaf area
// (src/render/alpha-mips.ts); an engine that builds plain box mips from the exported PNG does not, and
// leaves thinner than a texel average under the alpha cut and vanish. A test asks here how much of a
// painted leaf's area is left, level by level.

import { type CompiledAsset, cross, dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import {
  cellRect,
  DEFAULT_SHEET,
  type FoliageCellId,
  paintedRegions,
  regionAt,
  regionsSampled,
  STRIP_H,
  STRIP_ROWS,
  sheetFor,
} from '@developerz.ai/ts23d/material';

/** Edge of the exported sheet, texels. */
const SIZE = 2048;
const CUT = 0.5;

interface Window {
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly h: number;
}

interface Mip {
  readonly w: number;
  readonly h: number;
  readonly alpha: Float64Array;
}

/** The alpha of the window `at` at mip 0 and each of `levels` box mips below. */
function mips(albedo: Uint8Array, at: Window, levels: number): Mip[] {
  const out: Mip[] = [
    {
      w: at.w,
      h: at.h,
      alpha: Float64Array.from(
        { length: at.w * at.h },
        (_, i) =>
          (albedo[((at.y0 + Math.floor(i / at.w)) * SIZE + at.x0 + (i % at.w)) * 4 + 3] ?? 0) / 255,
      ),
    },
  ];
  for (let k = 0; k < levels; k++) {
    const from = out[k];
    if (!from) break;
    const [w, h] = [from.w / 2, from.h / 2];
    const alpha = Float64Array.from({ length: w * h }, (_, i) => {
      const j = 2 * Math.floor(i / w) * from.w + 2 * (i % w);
      const [a, c] = [from.alpha, from.w];
      return ((a[j] ?? 0) + (a[j + 1] ?? 0) + (a[j + c] ?? 0) + (a[j + c + 1] ?? 0)) / 4;
    });
    out.push({ w, h, alpha });
  }
  return out;
}

/** Share of a mip's texels that pass the alpha cut. */
const share = ({ alpha }: Mip): number =>
  alpha.reduce((s, v) => s + (v >= CUT ? 1 : 0), 0) / alpha.length;

/** Fewest points looked at along each side of a triangle; one a texel where it spans more of them. */
const LOOK = 24;

/** Area (m²) of `m` that passes the alpha cut at a mip of the strip row at `v0`: only what its triangles
 * reach counts, not what is painted beside them. */
function leafArea(m: Mesh, { w, h, alpha }: Mip, v0: number): number {
  let sum = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const at = (a: Float32Array, size: number, k: number, c: number): number =>
      a[(ids[k] ?? 0) * size + c] ?? 0;
    const edge = (k: number): Vec3 => [
      at(m.positions, 3, k, 0) - at(m.positions, 3, 0, 0),
      at(m.positions, 3, k, 1) - at(m.positions, 3, 0, 1),
      at(m.positions, 3, k, 2) - at(m.positions, 3, 0, 2),
    ];
    const long = [0, 1, 2].map((k) => {
      const next = (k + 1) % 3;
      const texels = (c: number, size: number): number =>
        Math.abs(at(m.uvs, 2, next, c) - at(m.uvs, 2, k, c)) * size;
      return Math.max(texels(0, w), texels(1, h / STRIP_H));
    });
    const n = Math.max(LOOK, Math.ceil(Math.max(...long)));
    let leaf = 0;
    const look = (i: number, j: number): void => {
      const uv = [0, 1].map(
        (c) =>
          at(m.uvs, 2, 0, c) +
          ((at(m.uvs, 2, 1, c) - at(m.uvs, 2, 0, c)) * i +
            (at(m.uvs, 2, 2, c) - at(m.uvs, 2, 0, c)) * j) /
            n,
      );
      const u = (uv[0] ?? 0) - Math.floor(uv[0] ?? 0);
      const v = ((uv[1] ?? 0) - v0) / STRIP_H;
      const x = Math.min(w - 1, Math.floor(u * w));
      const y = Math.min(h - 1, Math.max(0, Math.floor(v * h)));
      if ((alpha[y * w + x] ?? 0) >= CUT) leaf++;
    };
    for (let j = 0; j < n; j++)
      for (let i = 0; i + j < n; i++) {
        look(i + 1 / 3, j + 1 / 3);
        if (i + j + 1 < n) look(i + 2 / 3, j + 2 / 3);
      }
    sum += (dmath.norm(cross(edge(1), edge(2))) / 2) * (leaf / (n * n));
  }
  return sum;
}

const relative = (s: readonly number[]): number[] => s.slice(1).map((v) => v / (s[0] ?? 1));

/** Leaf area of a sheet cell at box mips 1, 2 and 3, as a share of the painted one. */
export function cellLeft(cell: FoliageCellId): number[] {
  const r = cellRect(cell);
  const at = { x0: r.u0 * SIZE, y0: r.v0 * SIZE, w: SIZE / 16, h: SIZE / 16 };
  const sheet = sheetFor([], { ...DEFAULT_SHEET, size: SIZE });
  const region = regionAt((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
  return relative(mips(paintedRegions(sheet, [region]).albedo, at, 3).map(share));
}

/** The same for the cutout part `leaves` of `asset`, over the triangles that show its one strip. */
export function stripLeft(asset: CompiledAsset, leaves = 'leaves'): number[] {
  const cards = { ...asset, parts: asset.parts.filter((p) => p.name === leaves) };
  const [row, ...more] = regionsSampled(cards);
  if (row === undefined || more.length > 0 || row >= STRIP_ROWS)
    throw new RangeError(`'${leaves}' lies on regions ${[row, ...more].join()}, not on one strip`);
  const h = SIZE * STRIP_H;
  const { albedo } = paintedRegions(sheetFor(asset, { ...DEFAULT_SHEET, size: SIZE }), [row]);
  const left = mips(albedo, { x0: 0, y0: row * h, w: SIZE, h }, 3).map((mip) =>
    cards.parts.reduce((s, { mesh }) => s + (mesh ? leafArea(mesh, mip, row * STRIP_H) : 0), 0),
  );
  if (!left[0])
    throw new RangeError(`'${leaves}' shows no leaf: its triangles lie beside the paint`);
  return relative(left);
}

// How far a LOD's colours lie from LOD0's, as a viewer sees the switch: both rendered through the same
// lens, the picture cut into squares, and each square that the animal fills in both compared by its mean
// colour (CIEDE2000). Means over the whole animal hid what the eye catches first, a pale thigh beside a
// dark belly; a square is about a paw wide.

import {
  type Asset,
  type CompiledAsset,
  ciede2000,
  compile,
  dmath,
  labOfLinear,
  renderBeauty,
  sheetFor,
  type Vec3,
} from '@developerz.ai/ts23d';

const [WIDTH, HEIGHT, SQUARE] = [240, 180, 12];
/** Both sides and three quarters from the front, level with the animal. */
const VIEWS = [-90, 90, -45] as const;

export interface Drift {
  /** Mean and worst colour difference over all squares, and how many there were. */
  readonly mean: number;
  readonly worst: number;
  readonly squares: number;
  /** Each square's view, column, row, difference and lightness (LOD0's, then the other's). */
  readonly at: readonly { view: number; x: number; y: number; dE: number; l: [number, number] }[];
}

const linear = (byte: number): number => {
  const v = byte / 255;
  return v <= 0.04045 ? v / 12.92 : dmath.pow((v + 0.055) / 1.055, 2.4);
};

/** Mean colour of one square, or null where the animal does not fill it. */
function square(r: { rgba: Uint8Array; mask: Uint8Array }, x: number, y: number): Vec3 | null {
  const sum: [number, number, number] = [0, 0, 0];
  for (let j = 0; j < SQUARE; j++)
    for (let i = 0; i < SQUARE; i++) {
      const p = (y * SQUARE + j) * WIDTH + x * SQUARE + i;
      if ((r.mask[p] ?? 0) < 200) return null;
      for (const k of [0, 1, 2] as const) sum[k] += linear(r.rgba[p * 4 + k] ?? 0);
    }
  const n = SQUARE * SQUARE;
  return [sum[0] / n, sum[1] / n, sum[2] / n];
}

/** `far` against `near`, square by square. */
export function drift(near: CompiledAsset, far: CompiledAsset): Drift {
  const sheet = sheetFor([near, far]);
  const at = VIEWS.flatMap((azDeg) => {
    const [a, b] = [near, far].map((c) =>
      renderBeauty(c, {
        ...{ width: WIDTH, height: HEIGHT, supersample: 1, azDeg, elDeg: 5, frameFrom: near },
        sheet,
      }),
    );
    const out: Drift['at'][number][] = [];
    for (let y = 0; a && b && y < HEIGHT / SQUARE; y++)
      for (let x = 0; x < WIDTH / SQUARE; x++) {
        const [p, q] = [square(a, x, y), square(b, x, y)];
        if (!p || !q) continue;
        const [u, v] = [labOfLinear(p), labOfLinear(q)];
        out.push({ view: azDeg, x, y, dE: ciede2000(u, v), l: [u[0], v[0]] });
      }
    return out;
  });
  const all = at.map((s) => s.dE);
  return {
    mean: all.reduce((s, d) => s + d, 0) / Math.max(1, all.length),
    worst: Math.max(0, ...all),
    squares: all.length,
    at,
  };
}

/** The drift of one of an asset's LODs from its LOD0. */
export const lodDrift = (asset: Asset, lod: 1 | 2): Drift =>
  drift(compile(asset, { lod: 0 }), compile(asset, { lod }));

// Where a neck enters its head. The neck's last rings draw in and end inside the skull; the skull's
// collar comes down over them, leans the way the neck comes (the sculpt is mirrored, the necks are not)
// and bends with it. And the heads' scales: the neck's strip wrapped round skull and jaw, small at the snout.

import { dmath, type Mesh, mappedOnto, merge, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { pinKeratinAt, SCALES } from './material.ts';

const ramp = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Share of its radius a neck has lost at arc fraction `u`: all of its thickness that would show. */
export const drawnIn = (u: number): number => 0.52 * ramp(0.905, 0.985, u);

/** How far the collar runs down the neck, skull units (metres at size 1). */
export const COLLAR = 0.25;

/** `m`, in the skull's frame, with its collar leant sideways: `back` is the way to the neck in the
 *  skull's plane of symmetry, `side` the metres across it for every metre down. */
export function leant(m: Mesh, back: readonly [number, number], side: number): Mesh {
  const positions = m.positions.slice();
  const normals = m.normals.slice();
  for (let i = 0; i < positions.length; i += 3) {
    const t = down([positions[i] ?? 0, 0, positions[i + 2] ?? 0], back);
    if (t <= 0) continue;
    // Eases in over the first 6 cm, then runs straight.
    const bend = Math.min(1, t / 0.06);
    positions[i + 1] = (positions[i + 1] ?? 0) + side * t * bend;
    const slope = side * Math.min(1, (2 * t) / 0.06);
    const ny = normals[i + 1] ?? 0;
    const n: Vec3 = [
      (normals[i] ?? 0) - slope * back[0] * ny,
      ny,
      (normals[i + 2] ?? 0) - slope * back[1] * ny,
    ];
    const l = dmath.hypot(n[0], n[1], n[2]) || 1;
    normals.set([n[0] / l, n[1] / l, n[2] / l], i);
  }
  return { ...m, positions, normals };
}

/** Metres of a skull point down the neck from the occiput. */
export const down = (p: Vec3, back: readonly [number, number]): number =>
  p[0] * back[0] + (p[2] + 0.03) * back[1] - 0.02;

/** How much a skull point follows the neck's last bone and not the head's: the collar bends. */
export const withNeck = (p: Vec3, back: readonly [number, number]): number =>
  0.9 * ramp(0.05, COLLAR - 0.02, down(p, back));

/** Rows of the strip from the crown to the chin. */
const BANDS = 2;
/** Texture metres along the head from its middle to `x`: scales shorten from the nape to the snout. */
const alongHead = (x: number): number => {
  const k = Math.max(0, x - 0.05);
  return 1.5 * x + 2.2 * k * k;
};

export interface Wrap {
  /** Height of the axis the strip goes round, skull frame. */
  readonly axisZ: number;
  /** The way down the neck, for a skull with a collar. */
  readonly back?: readonly [number, number];
  /** Horn, not skin: grown spikes. */
  readonly horn?: (p: Vec3) => boolean;
}

/**
 * Skull or jaw `m`, in the skull's frame, on the scale strip. Round the head the strip runs from the
 * crown to the chin and back, so its rows close up as the snout narrows; round the collar it runs about
 * the neck, as the neck's own does. Spikes grown out of the skull take the keratin strip.
 */
export function scaled(m: Mesh, o: Wrap): Mesh {
  const r = stripRect(SCALES);
  const du = (r.u1 - r.u0) / r.metres;
  const { back, horn } = o;
  const P = (v: number): Vec3 => [
    m.positions[v * 3] ?? 0,
    m.positions[v * 3 + 1] ?? 0,
    m.positions[v * 3 + 2] ?? 0,
  ];
  const zigzag = (x: number): number => {
    const f = x - Math.floor(x);
    return Math.floor(x) % 2 === 0 ? f : 1 - f;
  };
  const uvOf = (p: Vec3, collar: boolean): readonly [number, number] => {
    const [x, y, z] = p;
    const round =
      collar && back
        ? dmath.atan2(Math.abs(y), (z + 0.03) * back[0] - x * back[1])
        : dmath.atan2(Math.abs(y), z - o.axisZ);
    const u = collar && back ? 1 - 1.4 * down(p, back) : 0.4 + alongHead(x);
    return [r.u0 + u * du, r.v0 + zigzag((round / Math.PI) * BANDS) * (r.v1 - r.v0)];
  };
  const piece = (of: (ids: readonly number[]) => 0 | 1 | 2, want: 0 | 1 | 2): Mesh => {
    const from: number[] = [];
    const indices: number[] = [];
    const made = new Map<number, number>();
    for (let t = 0; t < m.indices.length; t += 3) {
      const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
      if (of(ids) !== want) continue;
      for (const v of ids) {
        const id = made.get(v) ?? from.length;
        if (id === from.length) {
          made.set(v, id);
          from.push(v);
        }
        indices.push(id);
      }
    }
    const pick = (a: Float32Array): Float32Array =>
      Float32Array.from(from.flatMap((v) => [a[v * 3] ?? 0, a[v * 3 + 1] ?? 0, a[v * 3 + 2] ?? 0]));
    return {
      positions: pick(m.positions),
      normals: pick(m.normals),
      colors: pick(m.colors),
      uvs: Float32Array.from(from.flatMap((v) => [...uvOf(P(v), want === 1)])),
      indices: Uint32Array.from(indices),
    };
  };
  const kind = (ids: readonly number[]): 0 | 1 | 2 => {
    const p = ids.map(P);
    if (horn && p.every(horn)) return 2;
    return back && p.every((q) => down(q, back) > 0.02) ? 1 : 0;
  };
  const skin = mappedOnto(merge([piece(kind, 0), piece(kind, 1)]), SCALES);
  const spikes = piece(kind, 2);
  return spikes.indices.length > 0 ? merge([skin, pinKeratinAt(spikes, 0.6)]) : skin;
}

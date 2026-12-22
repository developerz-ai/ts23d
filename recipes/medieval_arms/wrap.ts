// Leather over cord: a sleeve round a bar along X whose ribs lean like a screw thread. The sword's
// grip is one, the binding under the axe head another.

import { dmath, type Mesh, merge, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { LEATHER } from './materials.ts';
import { cap, dressed, mix, quilt, type Stitch, smooth01, tinted, tube } from './shape.ts';

export interface Corded {
  readonly from: number;
  readonly to: number;
  /** Turns of cord. */
  readonly ribs: number;
  readonly rows: number;
  readonly segments: number;
  /** How far a cord stands out of the sleeve, metres. */
  readonly proud: number;
  /** Half width (Y) and half depth (Z) at fraction `s` of the length. */
  readonly section: (s: number) => Vec2;
  /** The bar's centre line, when it is not straight. */
  readonly centre?: (x: number) => number;
  /** 0 dark and whole … 1 rubbed to the skin, at `s` along and `side` (0 face, 1 edge). */
  readonly rubbed: (s: number, side: number) => number;
  readonly lod: number;
}

export function corded(o: Corded): Mesh {
  const span = o.to - o.from;
  const middle = o.centre ?? (() => 0);
  const rib = (s: number, turn: number): number => {
    const phase = s * o.ribs - turn;
    const f = 2 * (phase - Math.floor(phase)) - 1;
    const bound = smooth01(s / 0.03) * smooth01((1 - s) / 0.03);
    return bound * (Math.sqrt(Math.max(0, 1 - f * f)) - 0.55);
  };
  const list = Array.from({ length: o.rows + 1 }, (_, i) => i / o.rows);
  const rings = list.map((s) => {
    const [wide, deep] = o.section(s);
    const x = mix(o.from, o.to, s);
    return Array.from({ length: o.segments }, (_, k): Vec3 => {
      const a = (k / o.segments) * Math.PI * 2;
      const proud = o.lod === 0 ? o.proud * rib(s, k / o.segments) : 0;
      const [cs, sn] = [dmath.cos(a), dmath.sin(a)];
      // A little squarer than an ellipse: it must not turn in the hand.
      const sq = 1 / dmath.pow(cs * cs * cs * cs + sn * sn * sn * sn, 0.07);
      return [x, middle(x) + (wide * sq + proud) * cs, (deep * sq + proud) * sn];
    });
  });
  // Pebbled leather has no direction: across the sheet is along the bar, so no row ends on a seam.
  const skin = tube(
    rings,
    list.map(() => 0),
  ).map((row, i) => row.map((q): Stitch => ({ p: q.p, m: [q.m[1] + 0.3, (list[i] ?? 0) * span] })));
  const ends = [cap(rings.at(-1) ?? [], endOn), cap([...(rings[0] ?? [])].reverse(), endOn)];
  const mesh = tinted(merge([quilt(skin), ...ends]), ([x, y, z]) => {
    const s = (x - o.from) / span;
    const [wide, deep] = o.section(s);
    const side = (y - middle(x)) / wide;
    const turn = dmath.atan2(z / deep, side) / (Math.PI * 2);
    const high = o.lod === 0 ? rib(s, turn < 0 ? turn + 1 : turn) : 0.1;
    const worn = o.lod === 2 ? 0.4 : o.rubbed(s, Math.min(1, Math.abs(side) * 0.8));
    const rub = smooth01((high + 0.1) / 0.5) * worn;
    const k = 0.62 + 0.38 * smooth01((high + 0.5) / 0.7);
    return [k * mix(0.36, 0.95, rub), k * mix(0.31, 0.88, rub), k * mix(0.29, 0.8, rub)];
  });
  return dressed(mesh, { board: LEATHER, hardAngle: 60, lod: o.lod });
}

const endOn = (p: Vec3): Vec2 => [p[1], p[2] + 0.015];

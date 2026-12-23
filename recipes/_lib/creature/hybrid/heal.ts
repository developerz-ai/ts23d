// A clone stamp in metres: skin under a mask takes the coat of the skin a step away (grain,
// relief and roughness together), then the tone of its own surroundings. It takes an old mark out
// of a model's maps without leaving a smooth patch, which is what repainting one colour does.

import type { Vec3 } from '@developerz.ai/ts23d';
import { donors } from './donor.ts';
import { eachPlace, type Maps } from './paint.ts';
import { type Box, boxOf, frameOf, point, type Surface } from './surface.ts';
import { meanColour, toneGain } from './tone.ts';

export interface Heal {
  /** 0..1 per position: what is replaced. */
  readonly mask: (p: Vec3) => number;
  /** From a masked place to the skin it copies, metres. A straight step may leave a curved body:
   *  the first that lands on whole skin is taken, else the one that comes nearest. */
  readonly steps: readonly Vec3[];
  /** Metres the tone is averaged over on either side. */
  readonly tone: number;
  /** A box that holds every place the mask covers: nothing outside it is asked. */
  readonly within?: Box;
}

export function heal(maps: Maps, o: Heal): void {
  const skin = marked(maps.skin, o);
  const from = donors(maps.skin, skin.texels, skin.flags, o.steps);
  const read = boxOf(maps.skin, [...skin.texels, ...from]);
  const mean = meanColour(maps, o.tone, read, skin.flags);
  const fresh = skin.texels.map((t, n): Vec3 => {
    const [m, source, was] = [skin.shares[n] ?? 0, from[n] ?? -1, maps.colour(t)];
    if (source < 0) return was;
    const c = maps.colour(source);
    const gain = toneGain(mean(point(maps.skin, t)), mean(point(maps.skin, source)));
    const mix = (k: 0 | 1 | 2) => was[k] * (1 - m) + c[k] * gain[k] * m;
    return [mix(0), mix(1), mix(2)];
  });
  for (const [n, c] of fresh.entries()) maps.setColour(skin.texels[n] ?? 0, c);

  const coarse = marked(maps.coarse, o);
  const under = donors(maps.coarse, coarse.texels, coarse.flags, o.steps);
  const relief = coarse.texels.map((t, n) => {
    const source = under[n] ?? -1;
    return source < 0 ? null : skinFrom(maps, t, source, coarse.shares[n] ?? 0);
  });
  for (const [n, r] of relief.entries()) {
    if (!r) continue;
    const t = coarse.texels[n] ?? 0;
    maps.setSlope(t, r.slope[0], r.slope[1]);
    maps.orm.data[t * 4 + 1] = Math.round(r.rough);
  }
}

/** The texels under the mask, how much of each it covers, and the same texels as flags. */
function marked(s: Surface, o: Heal) {
  const texels: number[] = [];
  const shares: number[] = [];
  const flags = new Uint8Array(s.tri.length);
  eachPlace(
    s,
    (same, p) => {
      const m = o.mask(p);
      if (!(m > 0)) return;
      for (const t of same) {
        texels.push(t);
        shares.push(m);
        flags[t] = 1;
      }
    },
    o.within,
  );
  return { texels, shares, flags };
}

/** Relief and roughness of `from` laid at `t` by `m`: the slope goes over as a direction on the
 *  animal, because the two places may lie turned in the map. */
function skinFrom(maps: Maps, t: number, from: number, m: number) {
  const [[u, v], [su, sv]] = [maps.slope(t), maps.slope(from)];
  const [right, up] = frameOf(maps.coarse, from);
  const [toRight, toUp] = frameOf(maps.coarse, t);
  const g: Vec3 = [
    su * right[0] + sv * up[0],
    su * right[1] + sv * up[1],
    su * right[2] + sv * up[2],
  ];
  const rough = (o: number) => maps.orm.data[o * 4 + 1] ?? 0;
  return {
    slope: [u * (1 - m) + dot(g, toRight) * m, v * (1 - m) + dot(g, toUp) * m] as const,
    rough: rough(t) * (1 - m) + rough(from) * m,
  };
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Steps square off a stroke, at the given multiples of the animal's height `h`. */
export const across = (normal: Vec3, by: readonly number[], h: number): Vec3[] =>
  by.map((k) => [normal[0] * k * h, normal[1] * k * h, normal[2] * k * h]);

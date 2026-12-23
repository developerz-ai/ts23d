// The Delver from a command view: his halves part in value, and his front is dressed on every LOD.
// As he was, coat and trousers were one olive and the far chest was bare.

import { describe, expect, it } from 'bun:test';
import {
  compile,
  dmath,
  insideSolid,
  type Lod,
  type Mesh,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { assertOutward } from '@developerz.ai/ts23d/testing';
import { clearance, frontAt } from '../_lib/rts/clearance.ts';
import { HEAD } from '../_lib/rts/head.ts';
import { EYE_WHITE } from './headgear.ts';
import { rts_worker } from './rts_worker.ts';
import { CABLE_R, coil, PACK_SIDE } from './tools.ts';

const part = (lod: Lod, name: string): Mesh => {
  const m = compile(rts_worker, { lod }).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no ${name} at LOD${lod}`);
  return m;
};
const light = (m: Mesh): number => {
  let sum = 0;
  for (let i = 0; i < m.colors.length; i += 3)
    sum +=
      0.2126 * (m.colors[i] ?? 0) +
      0.7152 * (m.colors[i + 1] ?? 0) +
      0.0722 * (m.colors[i + 2] ?? 0);
  return sum / (m.colors.length / 3);
};

/** Metres the plate's corners stand in front of the leg behind them, at the least; the leg in as many
 *  parts as the plate spans. */
function gapAlong(plate: Mesh, leg: readonly Mesh[]): number {
  let least = Number.POSITIVE_INFINITY;
  for (let i = 0; i < plate.positions.length; i += 3) {
    const p: Vec3 = [
      plate.positions[i] ?? 0,
      plate.positions[i + 1] ?? 0,
      plate.positions[i + 2] ?? 0,
    ];
    const front = Math.max(...leg.map((m) => frontAt(m, p[1], p[2])));
    // No leg behind a corner is no clearance: the plate hangs beside him.
    least = Math.min(least, Number.isFinite(front) ? p[0] - front : -1);
  }
  return least;
}

describe('rts_worker value groups', () => {
  for (const lod of [0, 1, 2] as const) {
    it(`LOD${lod}: trousers a good step darker than the coat`, () => {
      expect(light(part(lod, 'thigh_l'))).toBeLessThan(0.6 * light(part(lod, 'torso')));
    });

    it(`LOD${lod}: the apron covers him from the thighs to the chest`, () => {
      const z = part(lod, 'apron').positions.filter((_, i) => i % 3 === 2);
      expect(Math.max(...z)).toBeGreaterThan(1.28);
      expect(Math.min(...z)).toBeLessThan(0.8);
    });
  }
});

describe('rts_worker under his hat', () => {
  it('shades the eyes and brows as deep as the skin they lie on', () => {
    // The brim darkened the head alone, and the whites of his eyes stood out of its shade.
    const lit = (name: string): number => {
      const m = part(0, name);
      let most = 0;
      for (let i = 0; i < m.positions.length; i += 3) {
        const z = (m.positions[i + 2] ?? 0) - HEAD[2];
        if (z < 0 || z > 0.034 || (m.positions[i] ?? 0) < HEAD[0] + 0.06) continue;
        const c = [m.colors[i] ?? 0, m.colors[i + 1] ?? 0, m.colors[i + 2] ?? 0];
        most = Math.max(most, 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0));
      }
      return most;
    };
    expect(lit('face')).toBeGreaterThan(0);
    const [r, g, b] = EYE_WHITE;
    // (Before, 0.85 of the paint, in baked contact shade alone; the skin there is at half its own.)
    expect(lit('face')).toBeLessThan(0.72 * (0.2126 * r + 0.7152 * g + 0.0722 * b));
  });

  it('closes the hair into the head behind, where its flats are widest', () => {
    for (const lod of [0, 1] as const) {
      const [head, face] = [part(lod, 'head'), part(lod, 'face')];
      /** The hair's lower edge behind: bearing and distance from the middle of the head. */
      const edge: { a: number; r: number; at: Vec3 }[] = [];
      for (let i = 0; i < face.positions.length; i += 3) {
        const at: Vec3 = [
          face.positions[i] ?? 0,
          face.positions[i + 1] ?? 0,
          face.positions[i + 2] ?? 0,
        ];
        const [x, y] = [at[0] - HEAD[0], at[1]];
        if (x < -0.03 && Math.abs(at[2] - HEAD[2] + 0.06) < 0.004)
          edge.push({ a: dmath.atan2(y, x), r: dmath.hypot(x, y), at });
      }
      expect(edge.length).toBeGreaterThan(8);
      for (const { a } of edge) {
        // Its foot: the innermost point on the same bearing.
        const [foot] = edge.filter((p) => Math.abs(p.a - a) < 0.06).sort((p, q) => p.r - q.r);
        expect([lod, foot && insideSolid(foot.at, head)]).toEqual([lod, true]);
      }
    }
  });
});

describe('rts_worker clothes', () => {
  it('LOD2: apron, straps, belt and knee pads lie outside him over their whole width', () => {
    const coat = [part(2, 'torso')];
    // (To the last ring of the coat: past it the straps end on the shoulders.)
    for (const name of ['apron', 'belt']) {
      const { least, looked } = clearance(part(2, name), coat, 1.44);
      expect(looked).toBeGreaterThan(200);
      expect([name, least > 0.004]).toEqual([name, true]);
    }
    for (const k of ['l', 'r']) {
      const [pad, leg] = [part(2, `knee_pad_${k}`), [part(2, `shin_${k}`), part(2, `thigh_${k}`)]];
      expect(gapAlong(pad, leg)).toBeGreaterThan(0.002);
      // Hung beside the leg it clears nothing.
      const beside = pad.positions.map((v, i) => (i % 3 === 1 ? v + 0.3 : v));
      expect(gapAlong({ ...pad, positions: beside }, leg)).toBe(-1);
    }
  });

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: no fold of the coat comes through the apron's flaps`, () => {
      const coat = [part(lod, 'torso'), part(lod, 'coat_skirt')];
      const { least, looked } = clearance(part(lod, 'apron'), coat, 0.97);
      expect(looked).toBeGreaterThan(200);
      expect(least).toBeGreaterThan(0.002);
    }, 60_000);

  it('has a collar as tall as it is cut, 35 mm, not pressed into the end of the coat', () => {
    for (const lod of [0, 1] as const) {
      const z = part(lod, 'collar').positions.filter((_, i) => i % 3 === 2);
      expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(0.034);
    }
  });
});

it('LOD2: the canvas roll has an underside where it hangs over the ends of the lid', () => {
  const [roll, lid] = [part(2, 'tarp_roll'), part(2, 'pack_lid')];
  const wide = (m: Mesh): number => Math.max(...m.positions.filter((_, i) => i % 3 === 1));
  expect(wide(roll)).toBeGreaterThan(wide(lid) + 0.02);
  let under = 0;
  for (let t = 0; t < roll.indices.length; t += 3) {
    const v = (roll.indices[t] ?? 0) * 3;
    if ((roll.normals[v + 2] ?? 0) < -0.7) under++;
  }
  expect(under).toBeGreaterThan(0);
});

it('no face of the Delver is turned inward, the ridge on his hat among them', () => {
  for (const lod of [0, 1, 2] as const) assertOutward(compile(rts_worker, { lod }));
});

describe('rts_worker cable coil', () => {
  /** Metres between the nearest two places of the cable that are half a turn or more apart. */
  const apart = (path: readonly Vec3[], turns: number): number => {
    const half = Math.ceil((path.length - 1) / turns / 2);
    let least = Number.POSITIVE_INFINITY;
    for (let i = 0; i < path.length; i++)
      for (let j = i + half; j < path.length; j++)
        least = Math.min(least, dmath.hypot(...sub(path[i] as Vec3, path[j] as Vec3)));
    return least;
  };
  /** Share of the cable's first turn that lies against the pack's side. */
  const seated = (path: readonly Vec3[], turns: number): number => {
    const first = path.slice(0, Math.floor((path.length - 1) / turns));
    return first.filter((p) => -PACK_SIDE - p[1] < CABLE_R).length / first.length;
  };

  it('sees the coil as it was: turns 12 mm apart in a 25 mm cable, hung clear of the pack', () => {
    const old = Array.from({ length: 31 }, (_, i): Vec3 => {
      const a = (i / 30) * Math.PI * 5;
      return [dmath.cos(a) * 0.07, -0.165 - (i / 30) * 0.03, dmath.sin(a) * 0.075];
    });
    expect(apart(old, 2.5)).toBeLessThan(2 * CABLE_R);
    expect(seated(old, 2.5)).toBe(0);
  });

  it('lies on the pack and its turns lie on each other, not in each other', () => {
    const { path, turns } = coil(0);
    expect(turns).toBeGreaterThan(2);
    expect(apart(path, turns)).toBeGreaterThanOrEqual(2 * CABLE_R);
    expect(seated(path, turns)).toBeGreaterThan(0.6);
    expect(seated(coil(1).path, 1)).toBe(1);
  });
});

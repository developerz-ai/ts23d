// The trunk's outline read off the sculpt as a viewer sees it: from above the flank runs on from
// ribs to haunch (the loin was 0.38 of the chest's width between ribs at 0.5 and thighs outside
// them, so every quadruped was an hourglass), from the side the back stays level behind the withers.

import { describe, expect, it } from 'bun:test';
import { type Field, sculptField } from '../primitives/index.ts';
import { bodyEdits } from './creature-body.ts';
import type { Bones } from './creature-bones.ts';
import { bonesOf } from './creature-skeleton.ts';
import type { CreatureSpec } from './creature-spec.ts';

const C: CreatureSpec['colours'] = {
  coat: [0.5, 0.45, 0.4],
  nose: [0.02, 0.02, 0.02],
  iris: [0.6, 0.4, 0.1],
  keratin: [0.1, 0.09, 0.08],
};
const quad = (s: Partial<CreatureSpec>): CreatureSpec => ({
  skeleton: 'quadruped',
  mass: 40,
  length: 1.15,
  height: 0.8,
  colours: C,
  ...s,
});
const ANIMALS: Readonly<Record<string, CreatureSpec>> = {
  canid: quad({ family: 'canid' }),
  felid: quad({ family: 'felid', mass: 200, length: 1.95, height: 1, build: { width: 0.7 } }),
  ursid: quad({
    family: 'ursid',
    stance: 'plantigrade',
    mass: 400,
    length: 2.05,
    height: 1.1,
    build: { depth: 0.56, width: 0.85, tuck: 0.92 },
  }),
  bovid: quad({
    family: 'bovid',
    stance: 'unguligrade',
    mass: 600,
    length: 2.4,
    height: 1.4,
    build: { depth: 0.52, width: 0.75, tuck: 0.95 },
  }),
};

interface Outline {
  /** Narrowest flank ÷ the narrower of ribs and haunch, seen from above. */
  readonly waist: number;
  /** Deepest sag of the back between withers and croup, ÷ shoulder height. */
  readonly sag: number;
}

/** Half-widths and top heights of the body sculpt from the haunch to the shoulder. */
function outline(b: Bones, f: Field): Outline {
  const H = b.height;
  const joint = (name: string): number => b.legs.find((l) => l.name === name)?.joints[0]?.[0] ?? 0;
  const [rear, front] = [joint('hind'), joint('fore')];
  const step = H / 400;
  const reach = (from: readonly [number, number, number], k: 1 | 2): number => {
    const p: [number, number, number] = [...from];
    while (p[k] < 2 * H && f(p) < 0) p[k] += step;
    return p[k];
  };
  const wide: number[] = [];
  const top: number[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const x = rear + ((front - rear) * i) / n;
    let y = 0;
    for (let z = 0.55; z < 0.95; z += 0.04) y = Math.max(y, reach([x, 0, z * H], 1));
    wide.push(y);
    top.push(reach([x, 0, 0.75 * H], 2));
  }
  const third = Math.floor(n / 3);
  const mid = [third, 2 * third + 1] as const;
  return {
    waist:
      Math.min(...wide.slice(...mid)) /
      Math.min(Math.max(...wide.slice(0, third)), Math.max(...wide.slice(mid[1]))),
    sag: (Math.max(...top.slice(0, third)) - Math.min(...top.slice(...mid))) / H,
  };
}

const sculpt = (s: CreatureSpec, lod: number): Outline => {
  const b = bonesOf(s);
  const edits = bodyEdits(b, s, lod, 0.01 * s.height, C.keratin, C.coat);
  return outline(b, sculptField(edits, { color: C.coat }).field);
};

describe('the trunk from above and from the side', () => {
  it('sees an hourglass: ribs and haunch joined by a loin three quarters as wide', () => {
    // Three blobs in a row, the shape every quadruped had.
    const b = bonesOf(quad({ family: 'canid' }));
    const [x0, x1] = [b.legs[1]?.joints[0]?.[0] ?? 0, b.legs[0]?.joints[0]?.[0] ?? 0];
    const at = (t: number, r: number) => ({
      shape: 'ellipsoid' as const,
      at: [x0 + (x1 - x0) * t, 0, 0.7 * b.height] as [number, number, number],
      size: [0.35 * (x1 - x0), r, 0.3 * b.height] as [number, number, number],
    });
    const f = sculptField([at(0.1, 0.12), at(0.5, 0.08), at(0.9, 0.12)], { color: C.coat }).field;
    expect(outline(b, f).waist).toBeLessThan(0.75);
  });

  for (const [name, s] of Object.entries(ANIMALS))
    for (const lod of [0, 2] as const)
      it(`${name}, LOD${lod}: the waist keeps 0.8 of the ribs and the haunch`, () => {
        // Before the fix: 0.59–0.64 at LOD0, 0.69–0.74 at LOD2 (a big cat's is the leanest).
        const { waist } = sculpt(s, lod);
        expect(waist).toBeGreaterThan(0.8);
        expect(waist).toBeLessThan(1.1);
      });

  for (const [name, s] of Object.entries(ANIMALS))
    it(`${name}: the back sags at most 3 % of the shoulder height below the croup`, () => {
      expect(sculpt(s, 0).sag).toBeLessThan(0.03);
    });

  it('a leaner tuck still draws the waist in: a greyhound is narrower there than a barrel', () => {
    const at = (tuck: number): number =>
      sculpt(quad({ family: 'canid', build: { tuck } }), 0).waist;
    expect(at(0.95) - at(0.45)).toBeGreaterThan(0.04);
  });
});

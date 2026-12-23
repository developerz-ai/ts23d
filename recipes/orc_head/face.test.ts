// The orc's face close up: eyes that look at you, and one hide from brow to nape.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { SKIN_MATTE, SKIN_OILY } from '../_lib/face/skin-strip.ts';
import { orc_head } from './orc_head.ts';
import { EYE, SK } from './spec.ts';

const part = (a: ReturnType<typeof compiled>, name: string): Mesh => {
  const m = a.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part ${name}`);
  return m;
};
const at = (m: Mesh, i: number): [number, number, number] => [
  m.positions[i * 3] ?? 0,
  m.positions[i * 3 + 1] ?? 0,
  m.positions[i * 3 + 2] ?? 0,
];

describe('orc eyes', () => {
  // Before: `eye_*` glowed whole, two flat yellow lamps.
  it('the iris glows, and leaves a dark pupil in its middle', () => {
    const near = compiled(orc_head, 1);
    expect(near.glow?.map((g) => [...g.parts])).toEqual([['iris_*']]);
    const ring = part(near, 'iris_l');
    const off = Array.from({ length: ring.positions.length / 3 }, (_, i) => {
      const [, y, z] = at(ring, i);
      return dmath.hypot(y, z);
    });
    expect(Math.min(...off)).toBeGreaterThan(EYE.iris * 0.35);
    expect(Math.max(...off)).toBeLessThan(EYE.iris * 1.05);
    // (What shows through it is the ball's pupil.)
    const ball = part(near, 'eye_l');
    const lum = (i: number): number => (ball.colors[i * 3] ?? 0) + (ball.colors[i * 3 + 1] ?? 0);
    expect(lum(0)).toBeLessThan(0.1);
  }, 120_000);
});

describe('orc hide', () => {
  // Before: a glossy band down the forehead met the matt scalp in a sawtooth across it and the temples.
  it('wears one strip over the forehead and the temples', () => {
    const head = part(compiled(orc_head, 1), 'head');
    const other = [SKIN_OILY, SKIN_MATTE].map((s) => stripRect(s));
    let above = 0;
    let odd = 0;
    for (let i = 0; i < head.positions.length / 3; i++) {
      const [x, , z] = at(head, i);
      if (z < SK.brow[2] + 0.01 || x < SK.tragion[0]) continue;
      above++;
      const v = head.uvs[i * 2 + 1] ?? 0;
      if (other.some((r) => v > r.v0 && v < r.v1)) odd++;
    }
    expect([above > 200, odd]).toEqual([true, 0]);
  }, 120_000);
});

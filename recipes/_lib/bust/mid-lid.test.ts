// LOD1's upper lids (mid-lid.ts): a thin line on the margin and a lid over the ball. Painted on the face's
// own 5 mm mesh the line ended in black shards at the corners of the eye, and the ball stood bare
// under the brow (D1410).

import { expect, test } from 'bun:test';
import { dmath, type Mesh } from '@developerz.ai/ts23d';
import { ELF_BUST } from '../../elf_head/build.ts';
import { elf_head } from '../../elf_head/elf_head.ts';
import { GOBLIN_BUST } from '../../goblin_head/build.ts';
import { goblin_head } from '../../goblin_head/goblin_head.ts';
import { HUMAN_BUST } from '../../human_head/build.ts';
import { human_head } from '../../human_head/human_head.ts';
import { skullLandmarks, skullOf } from '../face/skull.ts';
import { BUILD, built, part } from './bust-checks.ts';
import { reach } from './drape/dressed.ts';
import { add, mul, type V } from './kit.ts';
import { midLids } from './mid-lid.ts';

const at = (m: Mesh, i: number, of: Float32Array = m.positions): V => [
  of[i * 3] ?? 0,
  of[i * 3 + 1] ?? 0,
  of[i * 3 + 2] ?? 0,
];
const lum = (c: V): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

test.each([
  ['human', human_head, HUMAN_BUST],
  ['elf', elf_head, ELF_BUST],
  ['goblin', goblin_head, GOBLIN_BUST],
] as const)(
  '%s at LOD1: a thin lash line and a lid over the ball',
  (_name, asset, bust) => {
    if (!bust.skull) throw new Error('a skull bust');
    const k = skullLandmarks(skullOf(bust.skull, bust.spec));
    const m = part(built(asset, 1), 'head');
    const { centre, r } = bust.eye;
    const lash = bust.zones?.lashes ?? bust.tone.cavity;
    // The line: all of the head's skin near an eye that is as dark as the lashes.
    let dark = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const v = [0, 1, 2].map((e) => m.indices[t + e] ?? 0);
      const p = v.map((i) => at(m, i));
      const [a, b, c] = p as [V, V, V];
      const mid = mul(add(add(a, b), c), 1 / 3);
      const off = dmath.hypot(mid[0] - centre[0], mid[1] - Math.abs(centre[1]), mid[2] - centre[2]);
      if (off > 1.8 * r || v.some((i) => lum(at(m, i, m.colors)) > 1.3 * lum(lash))) continue;
      // (As seen from the front.)
      dark += Math.abs((b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2])) / 2;
    }
    const wide = Math.abs(k.exocanthion[1]) - Math.abs(k.endocanthion[1]);
    expect(dark / wide).toBeGreaterThan(0.0004);
    expect(dark / wide).toBeLessThan(0.0021);
    // The lid: straight out of the ball 45° up, skin lies close over it, all across the eye.
    for (const turn of [-25, 0, 25]) {
      const [a, up] = [(turn * Math.PI) / 180, Math.PI / 4];
      const d: V = [dmath.cos(up) * dmath.cos(a), dmath.cos(up) * dmath.sin(a), dmath.sin(up)];
      expect(reach(m, [centre[0], Math.abs(centre[1]), centre[2]], d)).toBeLessThan(1.45 * r);
    }
  },
  BUILD,
);

test.each([1, 2] as const)('no slit opens between the lash line and the lid at LOD%i', (lod) => {
  if (!HUMAN_BUST.skull) throw new Error('a skull bust');
  const k = skullLandmarks(skullOf(HUMAN_BUST.skull, HUMAN_BUST.spec));
  const skin: V = [0.5, 0.3, 0.2];
  const lash: V = [0.01, 0.01, 0.01];
  // (A head of one vertex: the lids only ask it for a colour.)
  const head: Mesh = {
    positions: new Float32Array(3),
    normals: new Float32Array(3),
    colors: Float32Array.from(skin),
    uvs: new Float32Array(2),
    indices: new Uint32Array(0),
  };
  const m = midLids(head, k, HUMAN_BUST.eye, lash, lod);
  const n = m.positions.length / 3;
  const dark = (i: number): boolean => lum(at(m, i, m.colors)) < 0.02;
  const all = Array.from({ length: n }, (_, i) => i);
  const lid = all.filter((i) => !dark(i)).map((i) => at(m, i));
  // Each place along the lid's lower edge is a place on the line: its lowest skin at that width.
  const lines = all.filter(dark).map((i) => at(m, i));
  const widths = [...new Set(lid.map((p) => p[1].toFixed(5)))];
  expect(widths.length).toBeGreaterThan(8);
  for (const y of widths) {
    const edge = lid.filter((p) => p[1].toFixed(5) === y).reduce((a, b) => (b[2] < a[2] ? b : a));
    const near = Math.min(
      ...lines.map((q) => dmath.hypot(q[0] - edge[0], q[1] - edge[1], q[2] - edge[2])),
    );
    expect(near).toBeLessThan(1e-5);
  }
});

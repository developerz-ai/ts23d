import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Vec3 } from '@developerz.ai/ts23d';
import { CHARACTERS } from '../../face_demo/characters.ts';
import { faceHead } from './head.ts';
import { LEFT, mirrorY } from './landmarks.ts';
import { lashes, lidMargin } from './lashes.ts';
import { quadToMesh, stripUv, subdivide } from './quad.ts';
import { skinPoint } from './skin-ray.ts';

const LOOK = { color: [0.02, 0.01, 0.01], count: 22, steps: 18 } as const;

const faces = (['human', 'elf', 'dwarf', 'goblin', 'orc'] as const).map((name) => {
  const head = faceHead(CHARACTERS[name].character, createRng(1));
  const qm = subdivide(head.mesh);
  const skin = quadToMesh(qm, () => [0.5, 0.5, 0.5], stripUv('plain'));
  const eyes = [LEFT.eye, mirrorY(LEFT.eye)].map((at) => ({
    centre: head.map(at),
    r: 0.0128 * head.sizeAt(at),
  }));
  return { name, qm, skin, eyes };
});

describe('lashes', () => {
  it('the line runs along the open lid, from corner to corner, over every ball', () => {
    for (const { name, skin, eyes } of faces)
      for (const e of eyes) {
        const line = lidMargin(skin, e, 18);
        const ys = line.map((p) => p[1]);
        expect({ name, wide: (Math.max(...ys) - Math.min(...ys)) / e.r > 1.4 }).toEqual({
          name,
          wide: true,
        });
        // One unbroken line, over the ball: no jump down to the cheek or up on the brow.
        const jump = line.slice(1).map((p, i) => Math.abs(p[2] - (line[i]?.[2] ?? 0)) / e.r);
        expect({ name, jump: Math.max(...jump) < 0.35 }).toEqual({ name, jump: true });
        for (const p of line) {
          expect((p[2] - e.centre[2]) / e.r).toBeGreaterThan(-0.4);
          expect((p[2] - e.centre[2]) / e.r).toBeLessThan(1);
        }
      }
  });

  it('fails on lashes sunk in the lid: the skin lies under them, all the way round the ball', () => {
    for (const { name, qm, skin, eyes } of faces) {
      const m = lashes(skin, eyes, LOOK);
      if (!m) throw new Error(`${name} has no lashes`);
      /** The share of the lashes' vertices half a millimetre and more under the skin, moved `by`
       *  metres in toward the ball. */
      const sunk = (by: number): number => {
        let n = 0;
        for (let i = 0; i < m.positions.length; i += 3) {
          const p: Vec3 = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
          const eye = eyes[p[1] > 0 ? 0 : 1];
          if (!eye) continue;
          const e = eye.centre;
          const d: Vec3 = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
          const lid = skinPoint(qm, e, d);
          const out = dmath.hypot(lid[0] - e[0], lid[1] - e[1], lid[2] - e[2]);
          // (Skin further off than a lid is the brow, over the eye with air between.)
          if (out < eye.r * 1.8 && out > dmath.hypot(...d) - by + 0.0005) n++;
        }
        return n / (m.positions.length / 3);
      };
      expect({ name, share: Math.round(sunk(0) * 20) }).toEqual({ name, share: 0 });
      // (Rooted 3 mm deeper, as hairs on the head's coarse field were, many of them are gone.)
      expect(sunk(0.003)).toBeGreaterThan(0.1);
    }
  }, 60_000);
});

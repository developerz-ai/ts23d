import { expect, it } from 'bun:test';
import { createRng, dmath, type Vec3 } from '@developerz.ai/ts23d';
import { faceHead } from './head.ts';
import { LEFT, mirrorY } from './landmarks.ts';
import { paintSkin } from './paint.ts';
import { subdivide } from './quad.ts';
import { GOBLIN } from './races.ts';
import type { SkinTone } from './spec.ts';

/** One flat colour but for the crevices the lashes are mixed from: only they can be dark. */
const flat: Vec3 = [0.4, 0.45, 0.2];
const tone: SkinTone = { base: flat, flush: flat, lips: flat, cool: flat, cavity: flat };

it('fails on eyes outlined with a pen: the lashes lie on the lid’s margin, round the ball', () => {
  const head = faceHead(
    { race: GOBLIN, age: 0, weight: 0, asym: 0, tone, eyes: { iris: [0.6, 0.5, 0.1] } },
    createRng(1),
  );
  const m = subdivide(head.mesh);
  const paint = paintSkin(m, head, { tone, brows: flat, rng: createRng(3) });
  const lum = (c: Vec3): number => c[0] + c[1] + c[2];
  for (const at of [LEFT.eye, mirrorY(LEFT.eye)]) {
    const eye = head.map(at);
    const size = head.sizeAt(at);
    const off: number[] = [];
    for (let v = 0; v < m.p.length / 3; v++) {
      const p: Vec3 = [m.p[v * 3] ?? 0, m.p[v * 3 + 1] ?? 0, m.p[v * 3 + 2] ?? 0];
      const d = dmath.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]);
      if (d > 0.03 * size || p[0] < eye[0] || lum(paint(v)) > lum(flat) * 0.7) continue;
      off.push((d / size - 0.0128) * 1000);
    }
    expect(off.length).toBeGreaterThan(8);
    // Millimetres off the ball. (Drawn between the lid's landmarks it ran 6 mm up a big eye's lid
    // as a `^`, and crossed the ball's middle at the corners.)
    expect(Math.max(...off)).toBeLessThan(4.2);
  }
});

import { expect, it } from 'bun:test';
import { createRng, type Mesh, simplify, triangleCount, type Vec3 } from '@developerz.ai/ts23d';
import { faceFirst } from './far-face.ts';
import { faceHead } from './head.ts';
import { MIDLINE } from './landmarks.ts';
import { quadToMesh, stripUv } from './quad.ts';
import { HUMAN } from './spec.ts';

const GREY: Vec3 = [0.6, 0.45, 0.36];
const head = faceHead(
  {
    race: HUMAN,
    age: 0,
    weight: 0,
    asym: 0,
    tone: { base: GREY, flush: GREY, lips: GREY, cool: GREY, cavity: GREY },
    eyes: { iris: [0.3, 0.4, 0.5] },
  },
  createRng(1),
);
const whole = quadToMesh(head.mesh, () => GREY, stripUv('plain'));

/** The front-most x of a mesh on the line through (·, y, z). */
function front(m: Mesh, y: number, z: number): number {
  const [P, T] = [m.positions, m.indices];
  let best = Number.NEGATIVE_INFINITY;
  for (let t = 0; t < T.length; t += 3) {
    const v = [0, 1, 2].map((k) => {
      const i = (T[t + k] ?? 0) * 3;
      return [P[i] ?? 0, (P[i + 1] ?? 0) - y, (P[i + 2] ?? 0) - z] as const;
    });
    const [a, b, c] = v;
    if (!a || !b || !c) continue;
    const w = [b[1] * c[2] - b[2] * c[1], c[1] * a[2] - c[2] * a[1], a[1] * b[2] - a[2] * b[1]];
    const [w0 = 0, w1 = 0, w2 = 0] = w;
    const s = w0 + w1 + w2;
    if (s === 0 || !(w.every((x) => x >= 0) || w.every((x) => x <= 0))) continue;
    best = Math.max(best, (w0 * a[0] + w1 * b[0] + w2 * c[0]) / s);
  }
  return best;
}

/** How far the face's relief is off, metres (all but the worst tenth of it, brow to chin). */
function off(m: Mesh): number {
  const all: number[] = [];
  const top = head.map(MIDLINE.glabella)[2];
  const chin = head.map(MIDLINE.pogonion)[2];
  for (let y = -0.036; y <= 0.036; y += 0.004)
    for (let z = chin; z <= top; z += 0.004) {
      const [x, d] = [front(whole, y, z), front(m, y, z)];
      // (Not down the open sockets and the mouth, to the back of the head.)
      if (x > 0.08) all.push(Math.min(0.02, Math.abs(d - x)));
    }
  all.sort((a, b) => a - b);
  return all[Math.floor(all.length * 0.9)] ?? 1;
}

it('fails on a face that caves in at the far LOD: the face keeps the triangles it needs', () => {
  const thin = (m: Mesh): Mesh => simplify(m, { targetTris: 900 }).mesh;
  const plain = thin(whole);
  const kept = faceFirst(whole, 0.03, thin);
  expect(triangleCount(kept)).toBeLessThanOrEqual(900);
  expect(off(kept)).toBeLessThan(off(plain) * 0.85);
  // Set back where it was: nothing is left drawn out.
  const x = (m: Mesh): number => Math.max(...m.positions.filter((_, i) => i % 3 === 0));
  expect(Math.abs(x(kept) - x(whole))).toBeLessThan(0.003);
});

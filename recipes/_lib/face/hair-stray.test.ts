import { expect, it } from 'bun:test';
import { type Mesh, MeshBuilder, type Vec3 } from '@developerz.ai/ts23d';
import { withoutStrays } from './hair-stray.ts';

/** Ribbons of `rows` rows along `line`, two vertices a row, as `hairCards` emits them. */
function ribbons(lines: readonly (readonly Vec3[])[]): Mesh {
  const b = new MeshBuilder();
  lines.forEach((line, c) => {
    const ids = line.map(([x, y, z]) =>
      [-0.001, 0.001].map((w) =>
        b.vertex({ p: [x, y + w, z], n: [1, 0, 0], uv: [c, z], color: [c / 10, 0, 0] }),
      ),
    );
    for (let k = 1; k < ids.length; k++) {
      const [[a = 0, d = 0] = [], [e = 0, f = 0] = []] = [ids[k - 1], ids[k]];
      b.quad(a, d, f, e);
    }
  });
  return b.build();
}
const back: Vec3[] = [
  [0, 0, 1],
  [0, 0, 0.9],
  [0, 0, 0.8],
];
/** Only its middle is out in front. */
const through: Vec3[] = [
  [0, 0.1, 1],
  [0.2, 0.1, 0.9],
  [0, 0.1, 0.8],
];
const front = (p: Vec3): boolean => p[0] > 0.1;

it('takes a stray card out whole and leaves the others as they were', () => {
  const kept = withoutStrays(ribbons([back, through, back]), front);
  const want = ribbons([back, back]);
  expect(kept.positions).toEqual(want.positions);
  expect(kept.indices).toEqual(want.indices);
  // Each card keeps its own colours and UVs (the third card's, not the second's).
  expect(kept.colors[6 * 3]).toBeCloseTo(0.2, 6);
  expect(kept.uvs[6 * 2]).toBe(2);
});

it('is the same mesh when nothing strays, and an empty one when everything does', () => {
  const cards = ribbons([back, back]);
  expect(withoutStrays(cards, front)).toBe(cards);
  expect(withoutStrays(ribbons([through]), front).indices).toHaveLength(0);
});

it('asks with the card’s root, so hair that grows in front may stay there', () => {
  const beard: Vec3[] = [
    [0.15, 0, 1],
    [0.2, 0, 0.9],
  ];
  const cards = ribbons([through, beard]);
  const kept = withoutStrays(cards, (p, root) => front(p) && !front(root));
  expect(kept.positions).toEqual(ribbons([beard]).positions);
});

import { expect, it } from 'bun:test';
import { createRng, dmath, type Mesh, MeshBuilder, type Vec3 } from '@developerz.ai/ts23d';
import { type CardHairStyle, styleCards } from './hair-cards.ts';
import { pointedRoots, raisedRoots, withoutStrays } from './hair-stray.ts';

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

it('leaves a folded card as it is, whatever the number of its rows', () => {
  // Three columns, the middle last in its row, as `hairCards` emits a fold. Four rows are 12
  // vertices: as many as six rows of two.
  const folded = (rows: number): Mesh => {
    const b = new MeshBuilder();
    const ids = Array.from({ length: rows }, (_, k) =>
      [-0.002, 0.002, 0].map((y) =>
        b.vertex({ p: [0, y, 1 - 0.1 * k], n: [1, 0, 0], uv: [0, 0], color: [1, 1, 1] }),
      ),
    );
    for (let k = 1; k < rows; k++) {
      const [[a = 0, d = 0, m = 0] = [], [e = 0, f = 0, o = 0] = []] = [ids[k - 1], ids[k]];
      b.quad(a, m, o, e);
      b.quad(m, d, f, o);
    }
    return b.build();
  };
  for (const rows of [2, 3, 4, 5, 6])
    expect(pointedRoots(folded(rows)).positions).toEqual(folded(rows).positions);
  // Six rows of two are drawn in, at the root and the row after it alone.
  const flat = ribbons([[1, 0.9, 0.8, 0.7, 0.6, 0.5].map((z): Vec3 => [0, 0, z])]);
  const y = [...pointedRoots(flat).positions].filter((_, i) => i % 3 === 1).map(Math.abs);
  expect(y.filter((v) => v < 0.0009)).toHaveLength(4);
});

it('looks at a card again once its root is drawn in: a corner may move onto a bare parting', () => {
  // Flat cards (LOD1's) everywhere but on a parting narrower than one of them.
  const parting = (p: Vec3): boolean => Math.abs(p[1]) < 0.0004;
  const style = {
    field: (p: Vec3) => dmath.hypot(p[0], p[1], p[2]) - 0.03,
    bounds: [
      [-0.036, -0.036, -0.036],
      [0.036, 0.036, 0.036],
    ] as const,
    cell: 0.004,
    comb: (): Vec3 => [0, 0, -1],
    color: [0.3, 0.2, 0.1] as const,
    pointed: true,
    layers: [
      {
        name: 'x',
        kind: 'hair' as const,
        region: (p: Vec3) => 0.02 - p[0],
        density: 2000000,
        length: 0.02,
        width: 0.004,
      },
    ],
  };
  const strays = (m: Mesh | null): number => {
    let n = 0;
    for (let i = 0; m && i < m.positions.length; i += 3)
      if (parting([m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0])) n++;
    return n;
  };
  const grown = (stray?: (p: Vec3) => boolean): Mesh | null =>
    styleCards({ ...style, ...(stray ? { stray } : {}) } as CardHairStyle, 1, createRng(2));
  expect(strays(grown())).toBeGreaterThan(0);
  expect(strays(grown(parting))).toBe(0);
  expect(grown(parting)?.indices.length ?? 0).toBeGreaterThan(0);
});

it('lifts a buried root out of the skin where nothing else covers it, and no other', () => {
  // The skin: x = 0, solid behind it. Two cards that start 6 mm inside it and come out later.
  const buried = (y: number): Vec3[] => [
    [-0.006, y, 1],
    [-0.002, y, 0.98],
    [0.004, y, 0.96],
  ];
  const cards = ribbons([buried(0), buried(0.1)]);
  const raised = raisedRoots(
    cards,
    (p) => p[0],
    (p) => p[1] - 0.05,
  );
  const x = (m: Mesh, card: number): number[] =>
    Array.from({ length: 6 }, (_, i) => m.positions[(card * 6 + i) * 3] ?? 0);
  expect(Math.min(...x(cards, 0))).toBeLessThan(-0.005);
  expect(Math.min(...x(raised, 0))).toBeGreaterThan(0.001);
  expect(Math.max(...x(raised, 0))).toBeCloseTo(0.004, 6);
  expect(x(raised, 1)).toEqual(x(cards, 1));
});

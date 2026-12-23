import { describe, expect, it } from 'bun:test';
import type { CompiledAsset, Mesh, Part, Quat, Vec3 } from '../core/index.ts';
import { dmath, merge, quatRotate } from '../core/index.ts';
import { boxMesh, cylinderMesh } from './fixtures.ts';
import { massProperties } from './mass.ts';

const asset = (mesh: Mesh, extra: Partial<Part> = { density: 1000 }): CompiledAsset => ({
  name: 'probe',
  kind: 'prop',
  lod: 0,
  budget: { triangles: [1e6, 1e6, 1e6] },
  real: null,
  checks: [],
  parts: [{ name: 'p', mesh, at: [0, 0, 0], parent: null, yaw: 0, motion: null, ...extra }],
});
const turned = (m: Mesh, q: Quat): Mesh => {
  const positions = Float32Array.from(m.positions);
  for (let i = 0; i < positions.length; i += 3)
    positions.set(
      quatRotate(q, [positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0]),
      i,
    );
  return { ...m, positions };
};
const about = (axis: Vec3, angle: number): Quat => {
  const s = dmath.sin(angle / 2) / dmath.hypot(...axis);
  return [axis[0] * s, axis[1] * s, axis[2] * s, dmath.cos(angle / 2)];
};
const TURNS: readonly (readonly [string, Quat])[] = [
  ['as built', [0, 0, 0, 1]],
  ['on its side about X', about([1, 0, 0], Math.PI / 2)],
  ['on its side about Y', about([0, 1, 0], Math.PI / 2)],
  ['upside down', about([1, 0, 0], Math.PI)],
  ['oblique', about([1, 2, 3], 1.1)],
  ['oblique the other way', about([-3, 1, 0.5], 2.3)],
];

type Face = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';
/** `boxMesh` writes its faces in this order, two triangles each. */
const FACES: readonly Face[] = ['front', 'back', 'right', 'left', 'top', 'bottom'];
const without = (m: Mesh, ...faces: Face[]): Mesh => ({
  ...m,
  indices: m.indices.filter((_, i) => !faces.includes(FACES[Math.floor(i / 6)] ?? 'front')),
});
const flip = (m: Mesh): Mesh => ({
  ...m,
  indices: m.indices.map((_, i) => m.indices[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1] ?? 0),
});
const leg = (x: number): Mesh => without(boxMesh([0.1, 0.1, 1], [x, 0, 0]), 'top', 'bottom');
/** Ends on the legs' outer corners, so all three weld into one shell. */
const plate = without(boxMesh([1.1, 0.1, 0.02], [0, 0, 0.51]), 'bottom');
const uncapped = (m: Mesh, segments: number): Mesh => ({
  ...m,
  indices: m.indices.filter((_, i) => i % 12 < 6 || i >= segments * 12),
});

/** The walls of `outline` (counter-clockwise), open at both ends. */
const walls = (outline: readonly (readonly [number, number])[], height: number): Mesh => {
  const n = outline.length;
  const count = 2 * n;
  return {
    positions: Float32Array.from(
      [0, height].flatMap((z) => outline.flatMap(([x, y]) => [x, y, z])),
    ),
    normals: new Float32Array(count * 3),
    uvs: new Float32Array(count * 2),
    colors: new Float32Array(count * 3),
    indices: Uint32Array.from(
      outline.flatMap((_, i) => {
        const j = (i + 1) % n;
        return [i, j, j + n, i, j + n, i + n];
      }),
    ),
  };
};
const ANGLE = [
  [0, 0],
  [4, 0],
  [4, 0.1],
  [0.1, 0.1],
  [0.1, 4],
  [0, 4],
] as const;

/** Shapes with the volume they enclose once their openings are closed (m³). */
const SHAPES: readonly (readonly [string, Mesh, number])[] = [
  ['a tube open at both ends', leg(0), 0.01],
  ['a tube open at one end', without(boxMesh([0.1, 0.1, 1]), 'top'), 0.01],
  [
    'a round tube',
    uncapped(cylinderMesh(0.05, 1, 32), 32),
    0.5 * 32 * 0.0025 * dmath.sin(Math.PI / 16),
  ],
  ['a box without two faces that meet', without(boxMesh([1, 0.6, 0.4]), 'bottom', 'back'), 0.24],
  ['a channel without its ends', without(boxMesh([0.1, 0.1, 1]), 'top', 'bottom', 'front'), 0.01],
  // Its walls are as large as its openings: only the room between them tells which side to close.
  [
    'a cube without three faces',
    without(boxMesh([0.5, 0.5, 0.5]), 'top', 'bottom', 'front'),
    0.125,
  ],
  [
    'the same cube inside out',
    flip(without(boxMesh([0.5, 0.5, 0.5]), 'top', 'bottom', 'front')),
    0.125,
  ],
  ['two tubes a metre apart', merge([leg(-0.5), leg(0.5)]), 0.02],
  [
    'two posts open towards each other under a plate',
    merge([
      without(boxMesh([0.1, 0.1, 1], [-0.5, 0, 0]), 'top', 'front'),
      without(boxMesh([0.1, 0.1, 1], [0.5, 0, 0]), 'top', 'back'),
      plate,
    ]),
    0.0222,
  ],
  [
    'a thin slab without its underside and back',
    without(boxMesh([3, 3, 0.01]), 'bottom', 'back'),
    0.09,
  ],
  ['two tubes welded to a plate', merge([leg(-0.5), leg(0.5), plate]), 0.0222],
  ['a box 0.1 mm deep without its lid', without(boxMesh([3, 3, 0.0001]), 'top'), 0.0009],
  // The fans over its rims cover the hollow of the L too: more than ten times the openings.
  ['an L-shaped prism with long thin arms', walls(ANGLE, 0.5), 0.395],
  ['a flat sheet', without(boxMesh([1, 1, 1]), 'front', 'back', 'left', 'right', 'bottom'), 0],
];

describe('open shells', () => {
  for (const [what, mesh, volume] of SHAPES)
    it(`${what} weighs the same however it is turned: filled to its rims`, () => {
      for (const [how, q] of TURNS) {
        const p = massProperties(asset(turned(mesh, q)));
        expect([how, p.openShells > 0]).toEqual([how, true]);
        expect(Math.abs(p.mass - volume * 1000), how).toBeLessThan(0.002 * volume * 1000 + 1e-4);
      }
    });

  it('its centre of mass and principal inertia turn with it', () => {
    const mesh = merge([leg(-0.5), leg(0.5), plate]);
    const still = massProperties(asset(mesh));
    // By hand: 10 + 10 + 2.2 kg, only the plate off the middle.
    expect(still.centerOfMass[2]).toBeCloseTo((2.2 * 0.51) / 22.2, 4);
    for (const [how, q] of TURNS) {
      const p = massProperties(asset(turned(mesh, q)));
      quatRotate(q, still.centerOfMass).forEach((want, k) => {
        expect(Math.abs((p.centerOfMass[k] ?? 0) - want), how).toBeLessThan(1e-3);
      });
      still.inertiaDiagonal.forEach((want, k) => {
        expect(Math.abs((p.inertiaDiagonal[k] ?? 0) - want), how).toBeLessThan(0.005 * want + 1e-3);
      });
    }
  });

  it('two crates that share an edge count both, though one is inside out', () => {
    // One shell, 0.125 + 0.08 m³, of which a signed sum leaves 0.045.
    const crate = (size: number, at: number): Mesh =>
      without(boxMesh([size, size, 0.5], [at, at, 0]), 'top');
    const mesh = merge([crate(0.5, -0.25), flip(crate(0.4, 0.2))]);
    const want = 1000 * (0.125 + 0.08);
    for (const [how, q] of TURNS) {
      const p = massProperties(asset(turned(mesh, q)));
      expect([how, p.openShells]).toEqual([how, 1]);
      expect(Math.abs(p.mass - want), how).toBeLessThan(0.03 * want);
    }
  });

  it('a rim of many points closes like the same rim of few', () => {
    // A channel whose rim runs round three sides, its long edges cut into 100.
    const cut = 100;
    const slices = Array.from({ length: cut }, (_, i) =>
      without(
        boxMesh([0.1, 0.1, 1 / cut], [0, 0, (i + 0.5) / cut - 0.5]),
        'top',
        'bottom',
        'front',
      ),
    );
    for (const [how, q] of TURNS) {
      const p = massProperties(asset(turned(merge(slices), q)));
      expect([how, p.openShells]).toEqual([how, 1]);
      expect(Math.abs(p.mass - 10), how).toBeLessThan(0.02);
    }
  });

  it('far from the origin a thin box keeps its thickness, and a flat sheet gets none', () => {
    const lidless = without(boxMesh([3, 3, 0.001]), 'top');
    const sheet = without(lidless, 'front', 'back', 'left', 'right');
    for (const axis of [0, 1] as const) {
      const weigh = (m: Mesh): number => {
        const positions = m.positions.map((v, i) => (i % 3 === axis ? v + 4096 : v));
        return massProperties(asset({ ...m, positions })).mass;
      };
      expect(Math.abs(weigh(lidless) - 9), `${axis}`).toBeLessThan(0.02);
      // Out there 32 bits hold steps of half a millimetre, which bend a tilted sheet.
      for (const [how, q] of TURNS) expect(weigh(turned(sheet, q)), `${axis} ${how}`).toBe(0);
    }
  });

  it('a hoop is not a disc through the post it is on: a solid keeps its own material', () => {
    const post = boxMesh([0.4, 0.4, 1], [0, 0, 0], 'oak');
    const hoop = without(boxMesh([0.6, 0.6, 0.4], [0, 0, 0.1], 'iron'), 'top', 'bottom');
    const want = 0.16 * 750 + (0.36 - 0.16) * 0.4 * 7850;
    for (const [how, q] of TURNS) {
      const got = massProperties(asset(turned(merge([post, hoop]), q), {})).mass;
      expect(Math.abs(got - want), how).toBeLessThan(0.03 * want);
    }
  });

  it('a band is no disc: a hoop lower than a third of its width encloses nothing, `shell` weighs it', () => {
    const hoop = without(boxMesh([3, 3, 0.05]), 'top', 'bottom');
    for (const [how, q] of TURNS) {
      const p = massProperties(asset(turned(hoop, q)));
      expect([how, p.mass, p.openShells]).toEqual([how, 0, 1]);
      expect(
        massProperties(asset(turned(hoop, q), { density: 1000, shell: 0.002 })).mass,
        how,
      ).toBeCloseTo(12 * 0.05 * 0.002 * 1000, 4);
    }
  });

  it('`shell` makes the same tube a skin: area × wall, however it is turned', () => {
    for (const [how, q] of TURNS)
      expect(
        massProperties(asset(turned(leg(0), q), { density: 1000, shell: 0.002 })).mass,
        how,
      ).toBeCloseTo(0.4 * 0.002 * 1000, 4);
  });
});

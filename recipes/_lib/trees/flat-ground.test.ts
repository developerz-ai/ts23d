// Ground laid on a strip keeps its scale in every face. Failure case first: V folded per vertex, as a
// planar projection does it, gives a face that spans a fold almost no V at all, and the texture is
// drawn out into planks across it.
import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, planar, stripRect } from '@developerz.ai/ts23d';
import { projectStripUV, STRIP_INSET } from '../terrain/strip-inset.ts';
import { flatGround } from './flat-ground.ts';
import { openEdges } from './joint.ts';

const BAND = 2;

/** Smallest and largest metres of ground across Y one whole band covers, over all faces. */
function bandMetres(m: Mesh): [number, number] {
  const r = stripRect('soil');
  const painted = (r.v1 - r.v0) * (1 - 2 * STRIP_INSET);
  let [lo, hi] = [Infinity, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a = 0, b = 0, c = 0] = m.indices.slice(t, t + 3);
    const at = (i: number): [number, number, number] => [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.uvs[i * 2 + 1] ?? 0,
    ];
    const [p, q, s] = [at(a), at(b), at(c)];
    // dV/dY of the face's affine map.
    const det = (q[0] - p[0]) * (s[1] - p[1]) - (s[0] - p[0]) * (q[1] - p[1]);
    const dv = ((q[0] - p[0]) * (s[2] - p[2]) - (s[0] - p[0]) * (q[2] - p[2])) / det;
    const metres = Math.abs(painted / dv);
    [lo, hi] = [Math.min(lo, metres), Math.max(hi, metres)];
  }
  return [lo, hi];
}

const outline = [
  [-7, -4.3],
  [6, -5.1],
  [7.5, 3.9],
  [-6.2, 4.8],
] as const;

describe('flat ground on a strip', () => {
  it('a projected quad fails: some faces stretch a band over three times its height', () => {
    const quad = planar({
      points: outline.map(([x, y]) => [x, y, 0] as const),
      color: [1, 1, 1],
      strip: 'soil',
    });
    expect(bandMetres(projectStripUV(quad, 'soil', BAND))[1]).toBeGreaterThan(3 * BAND);
  });

  it('cut along the folds, every face shows the band at its own height', () => {
    const m = flatGround([outline], {
      z: 0,
      strip: 'soil',
      band: BAND,
      bigger: 1,
      color: [1, 1, 1],
    });
    const [lo, hi] = bandMetres(m);
    expect(lo).toBeCloseTo(BAND, 3);
    expect(hi).toBeCloseTo(BAND, 3);
  });

  /** Metres² of the outline, and of the ground laid for it. */
  const areas = (poly: readonly (readonly [number, number])[], band: number): [number, number] => {
    const m = flatGround([poly], { z: 0, strip: 'soil', band, bigger: 1, color: [1, 1, 1] });
    let laid = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a = 0, b = 0, c = 0] = m.indices.slice(t, t + 3);
      const x = (i: number): number => m.positions[i * 3] ?? 0;
      const y = (i: number): number => m.positions[i * 3 + 1] ?? 0;
      laid += ((x(b) - x(a)) * (y(c) - y(a)) - (x(c) - x(a)) * (y(b) - y(a))) / 2;
    }
    const want = poly.reduce((s, p, i) => {
      const q = poly[(i + 1) % poly.length] ?? p;
      return s + (p[0] * q[1] - q[0] * p[1]) / 2;
    }, 0);
    return [want, laid];
  };

  it('covers the outline exactly', () => {
    const [want, laid] = areas(outline, BAND);
    expect(laid).toBeCloseTo(want, 3);
    // One whose edge is a millimetre from a fold, to the last bit or not, loses none of it.
    for (const [y0, y1] of [
      [-0.001, 0.5],
      [7.999, 9],
      [3.5, 4.001],
      [7.5, 8.001],
    ] as const) {
      const [all, there] = areas(
        [
          [0, y0],
          [10, y0],
          [10, y1],
          [0, y1],
        ],
        4,
      );
      expect(there, `from ${y0} to ${y1}`).toBeCloseTo(all, 3);
    }
  });

  // Decided per polygon, a corner a hair past a fold was cut in one and not in its neighbour, whose shared
  // side then had a corner more: a seam that light can show through, all along a spoke of the palm's sand.
  it('cuts the shared side of two polygons alike, wherever its corners lie by a fold', () => {
    for (const y of [1.9995, 2, 2.0004, 2.3, 3.9993]) {
      const corner = [5, y] as const;
      const two = [
        [[0, 0], [6, 0.5], corner],
        [[0, 0], corner, [1, 6.5]],
      ] as const;
      const m = flatGround(two, { z: 0, strip: 'soil', band: BAND, bigger: 1, color: [1, 1, 1] });
      for (const [a, b] of openEdges(m)) {
        // The middle of an open edge lies on the outline, never on the shared side.
        const at = (c: number): number =>
          ((m.positions[a * 3 + c] ?? 0) + (m.positions[b * 3 + c] ?? 0)) / 2;
        const off = Math.abs(at(0) * y - at(1) * 5) / dmath.hypot(5, y);
        expect(off, `corner at ${y}`).toBeGreaterThan(1e-3);
      }
    }
  });

  // An edge just past a fold was cut off as a sliver, and the slab's side wall stood clear of its top.
  it('reaches an edge a hair past a fold, or a hair before one', () => {
    for (const [y0, y1] of [
      [0, 4.000005],
      [-0.000005, 3.5],
      [0.5, 3.999995],
      // Both edges within a hair of one fold.
      [-0.0004, 0.0004],
      [-0.0005, 0.0005],
      [3.9996, 4.0004],
      // A millimetre, the whole of what counts as on the fold: one place took it for off, the other for on.
      [-0.001, 0.5],
    ] as const) {
      const strip = [
        [0, y0],
        [1, y0],
        [1, y1],
        [0, y1],
      ] as const;
      const m = flatGround([strip], { z: 0, strip: 'soil', band: 4, bigger: 1, color: [1, 1, 1] });
      const ys = m.positions.filter((_, i) => i % 3 === 1);
      expect(Math.max(...ys)).toBeCloseTo(y1, 6);
      expect(Math.min(...ys)).toBeCloseTo(y0, 6);
      expect(m.indices.length / 3).toBe(2);
    }
  });
});

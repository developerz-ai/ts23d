// Ground laid on a strip keeps its scale in every face. Failure case first: V folded per vertex, as a
// planar projection does it, gives a face that spans a fold almost no V at all, and the texture is
// drawn out into planks across it.
import { describe, expect, it } from 'bun:test';
import { type Mesh, planar, stripRect } from '@developerz.ai/ts23d';
import { projectStripUV, STRIP_INSET } from '../terrain/strip-inset.ts';
import { flatGround } from './flat-ground.ts';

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

  it('covers the outline exactly', () => {
    const m = flatGround([outline], {
      z: 0,
      strip: 'soil',
      band: BAND,
      bigger: 1,
      color: [1, 1, 1],
    });
    let area = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a = 0, b = 0, c = 0] = m.indices.slice(t, t + 3);
      const x = (i: number): number => m.positions[i * 3] ?? 0;
      const y = (i: number): number => m.positions[i * 3 + 1] ?? 0;
      area += ((x(b) - x(a)) * (y(c) - y(a)) - (x(c) - x(a)) * (y(b) - y(a))) / 2;
    }
    const want = outline.reduce((s, p, i) => {
      const q = outline[(i + 1) % outline.length] ?? p;
      return s + (p[0] * q[1] - q[0] * p[1]) / 2;
    }, 0);
    expect(area).toBeCloseTo(want, 3);
  });
});

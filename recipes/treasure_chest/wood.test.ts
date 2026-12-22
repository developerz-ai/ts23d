// A plank from numbers the chest itself does not use: stations inside the rim, an inlay nobody cut a
// station for, an opening in one face.

import { describe, expect, it } from 'bun:test';
import { type Mesh, stripRect } from '@developerz.ai/ts23d';
import { REED } from './materials.ts';
import { type Corner, plank, rounded } from './wood.ts';

/** One metre of plank, 100 × 20 mm, along X; the inlays lie in its bottom face. */
const make = (stations: readonly number[], rim: number, inlays?: Corner['inlays']): Mesh =>
  plank({
    section: rounded([0, 0], [0.1, 0.02], 0, inlays ? [{ p: [0, 0], inlays }] : []),
    stations,
    lift: ([y, z], x) => [x, y, z],
    cut: [0, 0],
    rim,
    rows: 0,
    tint: () => [1, 1, 1],
  });

interface Face {
  readonly from: number;
  readonly to: number;
  readonly area: number;
  readonly reed: boolean;
}

/** The triangles of the bottom face: their stretch of X, their area, and whether they show reeding. */
function bottom(m: Mesh): Face[] {
  const row = stripRect(REED.rows[0] ?? 'plain');
  return Array.from({ length: m.indices.length / 3 }, (_, t) => {
    const ids = [...m.indices.subarray(t * 3, t * 3 + 3)];
    const at = (k: number): number[] => ids.map((i) => m.positions[i * 3 + k] ?? 0);
    const [x, y, z] = [at(0), at(1), at(2)];
    const [ax = 0, bx = 0, cx = 0] = x;
    const [ay = 0, by = 0, cy = 0] = y;
    return {
      from: Math.min(...x),
      to: Math.max(...x),
      area: Math.max(...z) > 1e-6 ? 0 : Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2,
      reed: ids.every((i) => {
        const v = m.uvs[i * 2 + 1] ?? 0;
        return v > row.v0 && v < row.v1;
      }),
    };
  }).filter((f) => f.area > 0);
}
const areaOf = (faces: readonly Face[]): number => faces.reduce((s, f) => s + f.area, 0);

describe('plank', () => {
  it('covers its side once when a station falls inside the rim', () => {
    const plain = areaOf(bottom(make([0, 1], 0.01)));
    expect(plain).toBeGreaterThan(0.09);
    expect(areaOf(bottom(make([0, 0.005, 1], 0.01)))).toBeCloseTo(plain, 6);
  });

  it('lays an inlay no station was cut for, from end to end', () => {
    const faces = bottom(make([0, 1], 0, [{ from: 0.2, to: 0.4, skin: { board: REED } }]));
    const reed = faces.filter((f) => f.reed);
    expect(areaOf(faces)).toBeCloseTo(0.1, 6);
    expect(areaOf(reed)).toBeCloseTo(0.02, 6);
    expect(Math.min(...reed.map((f) => f.from))).toBeCloseTo(0.2, 6);
    expect(Math.max(...reed.map((f) => f.to))).toBeCloseTo(0.4, 6);
  });

  it('leaves the face open where the inlay is null, and only there', () => {
    const faces = bottom(make([0, 1], 0, [{ from: 0.2, to: 0.4, skin: null }]));
    expect(areaOf(faces)).toBeCloseTo(0.08, 6);
    expect(faces.filter((f) => f.to > 0.2 + 1e-6 && f.from < 0.4 - 1e-6)).toEqual([]);
  });
});

// Weathered paint is not one flat value, and rain runs down. Failure first: the clean enamel spreads over
// metres of hull without a tone in it, and its bands are mirrored, which would turn every other run
// upside down; on a sloping plate the box projection laid the runs across the slope.

import { describe, expect, it } from 'bun:test';
import {
  box,
  compile,
  DEFAULT_SHEET,
  defineAsset,
  type Mesh,
  merge,
  place,
  type StripId,
  sheetFor,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cornersOf, cross } from './bands.ts';
import { enamelOn, HULL_ENAMEL } from './enamel.ts';
import { HULL_RAINED } from './rained.ts';

const PAINT: Vec3 = [0.3, 0.32, 0.34];

function built(make: () => Mesh): { mesh: Mesh; asset: ReturnType<typeof compile> } {
  const asset = compile(
    defineAsset({
      name: 'plate',
      kind: 'prop',
      budget: { triangles: [9000, 9000, 9000] },
      build: (ctx) => ctx.part('plate', make()),
    }),
    { lod: 0 },
  );
  const mesh = asset.parts[0]?.mesh;
  if (!mesh) throw new Error('nothing built');
  return { mesh, asset };
}

/** Spread (standard deviation over mean) of the painted tone, over blocks a hand wide. */
function toneSpread(strip: StripId): number {
  let rect = { v0: 0, v1: 0 };
  const { asset } = built(() => {
    rect = stripRect(strip);
    return box({ size: [1, 1, 1], color: PAINT, strip });
  });
  const N = 2048;
  const B = 4;
  const sheet = sheetFor([asset], { ...DEFAULT_SHEET, size: N });
  const means: number[] = [];
  // Inside the eighths at the row's edges, which only repeat the outermost texels.
  const pad = (rect.v1 - rect.v0) / 8;
  const [y0, y1] = [Math.ceil((rect.v0 + pad) * N), Math.floor((rect.v1 - pad) * N)];
  for (let y = y0; y + B <= y1; y += B)
    for (let x = 0; x < N; x += B) {
      let sum = 0;
      for (let j = 0; j < B; j++)
        for (let k = 0; k < B; k++) sum += sheet.albedo[((y + j) * N + x + k) * 4 + 1] ?? 0;
      means.push(sum / (B * B));
    }
  const mean = means.reduce((s, v) => s + v, 0) / means.length;
  return Math.sqrt(means.reduce((s, v) => s + (v - mean) * (v - mean), 0) / means.length) / mean;
}

/** Per triangle that faces `side`: does the strip's V climb where the plate climbs? */
function climbs(m: Mesh, facing: (n: Vec3) => boolean): boolean[] {
  const out: boolean[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const q = cornersOf(m, t);
    if (!facing(cross(q[0].p, q[1].p, q[2].p))) continue;
    const [top, low] = [...q]
      .sort((a, b) => b.p[2] - a.p[2])
      .flatMap((c, i) => (i === 1 ? [] : [c]));
    if (top && low) out.push(top.uv[1] > low.uv[1]);
  }
  return out;
}

const wall = (): Mesh => box({ size: [4, 2, 5], color: PAINT });
const side = (n: Vec3): boolean => Math.abs(n[2]) < 1e-9;

describe('weathered hull paint', () => {
  it('sees clean enamel as one flat value', () =>
    expect(toneSpread(HULL_ENAMEL)).toBeLessThan(0.02));
  it('has tone a viewer can see', () => expect(toneSpread(HULL_RAINED)).toBeGreaterThan(0.04));

  it('sees mirrored bands turn rain upside down', () => {
    const { mesh } = built(() => enamelOn(wall(), HULL_ENAMEL, [PAINT]));
    expect(climbs(mesh, side)).toContain(false);
  });
  it('leaves the clean enamel’s sheet row alone where the paint is picked by colour', () => {
    // A tank in a scene with a crystal painted on that row: the scene did not compile.
    const { asset } = built(() => enamelOn(wall(), HULL_RAINED, [PAINT]));
    expect(asset.materials?.map((m) => m.id)).toEqual(['hull_rained']);
  });
  it('runs on from one plate into the next, wherever each of them starts', () => {
    // Two plates in one plane, their feet a quarter of a metre apart, side by side.
    const plates = [0, 1].map((k) =>
      box({ size: [1, 0.1, 0.5], at: [k, 0, k * 0.25], color: PAINT }),
    );
    const onPaint = (m: Mesh): Mesh => enamelOn(m, HULL_RAINED, [PAINT]);
    /** V of each plate's front halfway up the stretch they share, where neither has a corner. */
    const shared = (make: () => Mesh): number[] => {
      const { mesh } = built(make);
      return [0, 1].map((k) => {
        const front: (readonly [number, number])[] = [];
        for (let t = 0; t < mesh.indices.length; t += 3) {
          const tri = cornersOf(mesh, t);
          const middle = (tri[0].p[0] + tri[1].p[0] + tri[2].p[0]) / 3;
          if (middle > 0.5 !== (k === 1)) continue;
          for (const q of tri) if (q.n[1] < -0.9) front.push([q.p[2], q.uv[1]]);
        }
        const [low, high] = [
          front.reduce((a, b) => (b[0] < a[0] ? b : a)),
          front.reduce((a, b) => (b[0] > a[0] ? b : a)),
        ];
        expect(high[0] - low[0]).toBeCloseTo(0.5, 5);
        return low[1] + ((high[1] - low[1]) * (0.375 - low[0])) / (high[0] - low[0]);
      });
    };
    // Painted one by one, each counts from its own foot: the runs would jump at the seam.
    const [a = 0, b = 0] = shared(() => merge(plates.map(onPaint)));
    expect(Math.abs(a - b)).toBeGreaterThan(1e-3);
    const [c = 0, d = 1] = shared(() => onPaint(merge(plates)));
    expect(d).toBeCloseTo(c, 5);
  });
  it('runs down in every band', () => {
    const { mesh } = built(() => enamelOn(wall(), HULL_RAINED, [PAINT]));
    const up = climbs(mesh, side);
    expect(up.length).toBeGreaterThan(8 * 3);
    expect(up).not.toContain(false);
  });
  it('runs down a sloping plate, whichever way it slopes, on top of it and under it', () => {
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const { mesh } = built(() =>
        enamelOn(
          place(box({ size: [1.4, 1.4, 0.05], color: PAINT }), { pitch: 0.5, yaw }),
          HULL_RAINED,
          [PAINT],
        ),
      );
      for (const face of [1, -1]) {
        const lies = (n: Vec3): boolean =>
          face * n[2] > 0.5 * (Math.abs(n[0]) + Math.abs(n[1])) && face * n[2] > 0.1;
        const up = climbs(mesh, lies);
        expect(up.length).toBeGreaterThan(0);
        expect([yaw, face, up.includes(false)]).toEqual([yaw, face, false]);
      }
    }
  });
});

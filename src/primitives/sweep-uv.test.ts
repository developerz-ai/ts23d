import { describe, expect, it } from 'bun:test';
import type { Mesh, Vec2, Vec3 } from '../core/index.ts';
import { stripRect } from '../material/index.ts';
import { stripVMetres } from './strip-uv.ts';
import { sweep } from './sweep.ts';

const C: Vec3 = [0.5, 0.4, 0.3];

describe("sweep uv: 'row'", () => {
  const S = 8;
  const path: Vec3[] = [0, 0.4, 1.1, 2, 4.5].map((z) => [0.02 * z, 0, z]);
  const tube = (r: number, uv?: 'row'): Mesh =>
    sweep({
      section: { radius: 1, segments: S },
      path,
      scale: path.map((_, i) => r * (1 - 0.1 * i)),
      color: C,
      strip: 'bark_oak',
      ...(uv ? { uv } : {}),
    });
  const uv = (m: Mesh, i: number, j: number): [number, number] => {
    const v = i * (S + 1) + j;
    return [m.uvs[v * 2] ?? 0, m.uvs[v * 2 + 1] ?? 0];
  };

  it('runs U round the section and V along the path: the default runs the other way', () => {
    for (const r of [0.05, 0.65]) {
      const [along, round] = [tube(r), tube(r, 'row')];
      for (let i = 0; i + 1 < path.length; i++)
        for (let j = 0; j < S; j++) {
          expect(uv(along, i, j)[0]).toBe(uv(along, i, j + 1)[0]);
          expect(uv(along, i, j)[1]).toBe(uv(along, i + 1, j)[1]);
          expect(uv(round, i, j)[1]).toBe(uv(round, i, j + 1)[1]);
          expect(uv(round, i, j)[0]).toBe(uv(round, i + 1, j)[0]);
          expect(uv(round, i, j)[0]).not.toBe(uv(round, i, j + 1)[0]);
        }
    }
  });

  it('keeps V on the strip, no face over a fold, and meets itself where the section closes', () => {
    const rect = stripRect('bark_oak');
    for (const r of [0.05, 0.3, 0.65, 1.4]) {
      const m = tube(r, 'row');
      const whole = rect.u1 - rect.u0;
      for (let i = 0; i < path.length; i++) {
        const [u0, v] = uv(m, i, 0);
        const turns = (uv(m, i, S)[0] - u0) / whole;
        expect(turns).toBeCloseTo(Math.round(turns), 6);
        expect(v).toBeGreaterThan(rect.v0);
        expect(v).toBeLessThan(rect.v1);
        // Every ring steps on along the bark: no face shows one line of it all the way.
        if (i > 0)
          expect(Math.abs(v - uv(m, i - 1, 0)[1])).toBeGreaterThan(0.2 * (rect.v1 - rect.v0));
      }
    }
  });

  it('shows most of the strip on a face longer than it, wherever the one before it ended', () => {
    const rect = stripRect('bark_oak');
    const band = stripVMetres('bark_oak');
    const span = (steps: readonly number[]): number[] => {
      const at = [0, ...steps].map(
        (_, i): Vec3 => [0, 0, steps.slice(0, i).reduce((z, s) => z + s * band, 0)],
      );
      const m = sweep({
        section: { radius: 0.2, segments: S },
        path: at,
        color: C,
        strip: 'bark_oak',
        uv: 'row',
      });
      return steps.map(
        (_, i) => Math.abs(uv(m, i + 1, 0)[1] - uv(m, i, 0)[1]) / (rect.v1 - rect.v0),
      );
    };
    expect(span([0.8, 2])[1]).toBeGreaterThan(0.75);
    for (const first of [0.2, 0.45, 0.5, 0.7, 0.9])
      for (const long of [1, 1.5, 4]) expect(span([first, long])[1]).toBeGreaterThan(0.49);
  });

  it('wraps the strip by the size of the section, not by how far it lies from the path', () => {
    const square = (x: number): Vec2[] => [
      [x, 0],
      [x + 0.5, 0],
      [x + 0.5, 0.5],
      [x, 0.5],
    ];
    const turns = (x: number): number => {
      const m = sweep({ section: square(x), path, color: C, strip: 'bark_oak', uv: 'row' });
      return (m.uvs[4 * 2] ?? 0) - (m.uvs[0] ?? 0);
    };
    expect(turns(10)).toBe(turns(0));
  });

  it('moves no vertex and no triangle', () => {
    const [a, b] = [tube(0.3), tube(0.3, 'row')];
    expect(b.positions).toEqual(a.positions);
    expect(b.normals).toEqual(a.normals);
    expect(b.indices).toEqual(a.indices);
  });
});

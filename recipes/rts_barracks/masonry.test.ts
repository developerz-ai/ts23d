// The stones of the hall from the middle distance and from afar. Failure first (D1424): only LOD0 laid
// blocks. LOD1 had courses in two shades, LOD2 bands 1 m tall and bare drums, the front corners turned into
// two piers, and the soot inside a burnt hall was gone, for a wall of one box has corners at its ends only.
import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, type StripId, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { LAID_DRUM, LAID_STONE } from './masonry.ts';
import { COURSE, HALF_X, HALF_Y, PLINTH, TOWER, WALL_T } from './plan.ts';
import * as barracks from './rts_barracks.ts';

const { rts_barracks } = barracks;
const STATES = Object.values(barracks).flatMap((a) =>
  typeof a === 'object' && 'build' in a ? [[a.name, a] as const] : [],
);

interface Corner {
  readonly p: Vec3;
  /** Metres along the row, and fraction of its painted part. */
  readonly u: number;
  readonly f: number;
}

const part = (lod: 1 | 2, name: string): Mesh => {
  const m = compiled(rts_barracks, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no ${name} at LOD${lod}`);
  return m;
};

/** The upright faces of `m` that `on` picks by their middle and normal: their corners on `strip`. */
function faces(m: Mesh, strip: StripId, on: (mid: Vec3, n: Vec3) => boolean): Corner[][] {
  const r = stripRect(strip);
  const out: Corner[][] = [];
  const at = (a: Float32Array, v: number): Vec3 => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const ps = ids.map((v) => at(m.positions, v));
    const n = at(m.normals, ids[0] ?? 0);
    const mid = [0, 1, 2].map((k) => ps.reduce((s, p) => s + (p[k] ?? 0) / 3, 0));
    if (Math.abs(n[2]) > 0.3 || !on([mid[0] ?? 0, mid[1] ?? 0, mid[2] ?? 0], n)) continue;
    out.push(
      ids.map((v, k) => ({
        p: ps[k] ?? [0, 0, 0],
        u: ((m.uvs[v * 2] ?? 0) - r.u0) * r.metres,
        f: (((m.uvs[v * 2 + 1] ?? 0) - r.v0) / (r.v1 - r.v0) - 1 / 8) / (3 / 4),
      })),
    );
  }
  return out;
}

const whole = (x: number): number => Math.abs(x - Math.round(x));
const outside = (p: Vec3, n: Vec3): boolean =>
  (Math.abs(p[0]) > HALF_X + WALL_T / 2 - 0.01 && p[0] * n[0] > 0) ||
  (Math.abs(p[1]) > HALF_Y + WALL_T / 2 - 0.01 && p[1] * n[1] > 0);

describe.each([1, 2] as const)('the hall’s masonry at LOD%d', (lod) => {
  it('lays its walls in the blocks of LOD0: 1 m long, 0.5 m high, joint on joint', () => {
    const walls = faces(part(lod, 'walls'), LAID_STONE, outside);
    expect(walls.length).toBeGreaterThan(30);
    for (const face of walls)
      for (const c of face) {
        // Two courses to the row, the first on the plinth.
        const course = (c.p[2] - PLINTH) / COURSE;
        expect(c.f).toBeWithin(-1e-3, 1 + 1e-3);
        expect(whole(c.f * 2 - course)).toBeLessThan(1e-3);
        // Every bay starts on a joint. (The front walls run on to the corner, a quarter of a metre.)
        const [x, y] = [Math.abs(c.p[0]), Math.abs(c.p[1])];
        if (x < HALF_X + 0.3 && y > HALF_Y + WALL_T / 2 - 0.01 && whole(c.p[0] - HALF_X) < 1e-3)
          expect(whole(c.u)).toBeLessThan(1e-3);
      }
  });

  it.each([
    ['tower_l', 1],
    ['tower_r', -1],
  ] as const)('lays %s in courses, right round', (name, s) => {
    const [cx, cy] = [TOWER.x, s * TOWER.y];
    const strip = lod === 1 ? LAID_STONE : LAID_DRUM;
    const drum = faces(part(lod, name), strip, (p, n) => {
      const out = dmath.hypot(p[0] - cx, p[1] - cy);
      const looks = (p[0] - cx) * n[0] + (p[1] - cy) * n[1] > 0.8 * out;
      return looks && out < TOWER.r + 0.01 && out > TOWER.r * 0.9 && p[2] > 1.05 && p[2] < 6.4;
    });
    expect(drum.length).toBeGreaterThan(10);
    for (const face of drum)
      for (const c of face) {
        const course = (c.p[2] - 1) / COURSE;
        expect(c.f).toBeWithin(-1e-3, 1 + 1e-3);
        expect(whole(lod === 1 ? c.f * 2 - course : c.u / COURSE - course)).toBeLessThan(1e-3);
      }
  });
});

describe('the hall at LOD1', () => {
  it('has dressed stones on its front corners', () => {
    const m = part(1, 'pilasters');
    const beds = new Set<number>();
    for (let v = 0; v < m.positions.length; v += 3) {
      const [x, y, z] = [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
      if (x > HALF_X && y > HALF_Y) beds.add(Math.round((z - PLINTH) / COURSE));
    }
    expect(beds.size).toBeGreaterThan(8);
  });
});

describe.each(STATES)('%s from the middle distance', (_, asset) => {
  it('keeps the colour of its walls, soot and all', () => {
    const alone = ([0, 1, 2] as const).map((l) => {
      const a = compiled(asset, l);
      return { ...a, parts: a.parts.filter((p) => p.name === 'walls') };
    });
    for (const { lod, apart } of lodColour(alone))
      expect({ lod, near: apart < (lod === 1 ? 1.5 : 3) }).toEqual({ lod, near: true });
  });
});

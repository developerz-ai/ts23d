// What a street set must hold beyond the gates: turned iron faces outward, lettering lies on its
// drum, the basket's rows of holes close round the drum without a cut hole, every socket sits where
// an engine will use it, and the far LODs keep the outline.

import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  compile,
  dmath,
  type Mesh,
  massProperties,
  sheetFor,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { paintedRegions } from '@developerz.ai/ts23d/material';
import { assertDeterministic, assertLodSilhouette } from '@developerz.ai/ts23d/testing';
import { BAND_R, BIN, SKIN, skin, strap } from './bin-parts.ts';
import { rows } from './inches.ts';
import { LAMP } from './lamp.ts';
import { BLACK, ENAMEL, HOLE, PERF_BAND, PERFORATED } from './materials.ts';
import { wrapOnto } from './plate.ts';
import * as street from './street_furniture.ts';
import { turned } from './turned.ts';

const all = Object.values(street);
const at = (a: Float32Array, i: number): Vec3 => [
  a[i * 3] ?? 0,
  a[i * 3 + 1] ?? 0,
  a[i * 3 + 2] ?? 0,
];
/** Smallest outward (radial) component of a mesh's face normals, times area. */
function worstOutward(m: Mesh): number {
  let worst = Infinity;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [p, q, r] = [0, 1, 2].map((k) => at(m.positions, m.indices[t + k] ?? 0));
    if (!p || !q || !r) continue;
    const [ux, uy, uz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const [vx, vy, vz] = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n: Vec2 = [uy * vz - uz * vy, uz * vx - ux * vz];
    worst = Math.min(worst, n[0] * (p[0] + q[0] + r[0]) + n[1] * (p[1] + q[1] + r[1]));
  }
  return worst;
}

describe('turned', () => {
  const tube = (relief?: (a: number) => number): Mesh =>
    turned({
      profile: [
        [0.1, 0],
        [0.1, 0.4],
        [0.06, 0.6],
      ],
      segments: 24,
      color: BLACK,
      strip: ENAMEL,
      ...(relief ? { relief } : {}),
    });

  it('faces out all the way round, plain or fluted', () => {
    expect(worstOutward(tube())).toBeGreaterThan(0);
    expect(worstOutward(tube((a) => -0.004 * (1 - dmath.cos(a * 8))))).toBeGreaterThan(0);
  });

  it('cuts flutes into the stock, never out of it', () => {
    const b = boundsOf(tube((a) => -0.004 * (1 - dmath.cos(a * 8))));
    expect(b.max[0]).toBeLessThanOrEqual(0.1 + 1e-6);
  });
});

describe('profiles', () => {
  it('keeps for a far LOD only the rings marked for it, in metres', () => {
    const r = rows(
      [
        [10, 0, 2],
        [11, 1, 0],
        [10, 2, 1],
      ],
      1,
    );
    expect(r).toEqual([
      [0.254, 0],
      [0.254, 2 * 0.0254],
    ]);
  });
});

describe('wrapOnto', () => {
  it('lays flat lettering on the drum: every vertex at the radius, its line length kept', () => {
    const flat = turned({
      profile: [
        [0.02, 0],
        [0.02, 0.05],
      ],
      segments: 12,
      color: BLACK,
      strip: ENAMEL,
    });
    // Squash it onto x = 0: only its spread along Y is left to wrap.
    const line = { ...flat, positions: flat.positions.map((v, i) => (i % 3 === 0 ? 0 : v)) };
    const m = wrapOnto(line, 0.25, 0);
    for (let i = 0; i < m.positions.length / 3; i++) {
      const [x, y] = at(m.positions, i);
      expect(dmath.hypot(x, y)).toBeCloseTo(0.25, 5);
    }
    const b = boundsOf(m);
    expect(b.max[1]).toBeCloseTo(0.25 * dmath.sin(0.02 / 0.25), 4);
  });
});

describe('litter bin drum', () => {
  it('closes on a whole number of holes at close to their real spacing', () => {
    const mean = (SKIN[0][0] + SKIN[1][0]) / 2;
    const holes = Math.round((2 * Math.PI * mean) / HOLE.pitch);
    expect((2 * Math.PI * mean) / holes / HOLE.pitch).toBeWithin(0.99, 1.01);
    const m = skin(24, 1);
    const rowsUp = m.positions.length / 3 / 25 / 2;
    // Whole bands of the strip: the rows of holes stretch by less than one row in ten.
    expect((SKIN[1][1] - SKIN[0][1]) / rowsUp / PERF_BAND).toBeWithin(0.9, 1.1);
  });

  it('meets itself at the seam in step: both sides of it carry the same part of a hole', () => {
    const { u0, u1, metres } = stripRect(PERFORATED);
    for (const [segments, stack] of [
      [36, 1],
      [18, 2],
    ] as const) {
      const m = skin(segments, stack);
      for (let row = 0; row < m.uvs.length / 2; row += segments + 1) {
        const [first, last] = [m.uvs[row * 2] ?? 0, m.uvs[(row + segments) * 2] ?? 0];
        const holes = (((last - first) / (u1 - u0)) * metres) / HOLE.pitch;
        expect(holes).toBeGreaterThan(100);
        expect(Math.abs(holes - Math.round(holes))).toBeLessThan(0.02);
      }
    }
  });

  it('is painted open at a hole and solid between two', () => {
    // The bin's own strips as its GLB ships them; the built-in ones stay unpainted.
    const sheet = sheetFor([compile(street.litter_bin, { lod: 0 })]);
    const { albedo } = paintedRegions(sheet, []);
    const r = stripRect(PERFORATED);
    const alpha = (along: number, row: number): number => {
      // Eight rows of holes fill the strip's inner three quarters.
      const v = 1 / 8 + ((row + 0.5) / 8) * (6 / 8);
      const x = Math.floor((r.u0 + ((along * HOLE.pitch) / r.metres) * (r.u1 - r.u0)) * sheet.size);
      const y = Math.floor((r.v0 + v * (r.v1 - r.v0)) * sheet.size);
      return albedo[(y * sheet.size + x) * 4 + 3] ?? -1;
    };
    // Holes sit at half pitches in even rows and at whole ones in odd rows.
    for (const row of [0, 1, 4, 7])
      for (const hole of [3, 40, 311]) {
        const centre = hole + (row % 2 === 0 ? 0.5 : 0);
        expect(alpha(centre, row)).toBeLessThan(10);
        expect(alpha(centre + 0.5, row)).toBeGreaterThan(245);
      }
  });

  it('weighs what one person can lift and empty, at every LOD: a drum of sheet, not a steel bar', () => {
    for (const lod of [0, 1, 2] as const)
      expect(massProperties(compile(street.litter_bin, { lod })).mass).toBeWithin(10, 20);
  });

  it('lets daylight through close up and never outgrows its rim', () => {
    const near = compile(street.litter_bin, { lod: 0 });
    const drum = near.parts.find((p) => p.name === 'drum');
    expect(drum?.surface).toBe('cutout');
    const b = drum?.mesh ? boundsOf(drum.mesh) : undefined;
    expect(b?.max[0]).toBeLessThan(BIN.top);
  });
});

describe('litter bin lettering', () => {
  it('stands proud of the band all over, corners and flats alike', () => {
    for (const [lod, sides] of [
      [0, 36],
      [1, 18],
    ] as const) {
      const m = compile(street.litter_bin, { lod }).parts.find((p) => p.name === 'lettering')?.mesh;
      if (!m) throw new Error('no lettering');
      const half = Math.PI / sides;
      let [low, high] = [Infinity, -Infinity];
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => at(m.positions, m.indices[t + k] ?? 0));
        if (!a || !b || !c) continue;
        for (let i = 0; i <= 4; i++)
          for (let j = 0; i + j <= 4; j++) {
            const mix = (k: 0 | 1): number => (a[k] * i + b[k] * j + c[k] * (4 - i - j)) / 4;
            const bearing = dmath.atan2(mix(1), mix(0));
            const off = bearing - (2 * Math.floor(bearing / (2 * half)) + 1) * half;
            const proud = dmath.hypot(mix(0), mix(1)) - (BAND_R * dmath.cos(half)) / dmath.cos(off);
            [low, high] = [Math.min(low, proud), Math.max(high, proud)];
          }
      }
      expect(low).toBeGreaterThan(0);
      expect(high).toBeLessThan(0.0025);
    }
  });
});

describe('litter bin straps', () => {
  it('turn their bends in one piece: the only open end is the foot, on the ground', () => {
    for (const lod of [0, 1]) {
      const m = strap(lod);
      const key = (i: number): string =>
        at(m.positions, i)
          .map((v) => Math.round(v * 1e5))
          .join();
      const uses = new Map<string, { n: number; top: number }>();
      for (let t = 0; t < m.indices.length; t += 3)
        for (let k = 0; k < 3; k++) {
          const [a, b] = [m.indices[t + k] ?? 0, m.indices[t + ((k + 1) % 3)] ?? 0];
          const edge = [key(a), key(b)].sort().join('|');
          const top = Math.max(at(m.positions, a)[2], at(m.positions, b)[2]);
          uses.set(edge, { n: (uses.get(edge)?.n ?? 0) + 1, top });
        }
      const open = [...uses.values()].filter((e) => e.n % 2 === 1);
      expect(open.length).toBe(4);
      expect(Math.max(...open.map((e) => e.top))).toBeLessThan(0.001);
    }
  });

  it('lie flat on the far drum from foot to band, a side of it to each', () => {
    const drum = compile(street.litter_bin, { lod: 2 }).parts.find((p) => p.name === 'drum')?.mesh;
    if (!drum) throw new Error('no drum at LOD2');
    /** How far a straight wall stands out along a bearing, by height. */
    const wall = (m: Mesh, bearing: number): ((z: number) => number) => {
      const pts = Array.from({ length: m.positions.length / 3 }, (_, i) => at(m.positions, i));
      const [low, high] = [Math.min(...pts.map((p) => p[2])), Math.max(...pts.map((p) => p[2]))];
      const [a = 0, b = 0] = [low, high].map((z) =>
        Math.max(
          ...pts
            .filter((p) => Math.abs(p[2] - z) < 1e-4)
            .map((p) => p[0] * dmath.cos(bearing) + p[1] * dmath.sin(bearing)),
        ),
      );
      return (z) => a + ((b - a) * (z - low)) / (high - low);
    };
    // The first strap lies on the drum's first side, whose middle is at 15°.
    const [stripe, side] = [wall(strap(2), 0), wall(drum, Math.PI / 12)];
    for (const z of [0.03, 0.15, 0.3, 0.45, 0.63]) expect(stripe(z) - side(z)).toBeWithin(0, 0.001);
  });
});

describe('sockets', () => {
  it('puts the lamp light inside the globe and the hydrant couplings on the cap nuts', () => {
    const lamp = compile(street.street_lamp, { lod: 0 });
    const globe = lamp.parts.find((p) => p.name === 'globe')?.mesh;
    const light = lamp.parts.find((p) => p.name === 'lamp_light');
    const b = globe ? boundsOf(globe) : undefined;
    expect(light?.socket?.kind).toBe('light');
    expect(light?.at[2]).toBeCloseTo(LAMP.lightZ, 5);
    expect(LAMP.lightZ).toBeWithin(b?.min[2] ?? Infinity, b?.max[2] ?? -Infinity);
    const hydrant = compile(street.fire_hydrant, { lod: 0 });
    const caps = hydrant.parts.find((p) => p.name === 'caps')?.mesh;
    if (!caps) throw new Error('no caps');
    const tips = Array.from({ length: caps.positions.length / 3 }, (_, i) => at(caps.positions, i));
    for (const [name, dir] of [
      ['outlet_steamer', [1, 0, 0]],
      ['outlet_hose', [0, -1, 0]],
    ] as const) {
      const socket = hydrant.parts.find((p) => p.name === name);
      expect(socket?.socket?.dir).toEqual([...dir]);
      // The end face of that outlet's nut: the furthest the caps reach along the socket's way.
      const reach = (p: Vec3): number => p[0] * dir[0] + p[1] * dir[1];
      const far = Math.max(...tips.map(reach));
      const nut = tips.filter((p) => reach(p) > far - 1e-4);
      for (const k of [0, 1, 2] as const) {
        const [lo, hi] = [Math.min(...nut.map((p) => p[k])), Math.max(...nut.map((p) => p[k]))];
        expect(socket?.at[k] ?? Infinity).toBeWithin(lo - 1e-4, hi + 1e-4);
      }
    }
  });
});

describe('far LODs', () => {
  const part = (a: (typeof all)[number], name: string) => {
    const m = compile(a, { lod: 2 }).parts.find((p) => p.name === name)?.mesh;
    if (!m) throw new Error(`${a.name} has no '${name}' at LOD2`);
    return boundsOf(m);
  };

  it('keeps the white main size on the hydrant: a block of colour that must not pop', () => {
    const b = part(street.fire_hydrant, 'main_size');
    expect(b.max[2] - b.min[2]).toBeGreaterThan(0.1);
  });

  it('says which strip each part is painted from, so no other recipe on that row can claim it', () => {
    for (const lod of [0, 1, 2] as const)
      for (const p of compile(street.fire_hydrant, { lod }).parts)
        if (p.mesh)
          expect({ part: p.name, on: p.mesh.mapped?.length ?? 0 }).not.toMatchObject({ on: 0 });
  });
});

describe('the set', () => {
  it('keeps every outline far off', () => {
    for (const a of all) assertLodSilhouette(a, 0.8);
  });

  it('builds the same bytes twice', () => {
    assertDeterministic(street.fire_hydrant);
  });
});

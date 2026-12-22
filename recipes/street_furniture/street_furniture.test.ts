// What a street set must hold beyond the gates: turned iron faces outward, lettering lies on its
// drum, the basket's rows of holes close round the drum without a cut hole, every socket sits where
// an engine will use it, and the far LODs keep the outline.

import { describe, expect, it } from 'bun:test';
import { boundsOf, compile, dmath, type Mesh, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { assertDeterministic, assertLodSilhouette } from '@developerz.ai/ts23d/testing';
import { BIN, SKIN, skin } from './bin-parts.ts';
import { HYDRANT } from './hydrant.ts';
import { rows } from './inches.ts';
import { LAMP } from './lamp.ts';
import { CAP, CUP, DOME, FINIAL } from './lamp-profiles.ts';
import { BLACK, ENAMEL, HOLE, PERF_BAND } from './materials.ts';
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

  it('lets daylight through close up and never outgrows its rim', () => {
    const near = compile(street.litter_bin, { lod: 0 });
    const drum = near.parts.find((p) => p.name === 'drum');
    expect(drum?.surface).toBe('cutout');
    const b = drum?.mesh ? boundsOf(drum.mesh) : undefined;
    expect(b?.max[0]).toBeLessThan(BIN.top);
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
    const c = caps ? boundsOf(caps) : undefined;
    expect(c?.max[0]).toBeCloseTo(HYDRANT.steamer, 3);
    expect(c?.min[1]).toBeCloseTo(-HYDRANT.hose, 3);
  });
});

describe('far LODs', () => {
  const part = (a: (typeof all)[number], name: string) => {
    const m = compile(a, { lod: 2 }).parts.find((p) => p.name === name)?.mesh;
    if (!m) throw new Error(`${a.name} has no '${name}' at LOD2`);
    return boundsOf(m);
  };

  it('stands the lantern on its post: no daylight between cup and capital', () => {
    const cup = (rows(CUP, 2)[0]?.[1] ?? Infinity) + CAP * 0.0254;
    expect(part(street.street_lamp, 'post').max[2]).toBeGreaterThanOrEqual(cup - 1e-6);
  });

  it('seats the finial in the dome at every LOD', () => {
    for (const lod of [0, 1, 2]) {
      const crown = rows(DOME, lod).at(-1)?.[1] ?? 0;
      expect(rows(FINIAL, lod)[0]?.[1] ?? Infinity).toBeLessThan(crown);
    }
  });

  it('keeps the white main size on the hydrant: a block of colour that must not pop', () => {
    const b = part(street.fire_hydrant, 'main_size');
    expect(b.max[2] - b.min[2]).toBeGreaterThan(0.1);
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

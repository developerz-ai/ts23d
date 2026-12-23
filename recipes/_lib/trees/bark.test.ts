// Bark grain runs along the limb. Failure case first: the library's `sweep`, right for planks, lays the
// bark strips a quarter turn round, which drew their fissures as rings about every trunk.
import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, spanOf, stripRect, sweep, type Vec3 } from '@developerz.ai/ts23d';
import { DEFAULT_SHEET, paintedRegions, regionAt, sheetFor } from '@developerz.ai/ts23d/material';
import { STRIP_INSET } from '../terrain/strip-inset.ts';
import { type BarkTube, barkTube, farBark } from './bark.ts';
import { drawnOut, grainShare } from './grain.ts';
import { openJoint, overLedge } from './joint.ts';

const UP: Vec3 = [0, 0, 1];
const path: readonly Vec3[] = [0, 0.4, 1.1, 2, 3.2, 4].map((z) => [0.02 * z, 0, z]);
const radii = [0.65, 0.6, 0.55, 0.52, 0.45, 0.4];
const tube = (o: Partial<BarkTube> = {}): Mesh =>
  barkTube({ path, radii, sides: 12, strip: 'bark_oak', color: () => [1, 1, 1], ...o });

describe('bark grain on a vertical trunk', () => {
  it('a plain sweep fails: its fissures run round the trunk', () => {
    const rings = sweep({
      section: { radius: 1, segments: 12 },
      path,
      scale: radii,
      color: [1, 1, 1],
      strip: 'bark_oak',
    });
    expect(grainShare(rings, 'bark_oak', UP)).toBeLessThan(0.05);
  });

  it('one line of the strip drawn out over the whole trunk fails, though its grain runs up it', () => {
    const m = tube();
    const middle = (stripRect('bark_oak').v0 + stripRect('bark_oak').v1) / 2;
    const uvs = m.uvs.map((v, i) => (i % 2 === 1 ? middle : v));
    expect(grainShare({ ...m, uvs }, 'bark_oak', UP)).toBe(0);
  });

  it('a trunk on one texel of the strip is drawn out, though no face shows any length of bark', () => {
    // Failure first: no metres of limb over no rows of bark passed for bark at its scale.
    const m = tube();
    const { u0, v0, v1 } = stripRect('bark_oak');
    expect(drawnOut(m, 'bark_oak', 2)).toBeLessThan(0.1);
    const uvs = m.uvs.map((_, i) => (i % 2 === 1 ? (v0 + v1) / 2 : u0 + 0.1));
    expect(drawnOut({ ...m, uvs }, 'bark_oak', 2)).toBe(1);
  });

  it('a band drawn out over four metres fails too', () => {
    const post = tube({
      path: [
        [0, 0, 0],
        [0, 0, 4],
      ],
      radii: [0.5, 0.5],
    });
    expect(grainShare(post, 'bark_oak', UP)).toBe(0);
  });

  for (const strip of ['bark_oak', 'bark_pine', 'bark_birch'] as const)
    it(`${strip}: runs up it, tapered and leaning`, () => {
      expect(grainShare(tube({ strip }), strip, UP)).toBeGreaterThan(0.98);
    });

  it("u: 'along' turns it round on purpose", () => {
    expect(grainShare(tube({ u: 'along' }), 'bark_oak', UP)).toBeLessThan(0.05);
  });
});

describe('two parts of one trunk', () => {
  // The oak and pine, far: roots to 1.2 m, a bole of another slope from there.
  const bent: readonly Vec3[] = [
    [0, 0, 0],
    [0.06, 0, 1.2],
    [0.09, 0, 7.6],
  ];
  const wide = [0.6, 0.5, 0.4];

  it('each on a path of its own fails: light shows between them', () => {
    const [roots, bole] = [
      tube({ path: bent.slice(0, 2), radii: wide.slice(0, 2) }),
      tube({ path: bent.slice(1), radii: wide.slice(1) }),
    ];
    expect(openJoint(roots, bole)).toBeGreaterThan(0.01);
  });

  /** Radius of a trunk one whole turn of the strip goes round. */
  const whole = spanOf('bark_oak') / (2 * Math.PI);
  const cases = [
    ['thick enough for whole turns', wide],
    ['thin: out and back round both parts', [0.3, 0.2, 0.1].map((r) => r * whole)],
    ['whole turns round the foot alone', [0.8, 0.3, 0.3].map((r) => r * whole)],
  ] as const;
  for (const [name, radii] of cases)
    for (const atScale of [false, true])
      it(`cut from one path they share a ring and its bark, ${name}${atScale ? ', at true scale' : ''}`, () => {
        const part = (span: readonly [number, number]): Mesh =>
          tube({ path: bent, radii, span, atScale });
        const [roots, bole] = [part([0, 1]), part([1, 2])];
        expect(openJoint(roots, bole)).toBe(0);
        // The bark runs on over the ring: its last row below is its first row above.
        const row = 13 * 2;
        const [below, above] = [roots.uvs.slice(-row), bole.uvs.slice(0, row)];
        below.forEach((t, k) => {
          expect(t).toBeCloseTo(above[k] ?? -1, 6);
        });
      });

  it('a joint is open where the faces next to it are missing, whatever corners were left behind', () => {
    const part = (span: readonly [number, number]): Mesh => tube({ path: bent, radii: wide, span });
    const [roots, bole] = [part([0, 1]), part([1, 2])];
    // A ring more, so that there are faces left when the last ring of them goes.
    const three = tube({
      path: [...bent.slice(0, 1), [0.03, 0, 0.6], ...bent.slice(1)],
      radii: [0.6, 0.55, 0.5, 0.4],
      span: [0, 2],
    });
    expect(openJoint(three, bole)).toBeLessThan(0.02);
    const slit = { ...three, indices: three.indices.slice(0, three.indices.length / 2) };
    expect(openJoint(slit, bole)).toBeGreaterThan(0.5);
    expect(openJoint({ ...roots, indices: new Uint32Array() }, bole)).toBe(Infinity);
    // Nor does a bole meet anything that has no open edge at its foot: closed off, or not there.
    const ends = tube({ path: bent, radii: wide, span: [1, 2], caps: 'both' });
    for (const upper of [ends, { ...bole, indices: new Uint32Array() }])
      expect(openJoint(roots, upper)).toBe(Infinity);
  });

  it('a leader beside its bole leaves a ledge, however wide it is', () => {
    const post = (x: number, r: number, z: number): Mesh =>
      tube({
        path: [
          [x, 0, z],
          [x, 0, z + 2],
        ],
        radii: [r, r],
      });
    const over = (x: number, r = 0.4): number => overLedge(post(0, 0.4, 0), post(x, r, 2));
    expect(over(0)).toBeCloseTo(1, 6);
    expect(over(0, 0.2)).toBeCloseTo(0.5, 6);
    // Failure first: its width alone was asked about, and it kept that wherever it stood.
    expect(over(0.1)).toBeCloseTo(0.875, 2);
    expect(over(0.8)).toBeLessThan(0.05);
  });
});

describe('bark bands', () => {
  const v = (m: Mesh, i: number): number => m.uvs[i * 2 + 1] ?? 0;

  it('stays inside the painted part of its own strip', () => {
    const r = stripRect('bark_oak');
    const m = tube({ caps: 'both' });
    for (let i = 0; i < m.uvs.length / 2; i++) {
      expect(v(m, i)).toBeGreaterThan(r.v0 + (r.v1 - r.v0) * 0.125);
      expect(v(m, i)).toBeLessThan(r.v1 - (r.v1 - r.v0) * 0.125);
    }
  });

  it('every ring steps along the bark: no face stretches one line of it over its length', () => {
    const m = tube();
    const r = stripRect('bark_oak');
    for (let ring = 0; ring + 1 < path.length; ring++) {
      const step = Math.abs(v(m, (ring + 1) * 13) - v(m, ring * 13)) / (r.v1 - r.v0);
      expect(step).toBeGreaterThan(0.2);
    }
  });

  // A step of 0.85 of a band left the next face 0.15 of one, and drew it out six times.
  it('no step along the bark is left with a sliver of it, whatever the rings', () => {
    const r = stripRect('bark_oak');
    const band = 1 - 2 * STRIP_INSET;
    for (const step of [0.05, 0.2, 0.35, 0.5, 0.62, 0.7, 0.8].map((s) => s * band)) {
      const even = Array.from({ length: 40 }, (_, i): Vec3 => [0, 0, i * step]);
      const m = tube({ path: even, radii: even.map(() => 0.4) });
      for (let ring = 0; ring + 1 < even.length; ring++) {
        const shown = Math.abs(v(m, (ring + 1) * 13) - v(m, ring * 13)) / (r.v1 - r.v0);
        expect(step / shown).toBeLessThan(2);
      }
    }
  });

  it('at true scale, no face is longer than the bark one band shows', () => {
    const spread = path.map((p): Vec3 => [p[0], p[1], p[2] * 2]);
    const far = tube({ path: spread, atScale: true });
    const r = stripRect('bark_oak');
    const band = 1 - 2 * STRIP_INSET;
    for (let t = 0; t < far.indices.length; t += 3) {
      const ids = [0, 1, 2].map((k) => far.indices[t + k] ?? 0);
      const [z, f] = [ids.map((i) => far.positions[i * 3 + 2] ?? 0), ids.map((i) => v(far, i))];
      const tall = Math.max(...z) - Math.min(...z);
      const shown = (Math.max(...f) - Math.min(...f)) / (r.v1 - r.v0);
      expect(tall).toBeLessThan(1.15 * band);
      expect(tall / shown).toBeLessThan(2);
    }
  });

  it('a thin limb meets itself at the back: the first and last column show the same bark', () => {
    const m = tube({ radii: radii.map((k) => k * 0.2), sides: 5 });
    for (let ring = 0; ring < path.length; ring++)
      expect(m.uvs[ring * 6 * 2]).toBeCloseTo(m.uvs[(ring * 6 + 5) * 2] ?? -1, 6);
  });
});

describe('bark far off', () => {
  const SIZE = 1024;
  /** Mean colour of the painted part of a strip, linear. */
  const mean = (strip: 'bark_oak' | 'bark_pine' | 'plain'): Vec3 => {
    const r = stripRect(strip);
    const { albedo } = paintedRegions(sheetFor([], { ...DEFAULT_SHEET, size: SIZE }), [
      regionAt(0.5, (r.v0 + r.v1) / 2),
    ]);
    const pad = (r.v1 - r.v0) * STRIP_INSET;
    const sum: [number, number, number] = [0, 0, 0];
    let n = 0;
    for (let y = Math.ceil((r.v0 + pad) * SIZE); y < (r.v1 - pad) * SIZE; y++)
      for (let x = 0; x < SIZE; x++, n++)
        for (const k of [0, 1, 2] as const) {
          const c = (albedo[(y * SIZE + x) * 4 + k] ?? 0) / 255;
          sum[k] += c <= 0.04045 ? c / 12.92 : dmath.pow((c + 0.055) / 1.055, 2.4);
        }
    return [sum[0] / n, sum[1] / n, sum[2] / n];
  };

  for (const strip of ['bark_oak', 'bark_pine'] as const)
    it(`${strip}: the flat colour is what the painted bark averages to`, () => {
      const [want, row] = [mean(strip), mean('plain')];
      const flat = farBark(strip, () => [1, 1, 1]);
      expect(flat.strip).toBe('plain');
      const got = flat.color([0, 0, 0], UP);
      for (const k of [0, 1, 2] as const)
        expect((got[k] * row[k]) / want[k]).toBeWithin(0.93, 1.07);
    });
});

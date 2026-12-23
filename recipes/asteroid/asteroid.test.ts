// The mining rock. Failure first: crystals rooted on the field stood in the air on a far mesh,
// which cuts metres off a lump; veins painted into vertex colours were an orange smear, so a vein
// must be geometry with a clean edge, on the rock, narrower than its widest.

import { describe, expect, it } from 'bun:test';
import {
  type Asset,
  box,
  createRng,
  cross,
  dmath,
  dot,
  type Lod,
  type Mesh,
  normalize,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { assertLodSilhouette, compiled } from '@developerz.ai/ts23d/testing';
import { creases } from '../_lib/terrain/creases.ts';
import { pieceSizes } from '../_lib/terrain/pieces.ts';
import { texelsPerMetre } from '../_lib/terrain/texels.ts';
import { asteroid, asteroid_b, asteroid_c } from './asteroid.ts';
import { crossings } from './crossing.ts';
import { clearOf, clusters } from './crystals.ts';
import { FractureNetwork } from './fractures.ts';
import { scarred } from './scars.ts';

const part = (a: Asset, lod: Lod, name: string): Mesh => {
  const m = compiled(a, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no '${name}' at LOD${lod}`);
  return m;
};
/** Connected pieces of a mesh whose corners are split, joined by position: vertex lists. */
function pieces(m: Mesh): number[][] {
  const root = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while ((root.get(r) ?? r) !== r) r = root.get(r) ?? r;
    root.set(k, r);
    return r;
  };
  const key = (v: number): string =>
    [0, 1, 2].map((c) => Math.round((m.positions[v * 3 + c] ?? 0) * 1e4)).join(',');
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => key(m.indices[t + k] ?? 0));
    root.set(find(b ?? ''), find(a ?? ''));
    root.set(find(c ?? ''), find(a ?? ''));
  }
  const out = new Map<string, number[]>();
  for (let v = 0; v < m.positions.length / 3; v++) {
    const r = find(key(v));
    out.set(r, [...(out.get(r) ?? []), v]);
  }
  return [...out.values()];
}
const point = (m: Mesh, v: number): Vec3 => [
  m.positions[v * 3] ?? 0,
  m.positions[v * 3 + 1] ?? 0,
  m.positions[v * 3 + 2] ?? 0,
];
/** Whether a point lies inside a closed mesh: an odd number of walls along a ray. */
function inside(m: Mesh, p: Vec3): boolean {
  const dir: Vec3 = [0.5231, 0.6147, 0.5903];
  let walls = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => sub(point(m, m.indices[t + k] ?? 0), p));
    if (!a || !b || !c) continue;
    // Seen along the ray, the point is on one side of all three edges; and the wall is ahead of it.
    const [u, v, w] = [dot(dir, cross(b, c)), dot(dir, cross(c, a)), dot(dir, cross(a, b))];
    if ((u > 0 && v > 0 && w > 0) || (u < 0 && v < 0 && w < 0))
      if (dot(a, cross(b, c)) * (u + v + w) > 0) walls++;
  }
  return walls % 2 === 1;
}

describe('ore crystals', () => {
  for (const a of [asteroid, asteroid_b, asteroid_c])
    for (const lod of [0, 1, 2] as const)
      it(`${a.name} LOD${lod}: every crystal comes out of the rock as drawn, all round its foot`, () => {
        const rock = part(a, lod, 'rock');
        const m = part(a, lod, 'ore_crystals');
        const all = pieces(m);
        // Near by, the ones of which only the tip would show are left out (stance.test.ts): a quarter at most.
        const drawn = 4 * ([11, 5, 4][lod] ?? 0);
        expect(all.length).toBeWithin(lod === 2 ? drawn : 0.75 * drawn, drawn + 1);
        for (const vs of all) {
          // The root ring: the crystal's darkest vertices. (Only its middle was looked at: a wide ring
          // can lie clear of a round rock with its middle inside.)
          const dark = Math.min(...vs.map((v) => m.colors[v * 3 + 1] ?? 1));
          const ring = vs.filter((v) => (m.colors[v * 3 + 1] ?? 1) < dark * 2.2);
          for (const v of ring) expect(inside(rock, point(m, v))).toBe(true);
          expect(vs.some((v) => !inside(rock, point(m, v)))).toBe(true);
        }
      }, 300_000);
});

describe('fracture network', () => {
  const net = new FractureNetwork(createRng(4), { cell: 2, fill: 0.5, reach: 6 });
  it('measures the gap to a face and gives it a side', () => {
    net.seek([1.3, -0.4, 2.2]);
    const { block, next, gap } = net;
    const s = net.side([1.3, -0.4, 2.2], block, next);
    expect(s).toBeLessThan(0);
    expect(-s).toBeCloseTo(gap, 12);
    expect(net.side([1.3, -0.4, 2.2], next, block)).toBeCloseTo(-s, 12);
  });
  it('fills a face or not, whichever side asks', () => {
    let filled = 0;
    for (let k = 0; k < 400; k++) {
      expect(net.filled(k, k + 7)).toBe(net.filled(k + 7, k));
      if (net.filled(k, k + 7)) filled++;
    }
    expect(filled).toBeGreaterThan(140);
    expect(filled).toBeLessThan(260);
  });
});

describe('the lean of a crystal', () => {
  it('stays as it is over open ground, and turns out of a face it would run into', () => {
    expect(clearOf([0, 0, 1], [0.6, 0, 0.8])).toEqual([0.6, 0, 0.8]);
    // Rock under z = 3x, and a crystal that leans up the slope: it pointed into the rock.
    const face: [number, number, number] = [-3 / Math.sqrt(10), 0, 1 / Math.sqrt(10)];
    const lean: [number, number, number] = [0.62, 0, Math.sqrt(1 - 0.62 * 0.62)];
    expect(dot(lean, face)).toBeLessThan(0);
    const dir = clearOf(face, lean);
    expect(dot(dir, face)).toBeCloseTo(0.42, 9);
    expect(dmath.norm(dir)).toBeCloseTo(1, 12);
    expect(dir[2]).toBeGreaterThan(0.9);
  });
});

describe('crossings', () => {
  it('finds the nearest way out of the whole rock on a line, or none within reach', () => {
    const rock = part(asteroid, 1, 'rock');
    const near = crossings(rock);
    const rng = createRng(5);
    let [met, missed] = [0, 0];
    for (let i = 0; i < 200; i++) {
      const from: Vec3 = [rng.range(-6, 6), rng.range(-5, 5), rng.range(-1, 7)];
      const dir = normalize([rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)]);
      // One triangle at a time, so that no look-up can hide one.
      let best = Infinity;
      for (let t = 0; t < rock.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => sub(point(rock, rock.indices[t + k] ?? 0), from));
        if (!a || !b || !c) continue;
        const [u, v, w] = [dot(dir, cross(b, c)), dot(dir, cross(c, a)), dot(dir, cross(a, b))];
        const d = dot(a, cross(b, c)) / (u + v + w);
        if (u > 0 && v > 0 && w > 0 && Math.abs(d) < Math.abs(best)) best = d;
      }
      const d = near(from, dir, 1.5)?.d;
      if (Math.abs(best) > 1.5) expect(d).toBeUndefined();
      // With its sign: behind the start of the line is the other side of a seat.
      else expect(d).toBeCloseTo(best, 4);
      if (d === undefined) missed++;
      else met++;
    }
    expect(met).toBeGreaterThan(30);
    expect(missed).toBeGreaterThan(30);
  }, 300_000);
});

describe('crossings of a slab', () => {
  // From z = 1 to z = 2: a line up goes in at 1 and out at 2.
  const near = crossings(box({ size: [4, 4, 1], at: [0, 0, 1], color: [1, 1, 1] }));
  it('gives the way out, ahead of the start or behind it, and never the way in', () => {
    expect(near([0.3, 0.2, 0], [0, 0, 1], 5)?.d).toBeCloseTo(2, 6);
    expect(near([0.3, 0.2, 3], [0, 0, 1], 5)?.d).toBeCloseTo(-1, 6);
    expect(near([0.3, 0.2, 3], [0, 0, 1], 5)?.n).toEqual([0, 0, 1]);
    // The other way along the same line the slab's underside is the way out.
    expect(near([0.3, 0.2, 3], [0, 0, -1], 5)?.d).toBeCloseTo(2, 6);
    expect(near([0.3, 0.2, 0], [0, 0, 1], 1.5)).toBeUndefined();
  });
});

describe('a crystal on a narrow ridge', () => {
  const ridge = (width: number): Mesh =>
    box({ size: [width, 6, 3], at: [0, 0, -3], color: [1, 1, 1] });
  const grown = (rock: Mesh, seed: number): Mesh =>
    clusters(crossings(rock), [{ at: [0, 0, 0], n: [0, 0, 1], t: [0, 1, 0] }], createRng(seed), {
      count: 1,
      sides: 6,
      root: 0.12,
      spread: 1,
    });
  it('has all of its foot in the rock, or is not grown', () => {
    // Failure first: a corner beside the ridge met no rock, and passed for one that lay deep enough.
    const rock = ridge(0.5);
    let crystals = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const m = grown(rock, seed);
      if (m.indices.length === 0) continue;
      crystals++;
      const all = Array.from({ length: m.positions.length / 3 }, (_, v) => v);
      const dark = Math.min(...all.map((v) => m.colors[v * 3 + 1] ?? 1));
      const foot = all.filter((v) => (m.colors[v * 3 + 1] ?? 1) < dark * 2.2);
      expect(foot.length).toBeGreaterThan(5);
      for (const v of foot) expect(inside(rock, point(m, v))).toBe(true);
    }
    expect(crystals).toBeGreaterThan(12);
    expect(grown(ridge(0.01), 1).indices.length).toBe(0);
  });
});

describe('scars', () => {
  it('let go of the skin without a step at their edge', () => {
    // Skin 1 m over the plane of a scar, 2 m from its middle: the field fell from 0.1 to −0.05 there.
    const scar = { at: [0, 0, 0], m: [0, 0, 1], r: 2 } as const;
    const flat = Math.sqrt(3);
    const field = (k: number): number =>
      scarred([{ at: [...scar.at], m: [...scar.m], r: scar.r }], [flat * k, 0, k], -0.05);
    expect(field(1 - 1e-6)).toBeCloseTo(-0.05, 4);
    expect(field(1 + 1e-6)).toBe(-0.05);
    let most = 0;
    for (let k = 0.8; k < 1.05; k += 0.001)
      most = Math.max(most, Math.abs(field(k + 0.001) - field(k)));
    expect(most).toBeLessThan(0.02);
    // Well inside it still cuts.
    expect(field(0.5)).toBeGreaterThan(0.4);
  });
});

describe('crystal faces', () => {
  it('are lit as they lie: a side of four corners is two triangles, not in one plane', () => {
    const m = part(asteroid, 0, 'ore_crystals');
    for (let t = 0; t < m.indices.length; t += 3) {
      const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
      const [a, b, c] = v.map((k) => point(m, k));
      if (!a || !b || !c) throw new Error('no triangle');
      const n = normalize(cross(sub(b, a), sub(c, a)));
      for (const k of v) {
        const lit: Vec3 = [
          m.normals[k * 3] ?? 0,
          m.normals[k * 3 + 1] ?? 0,
          m.normals[k * 3 + 2] ?? 0,
        ];
        if (dot(n, lit) < 0.9999) throw new Error(`lit off its face: ${dot(n, lit)}`);
      }
    }
  }, 300_000);
});

describe('the far rock', () => {
  // Uncompensated, coarse cells shrank it: IoU 0.79–0.82, a visible pop at the switch.
  for (const a of [asteroid, asteroid_b, asteroid_c])
    it(`${a.name}: LOD2 keeps the outline of LOD0`, () => {
      expect(assertLodSilhouette(a, 0.85)).toBeGreaterThanOrEqual(0.85);
    }, 300_000);
});

describe('the broken rock', () => {
  for (const a of [asteroid, asteroid_b, asteroid_c]) {
    // Failure first: facets rounded off by the mesher showed in the outline only, clay in between.
    it(`${a.name}: breaks in creases all over, near by and far off`, () => {
      expect(creases(part(a, 0, 'rock'), 20)).toBeGreaterThan(4.5);
      expect(creases(part(a, 2, 'rock'), 20)).toBeGreaterThan(1.1);
    }, 300_000);

    // Failure first: the veins stopped at LOD1 and the far rock was a brown potato.
    it(`${a.name}: keeps a trace of its gold at LOD2`, () => {
      const m = part(a, 2, 'ore_veins');
      expect(m.indices.length / 3).toBeGreaterThan(20);
      expect(m.indices.length / 3).toBeLessThan(130);
    }, 300_000);

    // Failure first: every plane in one brown, the far rock was a smooth lump in flat light. Now scars and
    // skin stand apart in value too.
    it(`${a.name}: tells its far planes apart by value`, () => {
      const m = part(a, 2, 'rock');
      let [area, sum, square] = [0, 0, 0];
      for (let t = 0; t < m.indices.length; t += 3) {
        const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
        const [p, q, s] = v.map((k) => point(m, k));
        if (!p || !q || !s) throw new Error('no triangle');
        const e = (c: Vec3, i: number): number => (c[i] ?? 0) - (p[i] ?? 0);
        const n = [0, 1, 2].map((i) => {
          const [j, k] = [(i + 1) % 3, (i + 2) % 3];
          return e(q, j) * e(s, k) - e(q, k) * e(s, j);
        });
        const size = dmath.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0);
        const value = v.reduce((x, k) => x + (m.colors[k * 3 + 1] ?? 0), 0) / 3;
        area += size;
        sum += size * value;
        square += size * value * value;
      }
      const mean = sum / area;
      expect(Math.sqrt(square / area - mean * mean) / mean).toBeGreaterThan(0.31);
    }, 300_000);

    // Failure first: with the small pieces left out, the gold was 30 to 66 loose splinters.
    it(`${a.name}: draws its far gold in unbroken seams`, () => {
      const pieces = pieceSizes(part(a, 2, 'ore_veins'));
      expect(pieces.length).toBeLessThanOrEqual(20);
    }, 300_000);

    // Failure first: chosen on each LOD's own surface, a pocket jumped to another crack at the switch.
    it(`${a.name}: grows its crystals in the same places at every LOD`, () => {
      const places = ([0, 1, 2] as const).map(
        (lod) =>
          new Map(
            compiled(a, lod).parts.flatMap((p) =>
              p.name.startsWith('mine_point') ? [[p.name, p.at] as const] : [],
            ),
          ),
      );
      const names = [0, 1, 2, 3].map((i) => `mine_point_${i}`);
      for (const lod of places) {
        expect([...lod.keys()].sort()).toEqual(names);
        for (const name of names) {
          const [p, q] = [places[0]?.get(name), lod.get(name)];
          if (!p || !q) throw new Error(`no ${name}`);
          expect(dmath.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])).toBeLessThan(1);
        }
      }
    }, 300_000);
  }
});

describe('the rock up close', () => {
  // A row of regolith stood for a metre: 26 texels a metre in the glTF's sheet, smooth clay.
  it('is painted with over 45 texels a metre', () => {
    for (const a of [asteroid, asteroid_b, asteroid_c])
      expect(texelsPerMetre(part(a, 0, 'rock'))).toBeGreaterThan(45);
  }, 300_000);

  it('breaks into facets without a jump: a step in the field sheds chips that float', () => {
    const net = new FractureNetwork(createRng(3), { cell: 0.95, fill: 0, reach: 4 });
    const height = (x: number, y: number): number => net.facet([x, y, 0.4], 0.62, 0.3);
    let [step, tall] = [0, 0];
    for (let y = -3; y <= 3; y += 0.37)
      for (let x = -3; x < 3; x += 0.01) {
        step = Math.max(step, Math.abs(height(x + 0.01, y) - height(x, y)));
        tall = Math.max(tall, Math.abs(height(x, y)));
      }
    expect(tall).toBeGreaterThan(0.1);
    // 1 cm along the rock climbs 6 cm at the most; unblended planes jumped by over 20.
    expect(step).toBeLessThan(0.06);
  });

  // Undivided bands have corners on their edges only: tinted there, the far ore was all rust stain,
  // two fifths darker than near by, and the veins dimmed at the switch.
  it('ore keeps its brightness from LOD0 to LOD1 (±15 %)', () => {
    const mean = (a: Asset, lod: Lod): number => {
      const m = part(a, lod, 'ore_veins');
      let [sum, area] = [0, 0];
      for (let t = 0; t < m.indices.length; t += 3) {
        const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
        const [p, q, s] = v.map((k) => point(m, k));
        if (!p || !q || !s) throw new Error('no triangle');
        const e = (c: Vec3, i: number): number => (c[i] ?? 0) - (p[i] ?? 0);
        const n = [0, 1, 2].map((i) => {
          const [j, k] = [(i + 1) % 3, (i + 2) % 3];
          return e(q, j) * e(s, k) - e(q, k) * e(s, j);
        });
        const size = dmath.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0);
        area += size;
        sum += (size * v.reduce((c, k) => c + (m.colors[k * 3 + 1] ?? 0), 0)) / 3;
      }
      return sum / area;
    };
    for (const a of [asteroid, asteroid_b, asteroid_c]) {
      const ratio = mean(a, 1) / mean(a, 0);
      expect(ratio).toBeGreaterThan(0.85);
      expect(ratio).toBeLessThan(1.15);
    }
  }, 300_000);

  it('has no hair-thin ore: every scrap of a vein is wide enough to see', () => {
    for (const [asteroidOf, lod] of [asteroid, asteroid_b, asteroid_c].flatMap((a) => [
      [a, 0] as const,
      [a, 1] as const,
    ])) {
      const m = part(asteroidOf, lod, 'ore_veins');
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => point(m, m.indices[t + k] ?? 0));
        if (!a || !b || !c) throw new Error('no triangle');
        const e = (q: Vec3, i: number): number => (q[i] ?? 0) - (a[i] ?? 0);
        const n = [0, 1, 2].map((i) => {
          const [j, k] = [(i + 1) % 3, (i + 2) % 3];
          return e(b, j) * e(c, k) - e(b, k) * e(c, j);
        });
        const twice = dmath.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0);
        const long = Math.max(...[sub(b, a), sub(c, b), sub(a, c)].map((s) => dmath.norm(s)));
        // Failure first: a metre long and 0.1 mm wide, a hundred of them had area enough.
        if (twice / 2 < 5e-6 || twice / long < 0.9e-3)
          throw new Error(`${asteroidOf.name} LOD${lod}: a hair of ore, ${twice / long} m wide`);
      }
    }
  }, 300_000);
});

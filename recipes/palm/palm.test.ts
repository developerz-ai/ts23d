// The palm's stem ends in its crown, its fronds are one plan at every LOD, and its nuts hang on.
// Failure case first: the tree kind's own palm, whose stem stands up out of the crown as a bare post.
import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  type CompiledAsset,
  createRng,
  defineAsset,
  dmath,
  dot,
  length,
  type Mesh,
  renderBeauty,
  scale,
  stripRect,
  sub,
  tree,
  treeReal,
  type Vec3,
} from '@developerz.ai/ts23d';
import { artMetrics, compiled } from '@developerz.ai/ts23d/testing';
import { stripLeft } from '../_lib/trees/engine-mips.ts';
import { grainShare } from '../_lib/trees/grain.ts';
import { openJoint } from '../_lib/trees/joint.ts';
import { frondCards, leaflets, midribs, planFronds } from './crown.ts';
import { FAR_FROND } from './far-frond.ts';
import { hands } from './nuts.ts';
import { CROWN, palm } from './palm.ts';

const size = { height: 20, spread: 9, dbh: 0.35 };
const kindPalm = defineAsset({
  name: 'palm_kind',
  kind: 'vegetation',
  real: treeReal(size),
  budget: { triangles: [30000, 8000, 400] },
  build(ctx) {
    tree(ctx, { species: 'palm', ...size });
  },
});

/** Metres of bare stem above the middle of the leaves within 1.2 m of its top: the post. */
function post(c: CompiledAsset): number {
  const stem = c.parts.find((p) => p.name === 'trunk')?.mesh;
  const leaves = c.parts.find((p) => p.name === 'leaves');
  const at = c.parts.find((p) => p.name === leaves?.parent)?.at ?? [0, 0, 0];
  if (!stem || !leaves?.mesh) throw new Error('no stem or leaves');
  const top = boundsOf(stem).max[2];
  let [x, y, n] = [0, 0, 0];
  for (let i = 0; i < stem.positions.length; i += 3)
    if ((stem.positions[i + 2] ?? 0) > top - 0.05) {
      x += stem.positions[i] ?? 0;
      y += stem.positions[i + 1] ?? 0;
      n++;
    }
  const P = leaves.mesh.positions;
  const near: number[] = [];
  for (let i = 0; i < P.length; i += 3)
    if (dmath.hypot((P[i] ?? 0) + at[0] - x / n, (P[i + 1] ?? 0) + at[1] - y / n) < 1.2)
      near.push((P[i + 2] ?? 0) + at[2]);
  if (near.length === 0) throw new Error('no leaves within 1.2 m of the stem top');
  near.sort((a, b) => a - b);
  return top - (near[Math.floor(near.length / 2)] ?? 0);
}

describe('palm stem', () => {
  it('a crown that has come off its stem fails the check, and does not pass for a missing post', () => {
    const c = compiled(palm, 1);
    const parts = c.parts.map((p) => (p.name === 'crown' ? { ...p, at: [9, 0, 17] as const } : p));
    expect(() => post({ ...c, parts })).toThrow('no leaves');
  });

  it("the kind's palm fails: its stem stands above the fronds round it", () => {
    expect(post(compiled(kindPalm, 0))).toBeGreaterThan(0.5);
  });

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: leaf scars run round the stem (level marks across the strip's grain)`, () => {
      const trunk = compiled(palm, lod).parts.find((p) => p.name === 'trunk')?.mesh;
      expect(trunk ? grainShare(trunk, 'bark_birch', [0, 0, 1]) : 0).toBeGreaterThan(0.85);
    });

  for (const lod of [0, 1, 2] as const) {
    it(`LOD${lod}: the foot and the stem meet in one ring`, () => {
      const [foot, stem] = ['roots', 'trunk'].map(
        (name) => compiled(palm, lod).parts.find((p) => p.name === name)?.mesh,
      );
      if (!foot || !stem) throw new Error('no stem');
      expect(openJoint(foot, stem)).toBeLessThan(1e-4);
    });

    // The swollen foot took a whole turn of the strip and the stem above it a quarter of one.
    it(`LOD${lod}: the leaf scars run on from the foot into the stem`, () => {
      const [foot, stem] = ['roots', 'trunk'].map(
        (name) => compiled(palm, lod).parts.find((p) => p.name === name)?.mesh,
      );
      if (!foot || !stem) throw new Error('no stem');
      const row = (([12, 8, 5][lod] ?? 5) + 1) * 2;
      const above = stem.uvs.slice(0, row);
      foot.uvs.slice(-row).forEach((t, i) => {
        expect(t).toBeCloseTo(above[i] ?? -1, 6);
      });
    });

    it(`LOD${lod}: the stem ends in the bud the fronds grow from, not above it`, () => {
      expect(post(compiled(palm, lod))).toBeLessThan(0.1);
    });
  }
});

describe('palm fronds', () => {
  const bud: Vec3 = [0, 0, 17];
  const fronds = planFronds(bud, CROWN, createRng(1));

  it('a seedling with one frond has a whole one', () => {
    const [only] = planFronds(bud, { live: 1, dead: 0, length: 4.8 }, createRng(1));
    for (const v of [...(only?.rib.flat() ?? [NaN]), ...(only?.color ?? [NaN])])
      expect(v).toBeFinite();
  });

  it('every frond grows from the bud, the youngest upright, the oldest below it', () => {
    expect(fronds.length).toBe(CROWN.live + CROWN.dead);
    for (const f of fronds) expect(f.rib[0]).toEqual(bud);
    const rise = (k: number): number => (fronds[k]?.rib.at(-1)?.[2] ?? 0) - bud[2];
    expect(rise(0)).toBeGreaterThan(2);
    expect(rise(CROWN.live - 1)).toBeLessThan(-1);
    for (const f of fronds.filter((q) => q.dead))
      expect((f.rib.at(-1)?.[2] ?? 0) - bud[2]).toBeLessThan(-2);
  });

  // At LOD1 the tube goes straight where the plan bows: leaflets set on the plan hung 6 cm off it.
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: every leaflet starts on the midrib as its tube is drawn`, () => {
      for (const f of fronds) {
        const [tube, leaves] = [midribs([f], lod, bud), leaflets([f], lod, bud)];
        const S = lod === 0 ? 4 : 3;
        const at = (m: Mesh, i: number): Vec3 => [
          m.positions[i * 3] ?? 0,
          m.positions[i * 3 + 1] ?? 0,
          m.positions[i * 3 + 2] ?? 0,
        ];
        // The tube's rings, S + 1 corners each and the first one doubled: their centres are its path.
        const line = Array.from({ length: lod === 0 ? 12 : 6 }, (_, ring): Vec3 => {
          const c = [0, 0, 0];
          for (let j = 0; j < S; j++)
            at(tube, ring * (S + 1) + j).forEach((v, k) => {
              c[k] = (c[k] ?? 0) + v / S;
            });
          return [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];
        });
        // Four corners a leaflet, its root first.
        for (let i = 0; i < leaves.positions.length / 3; i += 4) {
          const p = at(leaves, i);
          const off = Math.min(
            ...line.slice(1).map((b, k) => {
              const a = line[k] ?? b;
              const [d, q] = [sub(b, a), sub(p, a)];
              const t = Math.min(1, Math.max(0, dot(q, d) / dot(d, d)));
              return length(sub(q, scale(d, t)));
            }),
          );
          expect(off).toBeLessThan(0.002);
        }
      }
    });

  it('far, each frond is one folded comb in its own colour, never a plain blade', () => {
    const m = frondCards(fronds, bud);
    expect(m.indices.length / 3).toBeLessThanOrEqual(12 * fronds.length);
    const r = stripRect(FAR_FROND);
    for (let i = 1; i < m.uvs.length; i += 2) {
      expect(m.uvs[i] ?? 0).toBeGreaterThanOrEqual(r.v0);
      expect(m.uvs[i] ?? 1).toBeLessThanOrEqual(r.v1);
    }
    // The first frond is a green spear, the last one dead: red over green.
    const n = m.colors.length;
    expect(m.colors[0] ?? 0).toBeLessThan(m.colors[1] ?? 0);
    expect(m.colors[n - 3] ?? 0).toBeGreaterThan(m.colors[n - 2] ?? 0);
  });

  it('LOD2 keeps its leaf area at the box mips an engine builds', () => {
    for (const left of stripLeft(compiled(palm, 2))) {
      expect(left).toBeGreaterThan(0.75);
      expect(left).toBeLessThan(1.2);
    }
  }, 120_000);

  // Half a 32 px palm's crown is its outline, so one pixel costs about 1 %: 0.85, the bar the broad
  // crowns hold, is out of reach here. The palm before this one scored 0.64 from the side.
  it('LOD2 keeps the outline of LOD0 to IoU 0.77 from front, side and 3/4', () => {
    const { silhouette } = artMetrics(palm).metrics;
    expect(silhouette.length).toBe(3);
    for (const v of silhouette) expect(v.iou).toBeGreaterThanOrEqual(0.77);
  }, 120_000);
});

describe('palm fronds, near and far', () => {
  /** Pixels its leaflets fill for the hero's lens. */
  const filled = (lod: 0 | 2): number => {
    const c = compiled(palm, lod);
    const crown = { ...c, parts: c.parts.filter((p) => !p.mesh || p.name === 'leaves') };
    const { rgba } = renderBeauty(crown, { width: 480, height: 480, azDeg: -35, elDeg: 8 });
    let n = 0;
    // Green, yellow or brown: the sky behind it and its shadow on the ground are grey.
    for (let i = 0; i < rgba.length; i += 4) if ((rgba[i + 1] ?? 0) - (rgba[i + 2] ?? 0) > 12) n++;
    return n;
  };
  // Failure first: wedges from the midrib on filled just as much, but in fewer, larger teeth with sky between
  // them, and the crown read as thin combs: they have to fill a little more.
  it('the far fronds read as broad as the near ones', () => {
    expect(filled(2) / filled(0)).toBeWithin(1.04, 1.15);
  }, 120_000);
});

describe('palm far stem', () => {
  /** The angles, in degrees, by which the stem turns at each ring over its foot. */
  const turns = (lod: 0 | 2, sides: number): number[] => {
    const m = compiled(palm, lod).parts.find((p) => p.name === 'trunk')?.mesh;
    if (!m) throw new Error('no trunk');
    const at = (v: number, k: number): number => m.positions[v * 3 + k] ?? 0;
    // Each ring's corners follow each other, the first one again at the end.
    const round = sides + 1;
    const rings: [number, number][] = [];
    for (let v = 0; v + round <= m.positions.length / 3; v += round) {
      const ids = Array.from({ length: sides }, (_, k) => v + k);
      const mean = (k: number): number => ids.reduce((s, i) => s + at(i, k), 0) / sides;
      if ((rings.at(-1)?.[1] ?? -1) < mean(2) - 0.01) rings.push([mean(0), mean(2)]);
    }
    const lean = rings
      .slice(1)
      .map(([x, z], i) => dmath.atan2(x - (rings[i]?.[0] ?? 0), z - (rings[i]?.[1] ?? 0)));
    return lean.slice(1).map((a, i) => (Math.abs(a - (lean[i] ?? a)) * 180) / Math.PI);
  };

  it('bends as the near one does, a little at every ring, and has no kink', () => {
    // Failure first: three stretches for sixteen metres turned by 8° at one ring, under the crown.
    const [near, far] = [turns(0, 12), turns(2, 5)];
    const sum = (a: readonly number[]): number => a.reduce((s, v) => s + v, 0);
    expect(Math.max(...far)).toBeLessThan(sum(near) / 5);
    expect(sum(far)).toBeGreaterThan(0.75 * sum(near));
  });
});

describe('palm coconut hands', () => {
  // Failure first: the ring of nuts sat 0.92 radii from the stalk tip, just past the smallest
  // nut's 0.92 radius, so that nut floated a hair off its stalk.
  const [r, nutR] = [0.15, 0.17];
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: every nut touches its stalk tip and the hands hang clear of the stem`, () => {
      const hs = hands([0, 0, 0], r, 4, nutR, lod);
      expect(hs.length).toBe(4);
      for (const h of hs) {
        expect(h.nuts.length).toBeGreaterThanOrEqual(3);
        for (const n of h.nuts) {
          const d = dmath.hypot(n.at[0] - h.tip[0], n.at[1] - h.tip[1], n.at[2] - h.tip[2]);
          expect(d).toBeLessThanOrEqual(n.r);
          // The whole nut lies outside the stem (and its fibre sheath, one nut radius round it).
          expect(dmath.hypot(n.at[0], n.at[1]) - n.r).toBeGreaterThan(r + 0.1);
        }
      }
    });
});

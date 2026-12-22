// The palm's stem ends in its crown, its fronds are one plan at every LOD, and its nuts hang on.
// Failure case first: the tree kind's own palm, whose stem stands up out of the crown as a bare post.
import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  type CompiledAsset,
  compile,
  createRng,
  defineAsset,
  dmath,
  stripRect,
  tree,
  treeReal,
  type Vec3,
} from '@developerz.ai/ts23d';
import { artMetrics } from '@developerz.ai/ts23d/testing';
import { stripLeft } from '../_lib/trees/engine-mips.ts';
import { grainShare } from '../_lib/trees/grain.ts';
import { frondCards, planFronds } from './crown.ts';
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
  near.sort((a, b) => a - b);
  return top - (near[Math.floor(near.length / 2)] ?? top);
}

describe('palm stem', () => {
  it("the kind's palm fails: its stem stands above the fronds round it", () => {
    expect(post(compile(kindPalm, { lod: 0 }))).toBeGreaterThan(0.5);
  });

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: leaf scars run round the stem (level marks across the strip's grain)`, () => {
      const trunk = compile(palm, { lod }).parts.find((p) => p.name === 'trunk')?.mesh;
      expect(trunk ? grainShare(trunk, 'bark_birch', [0, 0, 1]) : 0).toBeGreaterThan(0.85);
    });

  for (const lod of [0, 1, 2] as const) {
    it(`LOD${lod}: the stem ends in the bud the fronds grow from, not above it`, () => {
      expect(post(compile(palm, { lod }))).toBeLessThan(0.1);
    });
  }
});

describe('palm fronds', () => {
  const bud: Vec3 = [0, 0, 17];
  const fronds = planFronds(bud, CROWN, createRng(1));

  it('every frond grows from the bud, the youngest upright, the oldest below it', () => {
    expect(fronds.length).toBe(CROWN.live + CROWN.dead);
    for (const f of fronds) expect(f.rib[0]).toEqual(bud);
    const rise = (k: number): number => (fronds[k]?.rib.at(-1)?.[2] ?? 0) - bud[2];
    expect(rise(0)).toBeGreaterThan(2);
    expect(rise(CROWN.live - 1)).toBeLessThan(-1);
    for (const f of fronds.filter((q) => q.dead))
      expect((f.rib.at(-1)?.[2] ?? 0) - bud[2]).toBeLessThan(-2);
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
    for (const left of stripLeft(compile(palm, { lod: 2 }))) {
      expect(left).toBeGreaterThan(0.75);
      expect(left).toBeLessThan(1.2);
    }
  }, 60_000);

  // Half a 32 px palm's crown is its outline, so one pixel costs about 1 %: 0.85, the bar the broad
  // crowns hold, is out of reach here. The palm before this one scored 0.64 from the side.
  it('LOD2 keeps the outline of LOD0 to IoU 0.77 from front, side and 3/4', () => {
    const { silhouette } = artMetrics(palm).metrics;
    expect(silhouette.length).toBe(3);
    for (const v of silhouette) expect(v.iou).toBeGreaterThanOrEqual(0.77);
  }, 120_000);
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

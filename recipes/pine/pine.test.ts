// The Scots pine keeps what names it at every LOD: a filled, broken crown of pads, a bole grey and
// fissured below and orange above, and one outline. Failure cases first: the tree kind's own pine,
// hollow over its bole.
import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  defineAsset,
  dmath,
  type Mesh,
  renderBeauty,
  stripRect,
  tree,
  treeReal,
} from '@developerz.ai/ts23d';
import { compiled, silhouetteReads } from '@developerz.ai/ts23d/testing';
import { crownCover } from '../_lib/trees/cover.ts';
import { cellLeft, stripLeft } from '../_lib/trees/engine-mips.ts';
import { drawnOut, grainShare } from '../_lib/trees/grain.ts';
import { leaderOf, openJoint, overLedge } from '../_lib/trees/joint.ts';
import { pine } from './pine.ts';

const size = { height: 22, spread: 11.5, dbh: 0.9 };
const kindPine = defineAsset({
  name: 'pine_kind',
  kind: 'vegetation',
  real: treeReal(size),
  budget: { triangles: [30000, 8000, 400] },
  build(ctx) {
    tree(ctx, { species: 'pine', ...size });
  },
});
const lods = ([0, 1, 2] as const).map((lod) => compiled(pine, lod));
const mesh = (c: CompiledAsset | undefined, name: string): Mesh => {
  const m = c?.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part '${name}'`);
  return m;
};

describe('pine crown', () => {
  it("the kind's pine fails: hollow, too few needles over a quarter of its crown", () => {
    expect(crownCover(compiled(kindPine, 0))).toBeLessThan(0.75);
  }, 120_000);

  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: needle pads cover the crown`, () => {
      const c = lods[lod];
      expect(c ? crownCover(c) : 0).toBeGreaterThan(0.78);
    }, 120_000);

  it('LOD2 holds the outline of LOD0 from front, side and 3/4', () => {
    const views = silhouetteReads(pine);
    expect(views.length).toBe(3);
    for (const v of views) expect(v.iou).toBeGreaterThanOrEqual(0.85);
  }, 120_000);
});

describe('pine needles in an engine', () => {
  it("the sheet's needle cell fails: plain box mips cut away over half of it by the third", () => {
    expect(cellLeft('foliage_needles')[2]).toBeLessThan(0.5);
  });

  it('LOD2 keeps its needle area at every mip its distance uses', () => {
    const far = lods[2];
    if (!far) throw new Error('no LOD2');
    for (const left of stripLeft(far)) {
      expect(left).toBeGreaterThan(0.75);
      expect(left).toBeLessThan(1.2);
    }
  }, 120_000);
});

describe('pine bole', () => {
  /** Lowest and highest vertex of a mesh on a strip, metres. */
  const reach = (m: Mesh, strip: 'bark_oak' | 'bark_pine'): [number, number] => {
    const r = stripRect(strip);
    const zs: number[] = [];
    for (let i = 0; i < m.positions.length / 3; i++) {
      const v = m.uvs[i * 2 + 1] ?? 0;
      if (v > r.v0 && v < r.v1) zs.push(m.positions[i * 3 + 2] ?? 0);
    }
    return [Math.min(...zs), Math.max(...zs)];
  };

  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: the roots and the trunk meet in one ring`, () => {
      expect(openJoint(mesh(lods[lod], 'roots'), mesh(lods[lod], 'trunk'))).toBeLessThan(1e-4);
    });

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: under a tenth of the limbs' bark is drawn out over twice its length`, () => {
      expect(drawnOut(mesh(lods[lod], 'branches'), 'bark_pine', 2)).toBeLessThan(0.1);
    });

  // Failure first: the far leader was half as wide as the bole it stands on, which ended in a ledge.
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: the bole runs on into its leader, without a ledge`, () => {
      const at = lods[lod]?.parts.find((p) => p.name === 'crown')?.at ?? [0, 0, 0];
      const leader = leaderOf(mesh(lods[lod], 'branches'), at);
      // A six-sided leader shows 0.85 of its width across its flats.
      expect(overLedge(mesh(lods[lod], 'trunk'), leader)).toBeGreaterThan(0.84);
    });

  for (const lod of [0, 1] as const) {
    it(`LOD${lod}: fissures run up it, on both barks`, () => {
      const trunk = mesh(lods[lod], 'trunk');
      expect(grainShare(trunk, 'bark_oak', [0, 0, 1])).toBeGreaterThan(0.95);
      expect(grainShare(trunk, 'bark_pine', [0, 0, 1])).toBeGreaterThan(0.95);
    });

    it(`LOD${lod}: grey old bark below, orange above, changing over at 7–11 m`, () => {
      const trunk = mesh(lods[lod], 'trunk');
      const [grey, orange] = [reach(trunk, 'bark_oak'), reach(trunk, 'bark_pine')];
      expect(grey[0]).toBeLessThan(2);
      expect(grey[1]).toBeGreaterThan(7);
      expect(grey[1]).toBeLessThan(11);
      expect(orange[1]).toBeGreaterThan(12);
    });
  }

  // Failure first: one band of bark drawn out over 6.4 m ruled the bole with stripes.
  it('LOD2: flat colour, grey below and orange above, changing over at 6–11 m', () => {
    for (const name of ['roots', 'trunk', 'branches'])
      for (const strip of ['bark_oak', 'bark_pine'] as const)
        expect(grainShare(mesh(lods[2], name), strip, [0, 0, 1])).toBeNaN();
    const trunk = mesh(lods[2], 'trunk');
    /** Red over blue: under 2.5 is the grey bark, over 5 the orange. */
    const warm = (i: number): number => (trunk.colors[i * 3] ?? 0) / (trunk.colors[i * 3 + 2] ?? 1);
    let [grey, orange] = [0, Infinity];
    for (let i = 0; i < trunk.positions.length / 3; i++) {
      const z = trunk.positions[i * 3 + 2] ?? 0;
      if (warm(i) < 2.5) grey = Math.max(grey, z);
      else {
        expect(warm(i)).toBeGreaterThan(5);
        orange = Math.min(orange, z);
      }
    }
    expect(grey).toBeWithin(6, 11);
    expect(orange).toBeWithin(grey, 11);
  });
});

/** Each connected piece of a mesh (corners at one point joined): its longest reach, and its bow. */
function limbs(m: Mesh): { readonly long: number; readonly bow: number }[] {
  const at = (v: number): readonly [number, number, number] => [
    m.positions[v * 3] ?? 0,
    m.positions[v * 3 + 1] ?? 0,
    m.positions[v * 3 + 2] ?? 0,
  ];
  const root = new Map<string, string>();
  const find = (k: string): string => {
    const up = root.get(k) ?? k;
    return up === k ? k : find(up);
  };
  const key = (v: number): string =>
    at(v)
      .map((c) => c.toFixed(4))
      .join();
  for (let t = 0; t < m.indices.length; t += 3)
    for (const k of [1, 2])
      root.set(find(key(m.indices[t + k] ?? 0)), find(key(m.indices[t] ?? 0)));
  const pieces = new Map<string, (readonly [number, number, number])[]>();
  for (let v = 0; v < m.positions.length / 3; v++) {
    const k = find(key(v));
    pieces.set(k, [...(pieces.get(k) ?? []), at(v)]);
  }
  return [...pieces.values()].map((pts) => {
    let [long, a, b] = [0, pts[0] ?? at(0), pts[0] ?? at(0)];
    for (const p of pts)
      for (const q of pts) {
        const d = dmath.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        if (d > long) [long, a, b] = [d, p, q];
      }
    const u = [0, 1, 2].map((c) => ((b[c] ?? 0) - (a[c] ?? 0)) / long);
    const off = pts.map((p) => {
      const q = [0, 1, 2].map((c) => (p[c] ?? 0) - (a[c] ?? 0));
      const s = q.reduce((sum, x, c) => sum + x * (u[c] ?? 0), 0);
      const [x = 0, y = 0, z = 0] = q.map((v, c) => v - s * (u[c] ?? 0));
      return dmath.hypot(x, y, z);
    });
    return { long, bow: Math.max(...off) / long };
  });
}

describe('pine dead wood', () => {
  // The name 0.22.0 exports, and the README lists: a lookup of it has to go on working.
  it('is the part `stubs` at LOD0 and LOD1, and gone at LOD2', () => {
    const named = lods.map((c) => c.parts.filter((p) => p.name === 'stubs' && p.mesh).length);
    expect(named).toEqual([1, 1, 0]);
  });

  // Straight thin spikes stuck out of the bole like nails: 0.06 to 0.085 of their length off a line.
  it('is snapped to knots, or crooked where a limb still hangs on', () => {
    const all = limbs(mesh(lods[0], 'stubs'));
    const hanging = all.filter((l) => l.long > 1.2);
    expect(hanging.length).toBeGreaterThan(0);
    expect(hanging.length).toBeLessThanOrEqual(2);
    for (const l of hanging) expect(l.bow).toBeGreaterThan(0.1);
  });
});

describe('pine, near and far', () => {
  /** Mean light of the crown as the hero's lens sees it, 0..1, on what is not background. */
  const light = (lod: 0 | 2): number => {
    const c = compiled(pine, lod);
    const crown = { ...c, parts: c.parts.filter((p) => !p.mesh || p.name === 'leaves') };
    const { rgba } = renderBeauty(crown, { width: 320, height: 320, azDeg: -35, elDeg: 4 });
    let [sum, n] = [0, 0];
    for (let i = 0; i < rgba.length; i += 4) {
      const luma =
        (0.2126 * (rgba[i] ?? 0) + 0.7152 * (rgba[i + 1] ?? 0) + 0.0722 * (rgba[i + 2] ?? 0)) / 255;
      // The sky behind it, its shadow on the ground.
      if (luma > 0.5) continue;
      sum += luma;
      n++;
    }
    return sum / n;
  };
  // Failure first: every needle clump of the far crown was a card in full light, and the tree paled as it went.
  it('the far needles are as dark as the near ones', () => {
    expect(light(2) / light(0)).toBeWithin(0.85, 1.1);
  }, 120_000);
});

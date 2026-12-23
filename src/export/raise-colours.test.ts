// The colours of a GLB with its sheet, as an engine multiplies them (colour-fixtures.ts), close up: they
// are the recipe's, whatever material a part is written with. From afar: raise-afar.test.ts.

import { afterAll, describe, expect, it } from 'bun:test';
import { type AssetDefinition, compile, defineAsset, type Mesh, type Vec3 } from '../core/index.ts';
import {
  builtinMaterialsOnly,
  cellRect,
  DEFAULT_SHEET,
  defineMaterial,
  NATURAL,
  type PaintedSheet,
  raisesFor,
  sheetFor,
  stripRect,
  stripRow,
} from '../material/index.ts';
import {
  card,
  type Level,
  layerOf,
  paintedLevel,
  sheetIn,
  shownBy,
  slab,
  steps,
  texelAt,
  times,
} from './colour-fixtures.ts';
import { toGlb } from './glb.ts';
import { toInstancedGlb } from './instancing.ts';
import { raisedMesh } from './raise-colours.ts';

afterAll(builtinMaterialsOnly());
const PITCH = defineMaterial({
  id: 'raise_pitch',
  kind: 'noise',
  roughness: 0.9,
  albedo: '#20180f',
  albedo2: '#4a3018',
});
const RED: Vec3 = [0.4, 0.05, 0.02];
const size = 512;

/** One part for every way a colour gets into a file. */
const everything = (over: Partial<AssetDefinition> = {}): AssetDefinition => ({
  name: 'swatches',
  kind: 'prop',
  budget: { triangles: [999, 999, 999] },
  paint: { team: { colour: RED, wear: true }, trim: [0.2, 0.3, 0.6] },
  variants: { night: { team: [0.05, 0.1, 0.4], trim: [0.1, 0.1, 0.1] } },
  finishes: { silk: { sheen: { colour: [0.2, 0.2, 0.2], roughness: 0.4 } } },
  glow: [{ parts: ['lamp'], strength: 2 }],
  build(ctx) {
    ctx.part('wall', slab(1, 'brick', [0.5, 0.2, 0.1]));
    ctx.part('road', slab(2, 'asphalt'));
    ctx.part('tyre', slab(3, 'rubber', [0.5, 0.6, 0.7]));
    ctx.part('own', slab(4, PITCH));
    ctx.part('pane', slab(5, 'ice', [0.7, 0.9, 1]), { surface: 'glass' });
    ctx.part('leaf', card(cellRect('foliage_broadleaf'), 6), { surface: 'cutout' });
    ctx.part('lamp', slab(7, 'oak'));
    ctx.part('gown', slab(8, 'leather'), { finish: 'silk' });
    // On a dark row: half its slot, and all of it.
    ctx.part('door', slab(9, 'moss', [0.2, 0.025, 0.01]), { paint: 'team' });
    ctx.part('hood', slab(10, 'copper', RED), { paint: 'team' });
    ctx.part('rail', slab(11, 'soil', [0.1, 0.15, 0.3]), { paint: 'trim' });
    // Rust under the paint: written in the plain material.
    ctx.part('rust', slab(12, 'iron_rust', [0.3, 0.3, 0.3]), { paint: 'team' });
  },
  ...over,
});

describe('a GLB with its sheet', () => {
  const c = compile(defineAsset(everything()));
  const sheet = sheetFor(c, { ...DEFAULT_SHEET, size });
  const painted = paintedLevel(sheet);
  const glb = toGlb(c, { sheet });
  const level = sheetIn(glb)[0] as Level;

  /** The recipe's colour of each layer, as a paint slot shows it. */
  const says = (night: boolean): Record<number, Vec3> => {
    const team: Vec3 = night ? [0.05, 0.1, 0.4] : RED;
    const trim: Vec3 = night ? [0.1, 0.1, 0.1] : [0.2, 0.3, 0.6];
    return {
      1: [0.5, 0.2, 0.1],
      3: [0.5, 0.6, 0.7],
      5: [0.7, 0.9, 1],
      9: times(team, [0.5, 0.5, 0.5]),
      10: team,
      11: times(trim, [0.5, 0.5, 0.5]),
      12: [0.3, 0.3, 0.3],
    };
  };

  for (const variant of [undefined, 'night'])
    it(`shows the recipe's colours close up${variant ? ', in another livery' : ''}, within a step of 255`, () => {
      const wrong: string[] = [];
      const seen = new Set<number>();
      for (const t of shownBy(glb, variant)) {
        const layer = layerOf(t);
        seen.add(layer);
        const is = times(texelAt(level, ...t.uv), t.colour);
        const was = times(texelAt(painted, ...t.uv), says(variant !== undefined)[layer] ?? NATURAL);
        const off = Math.max(...is.map((v, k) => Math.abs(steps(v) - steps(was[k] ?? 0))));
        if (off > 1) wrong.push(`layer ${layer} (${t.material}): ${off.toFixed(1)} steps`);
      }
      expect(seen.size).toBe(12);
      expect(wrong).toEqual([]);
    });

  it('has the same vertex colours whether the sheet is in it, beside it or to come', () => {
    const colours = (g: Uint8Array) => shownBy(g).map((t) => t.colour);
    const inside = colours(glb);
    expect(colours(toGlb(c))).toEqual(inside);
    expect(colours(toGlb(c, { sheet: { external: true } }))).toEqual(inside);
    expect(colours(toGlb(c, { sheet: sheetFor(c, { ...DEFAULT_SHEET, size: 1024 }) }))).toEqual(
      inside,
    );
  });

  it('without any sheet shows dark materials dark: they stand to one another as they do with it', () => {
    // Bare vertex colours said nothing of the material: a tyre was as white as a wall.
    const bright = (x: Vec3): number => (x[0] + x[1] + x[2]) / 3;
    const mean = (id: 'rubber' | 'brick'): number => {
      const r = stripRect(id);
      const at = [...Array(64)].flatMap((_, i) =>
        [0.2, 0.4, 0.6, 0.8].map((k) => texelAt(painted, (i + 0.5) / 64, r.v0 + (r.v1 - r.v0) * k)),
      );
      return at.reduce((s, t) => s + bright(t), 0) / at.length;
    };
    const bare = shownBy(toGlb(c));
    const shown = (layer: number, of: Vec3): number => {
      const t = bare.find((x) => layerOf(x) === layer);
      if (!t) throw new Error(`no layer ${layer}`);
      return bright(t.colour) / bright(of);
    };
    const [tyre, wall] = [shown(3, [0.5, 0.6, 0.7]), shown(1, [0.5, 0.2, 0.1])];
    const is = mean('rubber') / mean('brick');
    expect(is).toBeLessThan(0.2);
    expect(tyre / wall / is).toBeGreaterThan(0.5);
    expect(tyre / wall / is).toBeLessThan(2);
  });

  it('follows a sheet with a row of its own: in the file, and beside it when it is named', () => {
    const chalk = {
      kind: 'flat',
      scaleMetres: 1,
      roughness: 0.9,
      albedo: [0.9, 0.9, 0.9],
    } as const;
    const recipe = {
      ...DEFAULT_SHEET,
      size,
      strips: { ...DEFAULT_SHEET.strips, asphalt: chalk },
    } as const;
    const own: PaintedSheet = sheetFor(c, recipe);
    const road = (g: Uint8Array) => shownBy(g).find((t) => layerOf(t) === 2)?.colour;
    expect(road(toGlb(c, { sheet: own }))).toEqual([1, 1, 1]);
    expect(road(toGlb(c, { sheet: { external: true, painted: own } }))).toEqual([1, 1, 1]);
    expect(road(toGlb(c))?.[0]).toBeLessThan(0.3);
  });

  it('leaves a part alone whose UVs address a texture of its own', () => {
    const lod0 = { ...c, parts: c.parts.map((p) => ({ ...p, atlas: 'finish' as const })) };
    for (const keepParts of [false, true]) {
      const road = shownBy(toGlb(lod0, { sheet, keepParts })).filter((t) => layerOf(t) === 2);
      expect(road.length).toBe(12);
      expect(road.every((t) => t.colour.every((v) => v === 1))).toBe(true);
    }
  });

  it('gives an instanced scene the same colours', () => {
    const transforms = [{ at: [0, 0, 0] }, { at: [3, 0, 0] }] as const;
    const scene = {
      name: 'yard',
      base: slab(2, 'asphalt'),
      sets: [{ name: 'tyre', mesh: slab(4, PITCH), transforms }],
    };
    const by = raisesFor([PITCH]);
    const [road, own] = [2, 4].map((n) =>
      shownBy(toInstancedGlb(scene)).find((t) => layerOf(t) === n),
    );
    expect(road?.colour[1]).toBeCloseTo(by.at(stripRow('asphalt'))?.[1] ?? 0, 4);
    expect(own?.colour[1]).toBeCloseTo(by.at(stripRow(PITCH))?.[1] ?? 0, 4);
  });
});

describe('a mesh whose vertices lie between two rows', () => {
  const [low, high] = [stripRect('rubber'), stripRect('canvas')];
  /** Two cards on neighbour rows that share an edge: its two vertices are of both. */
  const folded: Mesh = {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 2, 0, 0, 2, 0]),
    normals: new Float32Array(18).map((_, i) => (i % 3 === 2 ? 1 : 0)),
    uvs: new Float32Array([0, low.v0, 1, low.v0, 1, low.v1, 0, low.v1, 1, high.v1, 0, high.v1]),
    colors: new Float32Array(18).fill(1),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5]),
    joints: new Uint16Array(24).map((_, i) => (i % 4 === 0 ? i / 4 : 0)),
    weights: new Float32Array(24).map((_, i) => (i % 4 === 0 ? 1 : 0)),
    morphs: [{ name: 'up', positions: new Float32Array(18).map((_, i) => i) }],
  };
  const by = raisesFor([]);

  it('writes those twice, with all they carry, and keeps every triangle where it is', () => {
    expect(high.v0).toBe(low.v1);
    const up = raisedMesh(folded, by);
    expect(up.positions.length / 3).toBe(8);
    expect(up.indices.length).toBe(folded.indices.length);
    for (const [i, v] of folded.indices.entries()) {
      const w = up.indices[i] ?? 0;
      const same = (
        a: ArrayLike<number> | undefined,
        b: ArrayLike<number> | undefined,
        n: number,
      ) =>
        expect(Array.from({ length: n }, (_, k) => a?.[w * n + k])).toEqual(
          Array.from({ length: n }, (_, k) => b?.[v * n + k]),
        );
      same(up.positions, folded.positions, 3);
      same(up.normals, folded.normals, 3);
      same(up.uvs, folded.uvs, 2);
      same(up.joints, folded.joints, 4);
      same(up.weights, folded.weights, 4);
      same(up.morphs?.[0]?.positions, folded.morphs?.[0]?.positions, 3);
      const raise = by.at(stripRow(i < 6 ? 'rubber' : 'canvas'));
      expect(up.colors[w * 3 + 2]).toBeCloseTo(raise?.[2] ?? 0, 5);
    }
  });

  it('is the very mesh it was where no row is raised', () => {
    const light = slab(1, 'brick');
    expect(raisedMesh(light, by)).toBe(light);
  });
});

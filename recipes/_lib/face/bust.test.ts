// The bust's skin zones follow the character: a shaven beard's cut-hair dots (the stubble strip)
// thin out with `wear.stubble.amount`, and none at 0 (D531: the strip took the beard's region
// only, so amount 0 still drew dark dots the paint had turned off). Its skin reads the pore
// strips at an even texel density at every LOD (D550).

import { beforeAll, describe, expect, it } from 'bun:test';
import {
  defineAsset,
  type Lod,
  type Mesh,
  MeshBuilder,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { CHARACTERS } from '../../face_demo/characters.ts';
import { builtUntil } from '../bust/built-until.ts';
import { WOOL } from '../bust/cloth-strips.ts';
import { buildFaceBust, type FaceBust, PLINTH_TOP } from './bust.ts';
import { bared } from './bust-skin.ts';
import {
  onFineStrip,
  SKIN_CLEAR,
  SKIN_FINE,
  SKIN_FRECKLED,
  SKIN_MATTE,
  SKIN_OILY,
  SKIN_ROW,
  SKIN_STRIP,
  SKIN_STUBBLE,
  SKIN_WET,
  skinFinish,
} from './skin-strip.ts';
import { directionJumps, texelSpread } from './texel-spread.ts';

/** The bust `b`'s parts at `lod`, as its build emits them. */
function partsOf(b: FaceBust, name: string, lod: Lod, names: readonly string[]): Mesh[] {
  const asset = defineAsset({
    name,
    kind: 'character',
    budget: { triangles: [80000, 16500, 4400] },
    finishes: { cornea: { clearcoat: 1 }, skin: skinFinish('#8c7b72') },
    build: (ctx) => buildFaceBust(ctx, b),
  });
  const got = builtUntil(asset, lod, names);
  return names.flatMap((n) => got.get(n) ?? []);
}

/** The bust `b`'s part (its skin) at `lod`. */
function skinOf(b: FaceBust, name: string, lod: Lod, part = 'skin'): Mesh {
  const [mesh] = partsOf(b, name, lod, [part]);
  if (!mesh) throw new Error(`no part ${part}`);
  return mesh;
}

/** Triangles of the human bust's skin on the stubble strip, at stubble `amount` (LOD 1). */
function stubbleTriangles(amount: number): number {
  const human = CHARACTERS.human;
  const wear = human.character.wear;
  if (!wear?.stubble) throw new Error('the human fixture lost its stubble');
  const b: FaceBust = {
    ...human,
    character: { ...human.character, wear: { ...wear, stubble: { ...wear.stubble, amount } } },
  };
  const skin = skinOf(b, `stubble_${Math.round(amount * 10)}`, 1);
  const r = stripRect(SKIN_STUBBLE);
  let n = 0;
  for (let t = 0; t < skin.indices.length; t += 3) {
    const v = skin.indices[t] ?? 0;
    const y = skin.uvs[v * 2 + 1] ?? 0;
    if (y >= Math.min(r.v0, r.v1) && y <= Math.max(r.v0, r.v1)) n++;
  }
  return n;
}

describe('face bust stubble', () => {
  it('draws no cut hairs at amount 0 and fewer at a light amount', () => {
    const full = stubbleTriangles(1);
    const light = stubbleTriangles(0.4);
    expect(full).toBeGreaterThan(50);
    expect(stubbleTriangles(0)).toBe(0);
    expect(light).toBeGreaterThan(0.2 * full);
    expect(light).toBeLessThan(0.6 * full);
  }, 120_000);
});

describe('face bust skin texels', () => {
  // The pore strips have no direction: all 13 planes, true scale within their tilt.
  const PORES = [SKIN_STRIP, SKIN_OILY, SKIN_MATTE, SKIN_CLEAR, SKIN_FRECKLED, SKIN_STUBBLE];
  // The lids' fine lines and the lips' run one way: level planes only (D562), a wider tilt.
  const LINES = [SKIN_FINE, SKIN_WET];
  let near: ReturnType<typeof skinOf>;
  beforeAll(() => {
    near = skinOf(CHARACTERS.human, 'texels_1', 1);
  }, 600_000);
  it('fails on smeared or stretched pores (D550): even texel density at the near and far LOD', () => {
    // LOD1's 1 cm triangles: true scale within the projection planes' tilt everywhere.
    const pores = texelSpread(near, PORES, SKIN_ROW);
    expect(pores.p95).toBeLessThan(1.15);
    expect(pores.worst).toBeLessThan(1.25);
    const lines = texelSpread(near, LINES, SKIN_ROW);
    expect(lines.p95).toBeLessThan(1.45);
    expect(lines.smear).toBeLessThan(1.45);
    // LOD2's triangles outgrow the 16 mm row: they may read the pores larger, never smeared.
    const far = texelSpread(
      skinOf(CHARACTERS.human, 'texels_2', 2),
      [...PORES, ...LINES],
      SKIN_ROW,
    );
    expect(far.smear).toBeLessThan(1.15);
  });

  it('fails on a knit broken into patches (D562): the tunic weave keeps its direction', () => {
    // Share of the tunic's edge length where the wool's V direction turns more than 20° (its creases
    // and hems). The 13 projection planes of the pore strips, chosen per triangle, double it:
    // hard-edged triangles of rib running another way.
    const clothes = skinOf(CHARACTERS.human, 'weave_0', 0, 'clothes');
    expect(directionJumps(onFineStrip(clothes, SKIN_STRIP, 1), [SKIN_STRIP], 20)).toBeGreaterThan(
      0.1,
    );
    const turned = directionJumps(clothes, [WOOL], 20);
    expect(turned).toBeGreaterThan(0);
    expect(turned).toBeLessThan(0.06);
  });
});

describe('face bust skin under the clothes', () => {
  it('fails on a hole in a slit: a triangle it runs through is kept, though all its corners are covered', () => {
    // A flat chest seen from the front, y across and z up; the neckline is a V 2 cm wide and 8 deep.
    const flat = {
      locate: (p: Vec3) => ({ a: p[1], t: -p[2], out: p[0] }),
      length: () => 1,
    };
    const slit = { shows: (y: number) => 0.08 * Math.max(0, 1 - Math.abs(y) / 0.01) - 0.03 };
    const b = new MeshBuilder();
    const tri = (...pts: [number, number][]): void => {
      const [i = 0, j = 0, k = 0] = pts.map(([y, z]) =>
        b.vertex({ p: [0, y, z], n: [1, 0, 0], uv: [0, 0], color: [1, 1, 1] }),
      );
      b.tri(i, j, k);
    };
    tri([-0.02, 0.01], [0.02, 0.01], [0, -0.09]); // across the V
    tri([-0.09, 0.01], [-0.05, 0.01], [-0.07, -0.09]); // beside it, under the cloth
    const kept = bared(b.build(), flat, slit);
    expect(kept.indices.length / 3).toBe(1);
    expect(Math.max(...kept.positions)).toBeCloseTo(0.02, 6);
    // Off the middle and narrower, it runs past any few points looked at.
    const cut = (at: number, wide: number) => ({
      shows: (y: number) => 0.08 * Math.max(0, 1 - Math.abs(y - at) / (wide / 2)) - 0.03,
    });
    for (const [at, wide] of [
      [0.012, 0.01],
      [0.014, 0.008],
      [-0.017, 0.004],
    ] as const)
      expect([at, bared(b.build(), flat, cut(at, wide)).indices.length / 3]).toEqual([at, 1]);
  });
});

describe('face bust socle', () => {
  it('fails on a chest hung off the front of its socle: the cap carries the foot of the clothes', () => {
    /** x- or y-range of a part's vertices between two heights. */
    const span = (m: Mesh, k: 0 | 1, lo: number, hi: number): [number, number] => {
      const x: number[] = [];
      for (let i = 0; i < m.positions.length; i += 3) {
        const z = m.positions[i + 2] ?? 0;
        if (z > lo && z < hi) x.push(m.positions[i + k] ?? 0);
      }
      return [Math.min(...x), Math.max(...x)];
    };
    for (const [name, b] of Object.entries(CHARACTERS)) {
      const [plinth, clothes] = partsOf(b, `socle_${name}`, 2, ['plinth', 'clothes']);
      if (!plinth || !clothes) throw new Error(`${name} has no socle or no clothes`);
      for (const k of [0, 1] as const) {
        const cap = span(plinth, k, PLINTH_TOP - 0.001, 1);
        const foot = span(clothes, k, 0, PLINTH_TOP + 0.004);
        // (Clothes that float above the cap have no foot, and a span of nothing fits anywhere.)
        const wide = [foot[1] - foot[0] > 0.05, cap[1] - cap[0] > 0.05];
        expect([name, k, ...wide]).toEqual([name, k, true, true]);
        expect([name, k, foot[0] > cap[0], foot[1] < cap[1]]).toEqual([name, k, true, true]);
      }
    }
  }, 600_000);
});

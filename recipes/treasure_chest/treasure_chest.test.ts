// The chest as a moving thing: at every key of the compiled `open` clip the lid and hasps clear the
// box, its iron and its lock, the hasps are off their staples before the lid lifts, and the nodes the
// engine binds to exist at every LOD. QA only sees rest poses for clips, so the motion is proven here.

import { describe, expect, it } from 'bun:test';
import {
  backViews,
  box,
  type Clip,
  type CompiledAsset,
  defineAsset,
  dmath,
  inspect,
  type Mesh,
  merge,
  place,
  type Vec3,
} from '@developerz.ai/ts23d';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { assertQaPass, compiled } from '@developerz.ai/ts23d/testing';
import { backsSeen } from '../_lib/backs.ts';
import { OPEN_DEG } from './open-clip.ts';
import { BACK_STRAPS, BODY, HASPS, HINGE } from './plan.ts';
import { treasure_chest, treasure_chest_open } from './treasure_chest.ts';

const HASP_NAMES = ['hasp_l', 'hasp_c', 'hasp_r', 'hasp_lock'];
const meshOf = (a: CompiledAsset, name: string): Mesh => {
  const m = a.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no mesh '${name}'`);
  return m;
};
const at = (a: CompiledAsset, name: string): Vec3 =>
  a.parts.find((p) => p.name === name)?.at ?? [0, 0, 0];

const clipOf = (a: CompiledAsset, name: string): Clip => {
  const clip = a.clips?.find((c) => c.name === name);
  if (!clip) throw new Error(`no clip '${name}'`);
  return clip;
};
/** Radians the clip has turned `part` about −Y at each of its keys. */
function anglesOf(clip: Clip, part: string): number[] {
  const track = clip.tracks.find((t) => 'part' in t && t.part === part);
  if (!track) throw new Error(`clip '${clip.name}' does not move '${part}'`);
  return Array.from(track.times, (_, i) => {
    const [, y = 0, , w = 1] = track.values.subarray(i * 4, i * 4 + 4);
    return 2 * dmath.atan2(-y, w);
  });
}
const DEG = 180 / Math.PI;

interface Key {
  readonly lid: number;
  readonly q: ReturnType<typeof inspect>;
}

let keys: readonly Key[] | undefined;
/** The closed chest at LOD1 as the compiled clip turns it, key by key; posed once for every test. */
const opening = (): readonly Key[] => {
  keys ??= pose(compiled(treasure_chest, 1));
  return keys;
};

function pose(chest: CompiledAsset): Key[] {
  const clip = clipOf(chest, 'open');
  const hasps = HASP_NAMES.map((name) => ({ name, angles: anglesOf(clip, name) }));
  return anglesOf(clip, 'lid').map((angle, i) => {
    const asset = defineAsset({
      name: 'posed',
      kind: 'prop',
      budget: { triangles: [99999, 99999, 99999] },
      build(ctx) {
        for (const fixed of ['box', 'straps', 'lock_plate']) ctx.part(fixed, meshOf(chest, fixed));
        const turn = (m: Mesh): Mesh => place(m, { pitch: -angle, at: HINGE });
        for (const part of ['lid_plank', 'lid_straps']) ctx.part(part, turn(meshOf(chest, part)));
        for (const { name, angles } of hasps) {
          const hung = place(meshOf(chest, `${name}_iron`), {
            pitch: -(angles[i] ?? 0),
            at: at(chest, name),
          });
          ctx.part(name, turn(hung));
        }
      },
    });
    return { lid: angle, q: inspect(compiled(asset, 0)) };
  });
}

/** Stretches of Y that the barrels round the lid's hinge line cover: their faces lie on `radius`. */
function barrels(m: Mesh, radius: number): (readonly [number, number])[] {
  const on = (i: number): boolean => {
    const [x = 0, , z = 0] = m.positions.subarray(i * 3, i * 3 + 3);
    return Math.abs(dmath.hypot(x - HINGE[0], z - HINGE[2]) - radius) < 1e-5;
  };
  return Array.from({ length: m.indices.length / 3 }, (_, t) => [
    ...m.indices.subarray(t * 3, t * 3 + 3),
  ])
    .filter((ids) => ids.every(on))
    .map((ids) => ids.map((i) => m.positions[i * 3 + 1] ?? 0))
    .map((ys) => [Math.min(...ys), Math.max(...ys)] as const)
    .filter(([from, to]) => to - from > 1e-5);
}

describe('treasure_chest', () => {
  it('passes QA at every LOD, closed and open', () => {
    assertQaPass(treasure_chest);
    assertQaPass(treasure_chest_open);
  }, 120_000);

  it('opens without anything passing through the box, its iron or its lock', () => {
    const deepest = new Map<string, number>();
    for (const { q } of opening()) {
      for (const moving of ['lid_plank', 'lid_straps', ...HASP_NAMES])
        for (const fixed of ['box', 'straps', 'lock_plate']) {
          const pair = `${moving} in ${fixed}`;
          deepest.set(pair, Math.max(deepest.get(pair) ?? 0, q.penetration(moving, fixed).depth));
        }
    }
    expect(opening().length).toBe(55);
    // At the hinge line the ends of both straps wrap one pin, 3 mm thick: they turn through each other.
    const allowed = (pair: string): number => (pair === 'lid_straps in straps' ? 0.003 : 0.0015);
    expect([...deepest].filter(([pair, depth]) => depth > allowed(pair))).toEqual([]);
  }, 120_000);

  it('swings the hasps off their staples before the lid lifts', () => {
    for (const { lid, q } of opening()) {
      if (lid * DEG < 0.1) continue;
      const staples = q.mesh('straps')?.positions ?? new Float32Array();
      for (const { name, y, staple } of HASPS) {
        const near = (p: Float32Array, i: number): boolean =>
          Math.abs((p[i + 1] ?? 9) - y) < 0.012 && Math.abs((p[i + 2] ?? 9) - staple) < 0.02;
        let tip = 0;
        for (let i = 0; i < staples.length; i += 3)
          if (near(staples, i)) tip = Math.max(tip, staples[i] ?? 0);
        const hasp = q.mesh(name)?.positions ?? new Float32Array();
        let reach = 1;
        for (let i = 0; i < hasp.length; i += 3)
          if (near(hasp, i)) reach = Math.min(reach, hasp[i] ?? 0);
        expect(tip).toBeWithin(BODY.front + 0.02, BODY.front + 0.03);
        expect(reach).toBeGreaterThan(tip);
      }
    }
  }, 120_000);

  it('stands open past upright, and comes back to exactly where it started', () => {
    const chest = compiled(treasure_chest, 2);
    const [open, close] = [clipOf(chest, 'open'), clipOf(chest, 'close')];
    for (const part of ['lid', ...HASP_NAMES]) {
      const [up, down] = [anglesOf(open, part), anglesOf(close, part)];
      expect(up[0]).toBeCloseTo(0, 6);
      expect(down[0]).toBeCloseTo(up.at(-1) ?? 9, 6);
      expect(down.at(-1)).toBeCloseTo(0, 6);
    }
    const lid = anglesOf(open, 'lid').map((a) => a * DEG);
    expect(lid.at(-1)).toBeCloseTo(OPEN_DEG, 0);
    // The straps bind at OPEN_DEG: it knocks against that stop and never goes past it.
    expect(Math.max(...lid)).toBeLessThan(OPEN_DEG + 1e-3);
  });

  it('keeps every node the engine binds to at every LOD', () => {
    const want = ['lid', ...HASP_NAMES, 'till_lid', 'loot', 'interact', 'padlock_c', 'carry_l'];
    for (const lod of [0, 1, 2] as const) {
      const names = compiled(treasure_chest, lod).parts.map((p) => p.name);
      expect(want.filter((n) => !names.includes(n))).toEqual([]);
    }
  });

  it('hangs every ring in an eye at every LOD', () => {
    for (const lod of [0, 1, 2] as const) {
      const q = inspect(compiled(treasure_chest, lod));
      for (const ring of ['ring_l_0', 'ring_l_1', 'ring_r_0', 'ring_r_1']) {
        // The strap behind it ends 3.4 mm short of the ring: only an eye comes nearer.
        const near = q.distance(`${ring}_iron`, 'straps') < 0.0025;
        expect({ ring, lod, near }).toEqual({ ring, lod, near: true });
      }
    }
  });

  it('splits every hinge barrel: no knuckle turns inside another', () => {
    for (const lod of [0, 1] as const) {
      const q = inspect(compiled(treasure_chest, lod));
      for (const hasp of HASP_NAMES)
        expect(q.penetration(`${hasp}_iron`, 'lid_straps').depth).toBeLessThan(0.0015);
      // The lid's own hinge: seven middle knuckles, each between two that stay with the box.
      const turning = barrels(q.mesh('lid_straps') ?? merge([]), 0.0052);
      const fixed = barrels(q.mesh('straps') ?? merge([]), 0.0052);
      expect(new Set(turning.map(([from]) => from)).size).toBe(BACK_STRAPS.length);
      expect(new Set(fixed.map(([from]) => from)).size).toBe(2 * BACK_STRAPS.length);
      const inside = turning.filter(([a, b]) => fixed.some(([c, d]) => a < d && c < b));
      expect(inside).toEqual([]);
    }
  });

  it('is hollow: a 30 × 24 × 24 cm hoard fits inside without touching wood', () => {
    const chest = compiled(treasure_chest, 0);
    const filled = defineAsset({
      name: 'filled',
      kind: 'prop',
      budget: { triangles: [99999, 99999, 99999] },
      build(ctx) {
        ctx.part('box', meshOf(chest, 'box'));
        ctx.part('hoard', box({ size: [0.24, 0.3, 0.24], at: [0, 0.05, 0.06], color: [1, 1, 1] }));
      },
    });
    const q = inspect(compiled(filled, 0));
    expect(q.distance('hoard', 'box')).toBeGreaterThan(0.02);
    expect(q.penetration('hoard', 'box').depth).toBe(0);
  });
});

describe('the open chest from far', () => {
  it('has a back on every hasp thrown over the lid, and no strap end past the floor', () => {
    const far = compiled(treasure_chest_open, 2);
    for (const v of backViews(far)) expect([v.view, v.share < 0.003]).toEqual([v.view, true]);
    const seen = backsSeen(far, 0.002);
    for (const [part, area] of seen)
      if (/^hasp|^straps$/.test(part)) expect([part, area < 0.0002]).toEqual([part, true]);
    const foot = (part: string): number =>
      Math.min(...meshOf(far, part).positions.filter((_, i) => i % 3 === 2));
    expect(foot('straps')).toBeGreaterThan(foot('box'));
  }, 120_000);
});

describe('colour across LODs', () => {
  it('keeps the tone of its oak: LOD1 had none of the black the straps weep into it', () => {
    // 2.5 from LOD0 without it.
    for (const { lod, apart } of lodColour(
      ([0, 1, 2] as const).map((l) => compiled(treasure_chest, l)),
    ))
      expect({ lod, near: apart < 1.8 }).toEqual({ lod, near: true });
  });
});

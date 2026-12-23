// What `defineCreature` does when it is called, and what it leaves for the compile.

import { describe, expect, it } from 'bun:test';
import { type CompiledAsset, compile } from '../core/index.ts';
import { runQa } from '../qa/index.ts';
import { defineCreature } from './creature.ts';
import type { CreatureSpec } from './creature-spec.ts';

const WOLF: CreatureSpec = {
  skeleton: 'quadruped',
  family: 'canid',
  mass: 40,
  length: 1.15,
  height: 0.8,
  colours: {
    coat: [0.4, 0.35, 0.3],
    nose: [0.02, 0.02, 0.02],
    iris: [0.6, 0.4, 0.1],
    keratin: [0.1, 0.09, 0.08],
  },
};

describe('defineCreature', () => {
  it('refuses an impossible animal when it is defined, not when it compiles', () => {
    expect(() => defineCreature({ name: 'no_mass', spec: { ...WOLF, mass: -3 } })).toThrow(
      /T3D_RECIPE_INVALID.*mass is -3/,
    );
  });

  it('a fish swims: a big one is not a floating part, unless its author stands it on the ground', () => {
    const { family: _, ...rest } = WOLF;
    // A tuna: 3.6 cm of air under it, where the 0.45 m test fish has millimetres.
    const spec: CreatureSpec = { ...rest, skeleton: 'fish', mass: 180, length: 2.2, height: 0.55 };
    const tuna = defineCreature({ name: 'tuna', spec });
    expect(tuna.medium).toBe('water');
    expect(tuna.art?.grounded).toBe(false);
    expect(runQa(compile(tuna, { lod: 2 })).map((f) => f.message)).toEqual([]);
    expect(defineCreature({ name: 'stuffed', spec, medium: 'ground' }).medium).toBe('ground');
    expect(defineCreature({ name: 'wolf', spec: WOLF }).medium).toBeUndefined();
    expect(defineCreature({ name: 'wolf', spec: WOLF }).art?.grounded).toBe(true);
  });

  it('paint: false is the same animal unpainted: every part, vertex, triangle and weight', () => {
    // (Marks on, so there is a pattern to leave out as well as a tone.)
    const spec: CreatureSpec = { ...WOLF, pattern: { kind: 'stripes', scale: 0.08 } };
    const build = (paint: boolean): CompiledAsset =>
      compile(defineCreature({ name: 'wolf', spec, options: { paint } }), { lod: 1 });
    const [full, bare] = [build(true), build(false)];
    const form = (c: CompiledAsset) =>
      c.parts.map((p) => ({
        name: p.name,
        positions: p.mesh?.positions,
        normals: p.mesh?.normals,
        indices: p.mesh?.indices,
        joints: p.mesh?.joints,
        weights: p.mesh?.weights,
      }));
    expect(form(bare)).toEqual(form(full));
    expect(bare.clips).toEqual(full.clips ?? []);
    expect(bare.creases).toEqual(full.creases ?? []);
    const colours = (c: CompiledAsset) => c.parts.find((p) => p.name === 'body')?.mesh?.colors;
    expect(colours(bare)).not.toEqual(colours(full));
    // Far off the lower legs are tubes with their own paint: flat as well.
    const far = compile(defineCreature({ name: 'wolf', spec, options: { paint: false } }), {
      lod: 2,
    });
    const shades = (c: Float32Array = new Float32Array()): Set<string> =>
      new Set(Array.from({ length: c.length / 3 }, (_, i) => c.slice(i * 3, i * 3 + 3).join()));
    const coat = Float32Array.from(spec.colours.coat).join();
    expect(shades(colours(far)).has(coat)).toBe(true);
    expect(shades(colours(far)).size).toBeLessThanOrEqual(3); // the coat, and what the sculpt colours
  }, 300_000);

  it('keeps the animal it was given: a spec changed afterwards changes nothing', () => {
    const spec = structuredClone(WOLF) as { -readonly [K in keyof CreatureSpec]: CreatureSpec[K] };
    const wolf = defineCreature({ name: 'wolf', spec });
    const before = compile(wolf, { lod: 2 });
    spec.mass = -3;
    spec.height *= 2;
    expect(compile(wolf, { lod: 2 }).parts).toEqual(before.parts);
  });
});

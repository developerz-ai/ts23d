// A coat covers its hide by the area of its cards, and a card is only as wide as its hair is long.
// Failure first: a card for the trunk's hair on the short hair of a wrist is a chip, and the animal's
// own box used to throw away every card on the widest part of its shoulders.

import { describe, expect, it } from 'bun:test';
import {
  CREATURE_MATERIALS,
  defineMaterial,
  dmath,
  type Mesh,
  type Vec3,
} from '@developerz.ai/ts23d';
import { boxed, withinBox } from './wild-box.ts';
import { CARD_ASPECT, type CoatOptions, coatLayers, fitted } from './wild-coat.ts';
import { type GroomLayer, joinSkinned } from './wild-parts.ts';

const UP: Vec3 = [0, 0, 1];
const WRIST: Vec3 = [0, 0, 0.1];
const FLANK: Vec3 = [0, 0, 0.6];
/** 1 cm of hair at the wrist, 4 cm on the flank, one card width for both. */
const LAYER: GroomLayer = {
  name: 'coat',
  density: () => 3000,
  length: (p) => (p[2] < 0.3 ? 0.012 : 0.04),
  width: 0.017,
  cells: [],
};

/** Cards per m² × their width: what the layers cover at a point, whatever the hair's length. */
const woven = (zs: readonly GroomLayer[], p: Vec3): number =>
  zs.reduce((s, z) => s + z.density(p, UP) * z.width, 0);
const widest = (zs: readonly GroomLayer[], p: Vec3): number =>
  Math.max(0, ...zs.filter((z) => z.density(p, UP) > 0).map((z) => z.width));

describe('fitted: cards cut to their hair', () => {
  it('splits the cards of short hair, and covers as much with them', () => {
    // The layer as it stands: wider than its wrist hair is long.
    expect(widest([LAYER], WRIST)).toBeGreaterThan(0.012);
    const zs = fitted(LAYER);
    expect(widest(zs, WRIST)).toBeCloseTo(LAYER.width / 2, 9);
    expect(widest(zs, FLANK)).toBe(LAYER.width);
    expect(widest(zs, FLANK)).toBeLessThanOrEqual(0.04 * CARD_ASPECT);
    for (const p of [WRIST, FLANK]) expect(woven(zs, p)).toBeCloseTo(woven([LAYER], p), 9);
    // Each point grows one of the two, never both.
    for (const p of [WRIST, FLANK]) expect(zs.filter((z) => z.density(p, UP) > 0).length).toBe(1);
  });

  it('roots short hair shallow enough to stand on the skin', () => {
    // Over the skin at its tip: the hair's length up its lift, less how deep it is rooted. At the coat's
    // own depth the wrist's hair stood 0.9 mm clear, and what one saw of the leg was painted hide.
    const tip = (z: GroomLayer): number => 0.012 * dmath.sin(z.lift ?? 0) - (z.sink ?? 0);
    const coat: GroomLayer = { ...LAYER, lift: 0.24, sink: 0.002 };
    expect(tip(coat)).toBeLessThan(0.001);
    const short = fitted(coat).find((z) => z.density(WRIST, UP) > 0);
    expect(short && tip(short)).toBeGreaterThan(0.0025);
    // The long hair of the trunk keeps the depth it was given.
    expect(fitted(coat).find((z) => z.density(FLANK, UP) > 0)?.sink).toBe(0.002);
  });

  it('a farther LOD widens the cards without turning them into more', () => {
    const count = (zs: readonly GroomLayer[]): number =>
      zs.reduce((s, z) => s + z.density(FLANK, UP), 0);
    const far = fitted(LAYER, 1.3);
    expect(count(far)).toBe(count(fitted(LAYER)));
    expect(widest(far, FLANK)).toBeCloseTo(LAYER.width * 1.3, 9);
  });
});

describe('coatLayers: one coat at every LOD', () => {
  defineMaterial(CREATURE_MATERIALS.fur_clumps);
  /** The same coat in cards of two quads, and in twice as many of one. */
  const two: CoatOptions = { density: 8000, length: 0.02, width: 0.01, where: () => 1 };
  const one: CoatOptions = { ...two, density: 16000, segments: 1 };

  it('LOD1 grows no more of it because LOD0 pays for its cards by the quad', () => {
    expect(woven(coatLayers(0, one), FLANK)).toBeCloseTo(2 * woven(coatLayers(0, two), FLANK), 9);
    // A share of the doubled number gave the fox a heavier far coat than the wolf's, and the set its
    // odd one out (bestiary, texel density: most of its area was cards).
    expect(woven(coatLayers(1, one), FLANK)).toBeCloseTo(woven(coatLayers(1, two), FLANK), 9);
  });
});

describe('boxed: the coat inside the animal’s width', () => {
  /** One card: rooted at y, its tip `out` further from the midline and `up` higher. */
  const card = (y: number, out: number, up = 0): Mesh => ({
    positions: new Float32Array([0, y, 0.5, 0.01, y, 0.5, 0.005, y + out, 0.5 + up]),
    normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
    uvs: new Float32Array(6),
    colors: new Float32Array(9).fill(1),
    indices: new Uint32Array([0, 1, 2]),
  });

  it('presses a hair that leans out of the shoulder flat; dropped, the shoulder was bald', () => {
    // Skin at 23 cm, the box at 23.2: every card there leans out of it by a few millimetres.
    const hair = card(0.23, 0.006);
    expect(withinBox(hair, { y: 0.232 }).indices.length).toBe(0);
    const kept = boxed(hair, { y: 0.232 });
    expect(kept.indices.length).toBe(3);
    expect(kept.positions[7]).toBeCloseTo(0.232, 4);
    // Inside it as stored, in 32 bits.
    expect(boxed(card(0.147, 0.006), { y: 0.148 }).positions[7]).toBeLessThanOrEqual(0.148);
    expect(boxed(card(-0.23, -0.006), { y: 0.232 }).positions[7]).toBeCloseTo(-0.232, 4);
  });

  it('drops a card pressed into a line: all of it past the side, it has no area left', () => {
    /** Areas of a mesh's triangles, m². */
    const areas = (m: Mesh): number[] =>
      Array.from({ length: m.indices.length / 3 }, (_, t) => {
        const [a, b, c] = [0, 1, 2].map((k) => {
          const i = (m.indices[t * 3 + k] ?? 0) * 3;
          return m.positions.slice(i, i + 3);
        }) as [Float32Array, Float32Array, Float32Array];
        const [u, v] = [b, c].map((q) => q.map((x, k) => x - (a[k] ?? 0)));
        const side = (i: number, j: number): number =>
          (u?.[i] ?? 0) * (v?.[j] ?? 0) - (u?.[j] ?? 0) * (v?.[i] ?? 0);
        return dmath.hypot(side(1, 2), side(2, 0), side(0, 1)) / 2;
      });
    // Lying level, its three corners pressed onto the side differ in x alone; one that stands up as
    // well keeps its face. Beside a card that stays, only that one is left, still whole.
    const level = card(0.233, 0.006);
    expect(boxed(level, { y: 0.232 }).indices.length).toBe(0);
    const both = joinSkinned(joinSkinned(level, card(0.23, 0.006)), card(0.233, 0.006, 0.01));
    const kept = boxed(both, { y: 0.232 });
    expect(kept.indices.length).toBe(6);
    expect(kept.positions.length).toBe(18);
    expect(Math.min(...areas(kept))).toBeGreaterThan(1e-6);
  });

  it('still drops a lock that stands over the top', () => {
    expect(boxed(card(0, 0, 0.6), { y: 0.232, z: 1 }).indices.length).toBe(0);
    expect(boxed(card(0, 0, 0.1), { y: 0.232, z: 1 }).indices.length).toBe(3);
  });
});

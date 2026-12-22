// Seeded, forkable PRNG (mulberry32). The only entropy a recipe may read: same seed, same bytes.

import { Ts23dError } from './errors.ts';

export interface Rng {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform in [min, max). */
  range(min: number, max: number): number;
  /**
   * A whole number from min to max, both included: `int(1, 6)` is a die. Fractional bounds are
   * rounded inwards. `int(0, -1)` gives 0, so `list[rng.int(0, list.length - 1)]` of an empty list
   * is undefined; bounds further apart the wrong way round throw.
   */
  int(min: number, maxInclusive: number): number;
  /** One item, each as likely; throws on an empty list. */
  pick<T>(items: readonly T[]): T;
  /**
   * An independent stream keyed by name, so adding a draw in one part never shifts another. The
   * same name gives the same stream every time. Start the name with a word (`leaf_3`, not `3`):
   * streams of two seeds can meet on names that differ in their first character only.
   */
  fork(name: string): Rng;
  /** A colour varied by ±amount per channel (relative): ten bales, ten slightly different straws. */
  jitter(color: readonly [number, number, number], amount: number): [number, number, number];
}

/** Throws T3D_RECIPE_INVALID unless `seed` is a finite integer (`where` names the option). */
export function checkSeed(seed: number, where: string): void {
  if (!Number.isInteger(seed))
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `${where} ${seed} is not a finite integer`,
      fix: 'use an integer seed, e.g. seed: 7 — fractions all collapse to the same stream',
    });
}

/** A child seed derived from `seed` and a name: what `fork(name)` seeds its stream with. */
export function forkSeed(seed: number, name: string): number {
  let h = seed ^ 0x9e3779b9;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

export function createRng(seed: number): Rng {
  checkSeed(seed, 'rng seed');
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const bounds = (call: string, min: number, max: number): never => {
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `rng.${call}(${min}, ${max}) needs two finite bounds${call === 'int' ? ', low first' : ''}`,
      fix: `give both: rng.${call}(1, 6)`,
    });
  };
  return {
    next,
    range: (min, max) => {
      const v = min + (max - min) * next();
      return Number.isFinite(v) ? v : bounds('range', min, max);
    },
    int: (min, max) => {
      // The whole numbers inside the bounds; one less than none is the empty range.
      const [lo, count] = [Math.ceil(min), Math.floor(max) - Math.ceil(min) + 1];
      return Number.isFinite(lo) && Number.isFinite(count) && count >= 0
        ? lo + Math.floor(next() * count)
        : bounds('int', min, max);
    },
    pick: <T>(items: readonly T[]): T => {
      const item = items[Math.floor(next() * items.length)];
      if (item === undefined)
        throw new Ts23dError('T3D_RECIPE_INVALID', {
          cause: 'rng.pick() from an empty list',
          fix: 'pass at least one item, or guard the call when the list can be empty',
        });
      return item;
    },
    fork: (name) => createRng(forkSeed(seed, name)),
    jitter: (c, amount) => {
      const k = 1 + (next() * 2 - 1) * amount;
      return [
        c[0] * k * (1 + (next() - 0.5) * amount * 0.4),
        c[1] * k,
        c[2] * k * (1 + (next() - 0.5) * amount * 0.4),
      ];
    },
  };
}

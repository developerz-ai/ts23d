// How the set has aged, in vertex colour: street dust settling on top faces, a paler splash zone
// fading up from the pavement, rust where water stands or runs, and bare iron where the recipe says
// that hands, shoes or a wrench have been. Black enamel does not darken with dirt, it greys, so
// everything here mixes toward another colour instead of multiplying down.

import { hex, type Mesh, type Rng, type Vec3, valueNoise } from '@developerz.ai/ts23d';

const DUST = hex('#8b8375');
const SPLASH = hex('#6f675a');
const RUST = hex('#5e3a26');
/** A stain of rust where water stands or runs: thinner and lighter than rust in place. */
const STAIN = hex('#7d4a2a');
/** Iron handled every day: the paint is gone, and hands or a wrench keep the rust off. */
const BARE = hex('#8d8379');

/** How much of something a point has, 0..1; the wearer breaks it up. */
export type Where = (p: Vec3, n: Vec3) => number;

export interface WearOptions {
  /** Dust on faces that look up, 0..1. */
  readonly dust?: number;
  /** Height of the splash zone, metres, and its strength at the ground, 0..1. */
  readonly splash?: number;
  readonly splashStrength?: number;
  /** Rust breaking through, 0..1, below `rustTop` metres (patchy, thinning upward). */
  readonly rust?: number;
  readonly rustTop?: number;
  /** Where water from a joint or a bolt leaves rust. */
  readonly stain?: Where;
  /** Where shoes, hands or a wrench have worn the paint through. */
  readonly bare?: Where;
}

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const ease = (v: number): number => clamp(v) * clamp(v) * (3 - 2 * clamp(v));

export function wearer(rng: Rng): (m: Mesh, o: WearOptions) => Mesh {
  const noise = valueNoise(rng, { scale: 0.09, octaves: 3 });
  return (m, o) => {
    const colors = new Float32Array(m.colors);
    for (let i = 0; i < m.positions.length / 3; i++) {
      const p: Vec3 = [
        m.positions[i * 3] ?? 0,
        m.positions[i * 3 + 1] ?? 0,
        m.positions[i * 3 + 2] ?? 0,
      ];
      const n = 0.5 + 0.5 * noise(p);
      const up = ease(((m.normals[i * 3 + 2] ?? 0) - 0.35) / 0.6);
      const dust = (o.dust ?? 0) * up * (0.35 + 0.9 * n);
      const zone = o.splash ? ease(1 - p[2] / (o.splash * (0.65 + 0.7 * n))) : 0;
      const wet = (o.splashStrength ?? 0.45) * zone;
      const low = ease(1 - p[2] / (o.rustTop ?? 0.2));
      const rust = (o.rust ?? 0) * low * ease((n - 0.3) / 0.45);
      const normal: Vec3 = [
        m.normals[i * 3] ?? 0,
        m.normals[i * 3 + 1] ?? 0,
        m.normals[i * 3 + 2] ?? 0,
      ];
      const stain = o.stain ? clamp(o.stain(p, normal)) * (0.45 + 0.55 * ease((n - 0.2) / 0.5)) : 0;
      const bare = o.bare ? clamp(o.bare(p, normal)) * ease((n - 0.12) / 0.4) : 0;
      for (let k = 0; k < 3; k++) {
        const c = colors[i * 3 + k] ?? 0;
        const d = c + ((DUST[k] ?? 0) - c) * clamp(dust);
        const w = d + ((SPLASH[k] ?? 0) - d) * clamp(wet);
        const r = w + ((RUST[k] ?? 0) - w) * clamp(rust);
        const s = r + ((STAIN[k] ?? 0) - r) * stain;
        colors[i * 3 + k] = s + ((BARE[k] ?? 0) - s) * bare;
      }
    }
    return { ...m, colors };
  };
}

/**
 * Worn stretches of a ring, by bearing: 0 where its paint is whole, up to 1 where it is gone. `pieces` of
 * them, no two as long or as deep, about `share` of the ring together. What rubs a ring (hands, a kerb)
 * never rubs all of it alike.
 */
export function stretches(rng: Rng, pieces: number, share: number): (bearing: number) => number {
  const turn = Math.PI * 2;
  const cut = Array.from({ length: pieces }, () => ({
    bare: rng.range(0.35, 1.65) * share,
    whole: rng.range(0.4, 1.6) * (1 - share),
    deep: rng.range(0.6, 1),
  }));
  const all = cut.reduce((sum, c) => sum + c.bare + c.whole, 0);
  let from = rng.range(0, turn);
  const worn = cut.map((c) => {
    const [half, middle] = [(c.bare / all) * Math.PI, from + (c.bare / all) * Math.PI];
    from += ((c.bare + c.whole) / all) * turn;
    return { middle, half, deep: c.deep };
  });
  return (bearing) =>
    worn.reduce((most, { middle, half, deep }) => {
      const off = Math.abs(((((bearing - middle) % turn) + turn * 1.5) % turn) - Math.PI);
      return Math.max(most, deep * ease((half - off) / Math.min(half, FADE)));
    }, 0);
}
/** Over how much of a turn a worn stretch fades out, radians. */
const FADE = 0.3;

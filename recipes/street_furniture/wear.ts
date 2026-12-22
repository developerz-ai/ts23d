// How the set has aged, in vertex colour: street dust settling on top faces, a paler splash zone
// fading up from the pavement, and rubbed metal on edges the recipe names. Black enamel does not
// darken with dirt, it greys, so everything here mixes toward dust instead of multiplying down.

import { hex, type Mesh, type Rng, type Vec3, valueNoise } from '@developerz.ai/ts23d';

const DUST = hex('#8b8375');
const SPLASH = hex('#6f675a');
const RUST = hex('#5e3a26');

export interface WearOptions {
  /** Dust on faces that look up, 0..1. */
  readonly dust?: number;
  /** Height of the splash zone, metres, and its strength at the ground, 0..1. */
  readonly splash?: number;
  readonly splashStrength?: number;
  /** Rust breaking through, 0..1, below `rustTop` metres (patchy, thinning upward). */
  readonly rust?: number;
  readonly rustTop?: number;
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
      for (let k = 0; k < 3; k++) {
        const c = colors[i * 3 + k] ?? 0;
        const d = c + ((DUST[k] ?? 0) - c) * clamp(dust);
        const w = d + ((SPLASH[k] ?? 0) - d) * clamp(wet);
        colors[i * 3 + k] = w + ((RUST[k] ?? 0) - w) * clamp(rust);
      }
    }
    return { ...m, colors };
  };
}

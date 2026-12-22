// The metals of the arms, painted at their own scale: ground blade steel, filed fittings with rust in
// the pits, forged iron. Colours: the Met's photo of 14.25.1096 and the Cleveland axe (README.md).

import { dmath } from '@developerz.ai/ts23d';
import { many } from '../_lib/surface/board.ts';
import { smooth, Tile } from '../_lib/surface/noise.ts';
import type { Spot } from '../_lib/surface/sheet-row.ts';

const steelTile = new Tile(0.81, 0.0475);
/** Ground and stoned lengthwise, wiped with oil; old steel keeps small black pits, mostly in swarms. */
function steelAt(x: number, y: number): Spot {
  const t = steelTile;
  const line = t.fbm(x, y, 0.06, 0.0007, 301, 2);
  const broad = t.fbm(x, y, 0.16, 0.0051, 306, 2);
  const cloudy = t.fbm(x, y, 0.09, 0.0255, 302, 3);
  const swarm = smooth(-0.1, 0.7, t.fbm(x, y, 0.06, 0.017, 303, 2));
  const pit = pits(t, x, y, 0.0045, 307, 0.1 + 0.5 * swarm, 0.0006, 0.5);
  const scratch = t.stamps(x, y, 0.024, 0.0064, 305, (dx, dy, r) => {
    const half = 0.003 + 0.008 * r[1];
    if (r[0] > 0.3 || Math.abs(dx) > half) return 0;
    return 1 - smooth(0.00008, 0.0003, Math.abs(dy - dx * (r[2] - 0.5) * 0.7));
  });
  return {
    h: 0.6 + 0.1 * line - 0.5 * pit - 0.15 * scratch,
    tone: 0.6 + 0.12 * line + 0.1 * broad + 0.2 * cloudy + 0.14 * scratch,
    a: smooth(0.1, 0.9, cloudy) * 0.25,
    b: pit * 0.85,
    rough: 0.27 + 0.05 * line + 0.1 * cloudy + 0.45 * pit,
    metal: pit > 0.6 ? 0 : 1,
  };
}

/** Rust pits: ragged specks up to `size` across, `share` of the cells have one. */
function pits(
  t: Tile,
  x: number,
  y: number,
  cell: number,
  seed: number,
  share: number,
  size: number,
  /** 1 as long as wide, less: drawn out along the grain. */
  long = 1,
): number {
  const ragged = 1 + 0.6 * t.fbm(x, y, size * 1.3, size, seed + 9);
  return t.stamps(x, y, cell, cell * 0.6, seed, (dx, dy, r) => {
    if (r[0] > share) return 0;
    const radius = size * (0.25 + 1.2 * r[1] * r[1] * r[1]) * ragged;
    const d = dmath.hypot(dx * long * (0.55 + 0.45 * r[2]), dy);
    return (0.55 + 0.45 * r[2]) * (1 - smooth(radius * 0.5, radius * 1.25, d));
  });
}

export const STEEL = many(5, {
  id: 'arms_steel',
  row: 0,
  span: 0.81,
  band: 0.0095,
  depth: 0.00012,
  ramp: [
    [0, '#7f7d7b'],
    [0.5, '#b6b4b1'],
    [1, '#e2e0dc'],
  ],
  stains: ['#93887a', '#211c18'],
  description: 'blade steel, ground lengthwise, lightly pitted',
  at: steelAt,
});

const hiltTile = new Tile(1, 0.048);
/** The fittings were never sharpened, so nobody ground the rust out of them. */
export const HILT_STEEL = many(4, {
  id: 'arms_hilt_steel',
  row: 6,
  span: 1,
  band: 0.012,
  depth: 0.0002,
  ramp: [
    [0, '#66625e'],
    [0.5, '#a19d98'],
    [1, '#d2cec8'],
  ],
  stains: ['#85705a', '#1b1613'],
  description: 'filed steel fittings with black rust in the pits',
  at: (x, y) => {
    const t = hiltTile;
    const file = t.fbm(x, y, 0.03, 0.0012, 371, 2);
    const cloudy = t.fbm(x, y, 0.04, 0.024, 372, 3);
    const swarm = smooth(-0.25, 0.5, t.fbm(x, y, 0.028, 0.012, 373, 2));
    const pit = Math.max(
      pits(t, x, y, 0.006, 374, 0.1 + 0.7 * swarm, 0.001, 0.5),
      pits(t, x, y, 0.0024, 378, 0.1 + 0.6 * swarm, 0.0004, 0.5),
    );
    return {
      h: 0.6 + 0.12 * file - 0.5 * pit,
      tone: 0.55 + 0.12 * file + 0.26 * cloudy,
      a: smooth(0, 0.9, cloudy) * 0.35,
      b: pit * 0.9,
      rough: 0.33 + 0.06 * file + 0.1 * cloudy + 0.42 * pit,
      metal: pit > 0.6 ? 0 : 1,
    };
  },
});

const ironTile = new Tile(1, 0.048);
/** Forged and filed, never polished: hammer facets, scale left in the hollows, a little rust. */
function ironAt(x: number, y: number): Spot {
  const t = ironTile;
  const facet = t.fbm(x, y, 0.015, 0.012, 311, 2);
  const grain = t.fbm(x, y, 0.0022, 0.0016, 312, 2);
  const cloudy = t.fbm(x, y, 0.05, 0.024, 313, 3);
  const swarm = smooth(-0.2, 0.6, t.fbm(x, y, 0.03, 0.016, 315, 2));
  const pit = Math.max(
    pits(t, x, y, 0.007, 314, 0.1 + 0.4 * swarm, 0.0011),
    pits(t, x, y, 0.003, 318, 0.1 + 0.5 * swarm, 0.0005),
  );
  const h = 0.55 + 0.3 * facet + 0.08 * grain - 0.25 * pit;
  const high = smooth(0.35, 0.9, h);
  const rust = smooth(0.35, 0.95, -0.5 * facet + 0.7 * cloudy + 0.5 * pit);
  return {
    h,
    tone: 0.36 + 0.34 * high + 0.12 * cloudy + 0.09 * grain,
    a: rust * 0.7,
    b: pit * 0.7,
    rough: 0.48 + 0.07 * grain + 0.28 * rust - 0.14 * high,
    metal: rust > 0.6 || pit > 0.7 ? 0 : 1,
  };
}

export const IRON = many(4, {
  id: 'arms_iron',
  row: 10,
  span: 1,
  band: 0.012,
  depth: 0.0005,
  ramp: [
    [0, '#3f3a36'],
    [0.5, '#847d76'],
    [1, '#bfb9b1'],
  ],
  stains: ['#5a3a24', '#1c1613'],
  description: 'forged iron with hammer facets and scale in the hollows',
  at: ironAt,
});

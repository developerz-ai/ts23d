// Dried road spatter: mud flecks where the tyres throw them and nowhere else: a fan behind each
// wheel and the grit the nose meets head on (scattered along the whole sill they read as noise). The lacquer under them is only
// darkened (a paint slot stores a tone); the flecks are what reads as dirt: matte, tan, proud of
// the clearcoat. Most are mist, one shard a few millimetres across; the few drops near the wheel are
// thick and pale in the middle and thin out to the tone of the dirty lacquer at a ragged rim. Every
// one has its rim in the skin and its middle proud of it, so it is seated on the panel, never
// floating over it. Flecks on the door ride with the door; the rest is one static part. LOD2 keeps
// the darkened lacquer only.

import type { Lod, Mesh, Rng, Vec3 } from '@developerz.ai/ts23d';
import { dmath, MeshBuilder, merge, stripRect } from '@developerz.ai/ts23d';
import { ARCH_F, ARCH_R, X_DOOR_FRONT, X_DOOR_REAR, X_FA, X_RA } from '../dims.ts';
import { add, bothSides, cross, mul, smooth, sub, unit } from '../lib/geo.ts';
import { normalAt, type Surface } from '../lib/grid.ts';
import { roadFilm } from '../lib/wear.ts';
import { GILLS, HEADLAMP, holeG, holeUc, MOUTH, X_HOOD_FRONT, X_TAIL_SHUT } from './panels.ts';
import { archU, cockpitU, GAP, uMetres } from './regions.ts';
import { sAtX, U } from './shape.ts';

/** Dried mud, light (dusty) to dark (still damp), linear RGB on the plain strip. */
const MUD: readonly Vec3[] = [
  [0.17, 0.135, 0.095],
  [0.12, 0.094, 0.066],
  [0.075, 0.058, 0.043],
];

/** Where a drop thins out: mud over lacquer that is itself dark with film. */
const THIN: Vec3 = [0.06, 0.03, 0.025];
/** From this size on, metres, a fleck is a drop with a rim of its own. */
const DROP = 0.011;

export interface Film {
  /** Flecks on the fixed panels (both sides). */
  readonly shell: Mesh;
  /** Flecks on the left door, car frame, closed pose (the caller mirrors and hinges them). */
  readonly door: Mesh;
}

/**
 * One fleck at (s, u), `size` metres across, turned by `turn` and stretched `streak`× along the car:
 * a shard with two corners in the skin, or, from `DROP` on, a ragged drop round a raised middle.
 */
function fleck(
  b: MeshBuilder,
  S: Surface,
  at: readonly [number, number],
  size: number,
  streak: number,
  turn: number,
  color: Vec3,
): void {
  const [s, u] = at;
  const c = S.row(s)(u);
  const n = normalAt(S, s, u);
  // Tangent frame on the skin: along the car and across it.
  let e1 = sub(S.row(s + 0.01)(u), c);
  e1 = unit(sub(e1, mul(n, e1[0] * n[0] + e1[1] * n[1] + e1[2] * n[2])));
  const e2 = cross(n, e1);
  const rect = stripRect('plain');
  const uv: [number, number] = [(rect.u0 + rect.u1) / 2, (rect.v0 + rect.v1) / 2];
  const out = (a: number, r: number, lift: number): Vec3 =>
    add(
      add(c, mul(e1, (size / 2) * r * streak * dmath.cos(a))),
      add(mul(e2, (size / 2) * r * dmath.sin(a)), mul(n, lift)),
    );
  const proud = Math.min(0.003, 0.0012 + size * 0.12);
  if (size < DROP) {
    const ids = [0, 1, 2].map((k) => {
      const p = out(turn + (k * Math.PI * 2) / 3, 1, k === 0 ? proud : -proud);
      return b.vertex({ p, n, uv, color: k === 0 ? color : blend(color, THIN, 0.5) });
    });
    b.tri(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0);
    return;
  }
  const rim = [0, 1, 2, 3, 4].map((k) => {
    // Every rim ragged in its own way, from the turn it was thrown with.
    const r = 0.72 + 0.5 * Math.abs(dmath.sin(turn * 7 + k * 2.4));
    return b.vertex({ p: out(turn + (k * Math.PI * 2) / 5, r, -proud), n, uv, color: THIN });
  });
  const middle = b.vertex({ p: out(turn, 0.15, proud), n, uv, color });
  rim.forEach((v, k) => {
    b.tri(middle, v, rim[(k + 1) % 5] ?? 0);
  });
}

const blend = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/** Scatter flecks over the lower body by rejection sampling against the film density. */
export function roadSpatter(S: Surface, lod: Lod, rng: Rng): Film {
  const tries = [12400, 1000, 0][lod] ?? 0;
  const film = roadFilm(rng.fork('road_film'), 'spray');
  const pick = rng.fork('spatter');
  const shell = new MeshBuilder();
  const door = new MeshBuilder();
  const s0 = sAtX(-2.05, 7);
  // Out over the nose cap to its front face (x ≈ 2.2 m on the side line), where `roadFilm` puts the
  // head-on grit; past s 2.0 the cap's rows bunch at the tip and a shard has no tangent to lie on.
  const s1 = 2.0;
  const sNose = sAtX(X_HOOD_FRONT, 0);
  const holes = [...GILLS, HEADLAMP, MOUTH];
  let onDoor = 0;
  let onShell = 0;
  for (let i = 0; i < tries; i++) {
    const s = pick.range(s0, s1);
    // Down to just above the rocker roll: under it the skin turns too tightly for a flat shard.
    const u = pick.range(U.creaseOut, U.rocker - 0.3);
    const keep = pick.next();
    const grain = pick.next();
    const turn = pick.range(0, Math.PI * 2);
    const tone = MUD[pick.int(0, MUD.length - 1)] ?? [0.2, 0.16, 0.11];
    const streak = pick.range(1, 2.2);
    const density = film(S.row(s)(u));
    if (density <= 0) continue;
    // From mist to drops, eight of ten of them mist; the drops fall out first, so the fan is thick
    // near the wheel and only a haze at its end.
    const coarse = 0.026 * dmath.pow(grain, 5) * smooth(0.2, 0.7, density);
    const size = (0.0045 + 0.003 * grain + coarse) * (lod === 0 ? 1 : 1.9);
    // Keep clear of the arch openings, the shut lines and the cockpit cut.
    const arch = archU(S, s);
    if (arch !== null && u > arch - 0.25) continue;
    const m = uMetres(S, s, u);
    const edge = (size + GAP) / Math.max(m, 1e-3);
    if (Math.abs(u - U.lower) < edge) continue;
    const inDoor = s > X_DOOR_REAR && s < X_DOOR_FRONT && u < U.lower;
    if (inDoor && u < cockpitU(S, s, s) + edge) continue;
    const span = size * 1.2 + GAP;
    if ([X_DOOR_REAR, X_DOOR_FRONT, X_TAIL_SHUT, sNose].some((x) => Math.abs(s - x) < span))
      continue;
    if (
      [X_FA - ARCH_F, X_FA + ARCH_F, X_RA - ARCH_R, X_RA + ARCH_R].some(
        (x) => Math.abs(s - x) < span,
      )
    )
      continue;
    // The gills, the lamp pockets and the mouth are holes: nothing there for a fleck to sit on.
    if (holes.some((h) => Math.abs(u - holeUc(h, s)) < h.hu * holeG(h, s) + edge)) continue;
    if (keep > density) continue;
    fleck(inDoor ? door : shell, S, [s, u], size, streak, turn, tone);
    if (inDoor) onDoor++;
    else onShell++;
  }
  const left = onShell ? shell.build() : merge([]);
  return {
    shell: bothSides(left),
    door: onDoor ? door.build() : merge([]),
  };
}

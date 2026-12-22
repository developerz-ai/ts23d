// What lies and grows across the rim of the yard: field stones half sunk in the dust and tufts of dry
// grass that no boot reaches. They break the line where the earth ends (LOD0 only: far off it is a line).

import {
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type Rng,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { rowUv } from '../_lib/surface/sheet-map.ts';
import { YARD_EARTH } from './earth.ts';

const STONE: Vec3 = hex('#9c9382');
const STRAW: Vec3 = hex('#a2945c');
const GREEN: Vec3 = hex('#6d7040');

const shade = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];

/** A flat face through three corners or four, counter-clockwise from outside. */
function face(b: MeshBuilder, ps: readonly Vec3[], color: Vec3): void {
  const [o = [0, 0, 0], p = [0, 0, 0], q = [0, 0, 0]] = ps;
  const e: Vec3 = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
  const f: Vec3 = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
  const c: Vec3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
  const l = dmath.hypot(c[0], c[1], c[2]) || 1;
  const n: Vec3 = [c[0] / l, c[1] / l, c[2] / l];
  const row = stripRect(YARD_EARTH);
  // All of it out of the pale half of the yard's own strip.
  const uv = (at: Vec3): Vec2 => rowUv(row, at[0] + at[1], 0.7 + 0.8 * Math.max(0, at[2]));
  const ids = ps.map((at) => b.vertex({ p: at, n, uv: uv(at), color }));
  for (let i = 1; i + 1 < ids.length; i++) b.tri(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
}

/** A worn stone `r` across lying flat at (x, y): five low sides leaning in to a broken, tilted top. */
function stone(b: MeshBuilder, rng: Rng, x: number, y: number, r: number): void {
  const h = r * rng.range(0.16, 0.36);
  const [turn, way] = [rng.range(0, 6), rng.range(0, 6)];
  const [long, wide] = [rng.range(0.52, 0.72), rng.range(0.34, 0.55)];
  const [c, s] = [dmath.cos(turn), dmath.sin(turn)];
  const k = rng.range(0.66, 1.08);
  const ring = (by: number, z: (a: number) => number): Vec3[] =>
    [0, 1, 2, 3, 4].map((i): Vec3 => {
      const a = ((i + rng.range(-0.22, 0.22)) / 5) * 2 * Math.PI;
      const [u, v] = [dmath.cos(a) * r * long * by, dmath.sin(a) * r * wide * by];
      return [x + u * c - v * s, y + u * s + v * c, z(a)];
    });
  const low = ring(1, () => -0.012);
  const top = ring(0.62, (a) => h * (1 + 0.45 * dmath.cos(a - way)));
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5;
    const [a, d, e, f] = [low[i], low[j], top[j], top[i]];
    if (a && d && e && f) face(b, [a, d, e, f], shade(STONE, k * 0.86));
  }
  face(b, top, shade(STONE, k * 1.08));
}

/** A tuft: `n` blades leaning out of one root, each a sliver seen from both sides. */
function tuft(b: MeshBuilder, rng: Rng, x: number, y: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a = ((i + rng.range(0, 0.7)) / n) * 2 * Math.PI;
    const [tall, lean, wide] = [
      rng.range(0.14, 0.32),
      rng.range(0.05, 0.16),
      rng.range(0.018, 0.03),
    ];
    const [c, s] = [dmath.cos(a), dmath.sin(a)];
    const root: readonly [Vec3, Vec3] = [
      [x + c * 0.02 - s * wide, y + s * 0.02 + c * wide, -0.012],
      [x + c * 0.02 + s * wide, y + s * 0.02 - c * wide, -0.012],
    ];
    const tip: Vec3 = [x + c * lean, y + s * lean, tall];
    const color = shade(i % 3 === 0 ? GREEN : STRAW, rng.range(0.75, 1.05));
    face(b, [root[0], root[1], tip], color);
    face(b, [root[1], root[0], tip], shade(color, 0.7));
  }
}

/** Stones and tufts along the rim `far` (radii at even angles), never beyond it by more than half. */
export function litter(rng: Rng, far: readonly number[]): Mesh {
  const b = new MeshBuilder();
  const spots = 26;
  for (let i = 0; i < spots; i++) {
    // Uneven: a few together, then none for a while.
    const at = (i + rng.range(-0.9, 0.9)) / spots + 0.02 * (i % 3);
    const a = (at - Math.floor(at)) * 2 * Math.PI;
    const r = far[Math.floor((a / (2 * Math.PI)) * far.length) % far.length] ?? 0;
    if (i % 5 < 2) {
      const d = r - rng.range(-0.03, 0.12);
      tuft(b, rng, dmath.cos(a) * d, dmath.sin(a) * d, 5);
    } else {
      const size = i % 7 === 0 ? rng.range(0.3, 0.42) : rng.range(0.09, 0.24);
      const d = r - rng.range(0, 0.7) * size;
      stone(b, rng, dmath.cos(a) * d, dmath.sin(a) * d, size);
    }
  }
  return mappedOnto(b.build(), YARD_EARTH);
}

// The ground under a tree: an irregular patch on its own matt strip (`groundStrip`: turf, needle
// litter, beach sand), mottled at metre scale in vertex colour and easing to `rim` at its edge. The
// library's ground strips are painted for walls and banks: `sand` is wind ripples and `soil` clods, and
// both lay on a flat disc as planks or scales. LOD2 is the bare polygon in the strip's mean colour.

import {
  type CustomStripId,
  defineMaterial,
  dmath,
  hex,
  type Mesh,
  mappedOnto,
  planar,
  tex,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { tessellate } from '../finish/finish.ts';
import { STRIP_INSET } from '../terrain/strip-inset.ts';
import { flatGround } from './flat-ground.ts';

export interface GroundLook {
  /** sRGB hex, darkest to lightest: hollows, body, crests. */
  readonly tones: readonly [string, string, string];
  /** Scattered bits (shell, twigs, dead blades): colour and share of the ground, 0..1. */
  readonly bits: { readonly tone: string; readonly share: number };
  /** Metres one strip row is painted at: a texel is a thirty-second of it on the hero's 2048 sheet. */
  readonly painted: number;
}

/** A painted ground: its strip, and its mean colour for the far LOD. */
export interface Ground {
  readonly strip: CustomStripId;
  /** Metres one band shows, inside the row's padding. */
  readonly band: number;
  readonly body: Vec3;
}

export function groundStrip(id: string, row: number, look: GroundLook): Ground {
  // Nearly square texels (a row is 64 texels tall and 4096 long, and no strip may span more than 64 m: at
  // 1.1 m a row they are a tenth finer along U): on eight rows' length they were eight times finer along U
  // than across it, and any grain finer than a tenth of the row smeared into planks.
  const fine = tex.noise({ size: look.painted * 0.05, octaves: 1, seed: 11 });
  const tufts = tex.cells({ size: look.painted * 0.09, jitter: 1, out: 'id', seed: 14 });
  const lumps = tex.noise({ size: look.painted * 0.28, octaves: 2, seed: 12 });
  const height = fine.mul(0.4).add(tufts.mul(0.3)).add(lumps.mul(0.3));
  const bits = tex
    .noise({ size: look.painted * 0.055, octaves: 1, seed: 13 })
    .smoothstep(0.86 - 0.5 * look.bits.share, 0.92 - 0.4 * look.bits.share);
  const [low, mid, high] = look.tones;
  const strip = defineMaterial({
    id,
    row,
    scaleMetres: look.painted,
    spanMetres: Math.min(64, 64 * look.painted),
    roughness: 0.96,
    graph: tex.material({
      height,
      // Low relief: raking light on bold relief rules a flat patch into furrows.
      depth: 0.003 * look.painted,
      albedo: height
        .ramp([
          [0.3, low],
          [0.5, mid],
          [0.7, high],
        ])
        .mix(look.bits.tone, bits),
      roughness: height.remap(0.98, 0.93),
    }),
    description: 'Matt ground under a tree: fine isotropic grain with scattered bits.',
    sources: ['recipes/_lib/trees/floor.ts (painted)'],
  });
  return { strip, band: look.painted * (1 - 2 * STRIP_INSET), body: hex(mid) };
}

export interface Floor {
  readonly radius: number;
  /** Outline points per LOD. */
  readonly sides: readonly [number, number, number];
  readonly ground: Ground;
  /** Patch colours (vertex colour over the strip), picked by noise. */
  readonly mix: readonly Vec3[];
  /** Colour at the outer edge. */
  readonly rim: Vec3;
  /** Outline wobble, ± fraction of the radius. */
  readonly wobble: number;
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Noise in [−1, 1] at a ground point (the recipe's seeded field). */
type Noise = (p: Vec3) => number;

/** How far out the rim colour is full. */
const FULL = 0.95;

/** `out`: how far out `p` lies, 1 on the outline. */
function colourAt(f: Floor, noise: Noise, p: Vec3, out: number): Vec3 {
  const n = Math.min(0.999, Math.max(0, 0.5 + 0.8 * noise(p)));
  const x = n * (f.mix.length - 1);
  const i = Math.floor(x);
  const a = f.mix[i] ?? f.rim;
  const b = f.mix[i + 1] ?? a;
  const t = x - i;
  const c = lerp3(a, b, t * t * (3 - 2 * t));
  const e = Math.min(1, Math.max(0, (out - 0.5) / (FULL - 0.5)));
  return lerp3(c, f.rim, e * e);
}

/** How far out `p` lies towards the side of the polygon it faces, 0 at the middle, 1 on the side. */
function shareOut(points: readonly Vec3[], p: Vec3): number {
  const n = points.length;
  const turn = dmath.atan2(p[1], p[0]) / (2 * Math.PI);
  const k = Math.min(n - 1, Math.floor((turn < 0 ? turn + 1 : turn) * n));
  const [a, b] = [points[k] ?? p, points[(k + 1) % n] ?? p];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  return (p[0] * dy - p[1] * dx) / (a[0] * dy - a[1] * dx);
}

export function floorPatch(f: Floor, lod: 0 | 1 | 2, noise: Noise): Mesh {
  const n = f.sides[lod];
  // Same area at every LOD (a coarser polygon is pushed out), so the far silhouette keeps it.
  const R = f.radius * Math.sqrt((Math.PI * 2) / (n * dmath.sin((Math.PI * 2) / n)));
  /** Metres from the middle to the outline, towards the unit vector (x, y). A slow walk through the field:
   *  a faster one jumps from point to point and hooks the rim. */
  const reach = (x: number, y: number): number => R * (1 + f.wobble * noise([x * 0.9, y * 0.9, 3]));
  const points = Array.from({ length: n }, (_, k): Vec3 => {
    const a = (k / n) * Math.PI * 2;
    const [x, y] = [dmath.cos(a), dmath.sin(a)];
    const r = reach(x, y);
    return [x * r, y * r, 0.005];
  });
  // Far off the grain is gone: the strip's body tone on the plain row, no texture to stretch.
  if (lod === 2) {
    const { body } = f.ground;
    const mean = lerp3(f.mix[Math.floor(f.mix.length / 2)] ?? f.rim, f.rim, 0.4);
    const color: Vec3 = [body[0] * mean[0], body[1] * mean[1], body[2] * mean[2]];
    return planar({ points, color, strip: 'plain' });
  }
  const { strip, band } = f.ground;
  const bigger = lod + 1;
  const wedges = points.map((p, i): Vec2[] => {
    const q = points[(i + 1) % n] ?? p;
    return [
      [0, 0],
      [p[0], p[1]],
      [q[0], q[1]],
    ];
  });
  const flat = flatGround(wedges, { z: 0.005, strip, band: band * bigger, bigger, color: f.rim });
  // Fine enough to carry the mottling in vertex colour.
  const m = tessellate(flat, bigger * 0.16 * f.radius);
  const colors = new Float32Array(m.colors);
  for (let i = 0; i < m.positions.length / 3; i++) {
    const p: Vec3 = [m.positions[i * 3] ?? 0, m.positions[i * 3 + 1] ?? 0, 0];
    const r = dmath.hypot(p[0], p[1]);
    // By the curve the corners stand on; where a side cuts well inside it (few corners), by the side.
    const out = r > 1e-6 ? r / reach(p[0] / r, p[1] / r) : 0;
    colors.set(colourAt(f, noise, p, Math.max(out, FULL * shareOut(points, p))), i * 3);
  }
  // Tessellating copies the mesh without the name of its material.
  return mappedOnto({ ...m, colors }, strip);
}

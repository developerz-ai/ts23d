// The picture inside the lid: a griffin and a lion, face to face, in a border of black and white
// triangles, worn by 500 years of books. Our own drawing of the subject the museum describes
// (README.md), as closed curves in millimetres, y up, both animals drawn facing right.

import { dmath, type Vec2 } from '@developerz.ai/ts23d';
import { clamp01, smooth, Tile } from '../_lib/surface/noise.ts';
import type { Spot } from '../_lib/surface/sheet-row.ts';

export const PAINTING_SIZE = { width: 0.87, height: 0.36 } as const;
const BORDER = 28;
const W = 870;
const H = 360;

/** `'x,y x,y'` in millimetres. */
const pts = (s: string): Vec2[] =>
  s.split(/\s+/).map((p) => {
    const [x = 0, y = 0] = p.split(',').map(Number);
    return [x, y];
  });

/** Hind legs, belly and rump: the same animal from the shoulder back. */
const HINDQUARTERS =
  pts(`256,96 240,112 200,120 150,124 124,112 126,84 140,60 132,38 152,24 150,14 108,14
  102,34 100,58 80,82 72,60 62,42 76,26 74,14 32,14 32,34 42,64 38,100 44,140 52,172
  70,190`);
const LION = pts(`110,196 160,186 200,194 226,224 250,252 284,264 310,260 330,245 349,238 352,226
  336,222 320,217 335,208 322,198 302,194 294,176 292,152 318,150 345,163 362,172
  374,162 368,148 350,142 324,122 300,100 290,86 288,60 294,36 312,24 312,14 268,14
  262,32 264,62`);
const GRIFFIN = pts(`110,196 150,192 200,196 226,212 238,236 240,258 232,284 254,270 276,278 300,274
  322,262 342,246 350,228 346,206 336,196 334,214 322,222 308,220 300,206 298,186 294,158
  322,152 344,168 352,184 360,170 374,176 364,162 374,152 352,150 328,130 302,104 290,88
  286,60 290,36 312,22 318,10 296,18 286,8 278,18 260,10 270,32 264,62`);
const WING =
  pts(`214,176 210,222 186,266 146,294 92,300 122,282 84,274 124,262 92,246 138,242 112,222
  158,222 148,202 186,196`);
const TAIL = pts('54,178 26,190 8,214 12,246 38,262 58,250 50,234');
const TUFT = pts('50,238 38,226 46,206 62,214 66,230');

type Line = { readonly points: readonly Vec2[]; readonly closed: boolean };

/** Dark brush lines inside the bodies: mane locks, ribs, feathers, thigh and shoulder. */
const LION_LINES = [
  '228,214 246,208 252,190',
  '242,238 262,226 266,204',
  '262,254 280,238 282,214',
  '214,194 236,180 240,158',
  '250,176 266,160 262,138',
  '100,176 122,150 122,116',
  '150,178 156,152',
  '172,180 178,152',
  '194,180 198,154',
].map(pts);
const GRIFFIN_LINES = [
  '206,184 178,226 120,270',
  '204,196 184,250 138,284',
  '198,184 160,212',
  '100,176 122,150 122,116',
  '262,206 282,198',
  '258,224 282,214',
  '254,188 280,180',
  '300,240 316,236 334,214',
  '150,176 156,152',
  '176,172 180,150',
].map(pts);

/** Closed or open Catmull–Rom through the points, `n` chords per span. */
function curve(points: readonly Vec2[], closed: boolean, n = 6): Vec2[] {
  const count = points.length;
  const at = (i: number): Vec2 =>
    points[closed ? (i + count) % count : Math.min(count - 1, Math.max(0, i))] ?? [0, 0];
  const out: Vec2[] = [];
  const spans = closed ? count : count - 1;
  for (let i = 0; i < spans; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 *
        (2 * b +
          (c - a) * t +
          (2 * a - 5 * b + 4 * c - d) * t * t +
          (3 * b - a - 3 * c + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if (!closed) out.push(at(count - 1));
  return out;
}

/** Where an animal stands on the panel; `flip` turns it to face left. */
const stand =
  (x: number, flip: boolean) =>
  (p: Vec2): Vec2 => [flip ? x - p[0] : x + p[0], 28 + p[1]];

interface Drawing {
  /** 1 inside an animal. */
  readonly fill: Uint8Array;
  /** Millimetres to the nearest brush line, capped at 6. */
  readonly line: Float32Array;
}

/** Everything drawn once on a 1 mm grid. */
function draw(): Drawing {
  const fill = new Uint8Array(W * H);
  const line = new Float32Array(W * H).fill(6);
  const paint = (loop: readonly Vec2[]): void => {
    for (let y = 0; y < H; y++) {
      const xs: number[] = [];
      loop.forEach((a, i) => {
        const b = loop[(i + 1) % loop.length] ?? a;
        const s = y + 0.5;
        if (a[1] > s !== b[1] > s) xs.push(a[0] + ((s - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      });
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.max(0, Math.ceil(xs[k] ?? 0)); x < Math.min(W, xs[k + 1] ?? 0); x++)
          fill[y * W + x] = 1;
    }
  };
  const stroke = ({ points, closed }: Line, half: number): void => {
    /** Millimetres outside the stroke's edge, negative inside it. */
    const near = new Float32Array(W * H).fill(6);
    points.forEach((a, i) => {
      const b = points[i + 1] ?? (closed ? points[0] : undefined);
      if (!b) return;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const len = dx * dx + dy * dy || 1;
      const pad = half + 6;
      for (
        let y = Math.max(0, Math.floor(Math.min(a[1], b[1]) - pad));
        y < Math.min(H, Math.max(a[1], b[1]) + pad);
        y++
      )
        for (
          let x = Math.max(0, Math.floor(Math.min(a[0], b[0]) - pad));
          x < Math.min(W, Math.max(a[0], b[0]) + pad);
          x++
        ) {
          const t = clamp01(((x - a[0]) * dx + (y - a[1]) * dy) / len);
          const d = dmath.hypot(x - a[0] - t * dx, y - a[1] - t * dy) - half;
          const k = y * W + x;
          near[k] = Math.min(near[k] ?? 6, d);
        }
    });
    near.forEach((d, k) => {
      if (half <= 2) line[k] = Math.min(line[k] ?? 6, Math.max(0, d));
      // A thick stroke (the tail) is body colour with a brush line round it, behind what is painted.
      else if (fill[k] === 0) {
        line[k] = Math.min(line[k] ?? 6, Math.abs(d));
        if (d < 0) fill[k] = 1;
      }
    });
  };
  const animal = (
    body: readonly Vec2[],
    extra: readonly (readonly Vec2[])[],
    lines: readonly (readonly Vec2[])[],
    put: (p: Vec2) => Vec2,
    eye: Vec2,
  ): void => {
    for (const shape of [[...HINDQUARTERS, ...body], ...extra, TUFT]) {
      const loop = curve(shape, true).map(put);
      paint(loop);
      stroke({ points: loop, closed: true }, 0.9);
    }
    stroke({ points: curve(TAIL, false).map(put), closed: false }, 4.5);
    for (const l of lines) stroke({ points: curve(l, false).map(put), closed: false }, 0.6);
    stroke({ points: [put(eye), put([eye[0] + 3, eye[1]])], closed: false }, 1.8);
  };
  animal(GRIFFIN, [WING], GRIFFIN_LINES, stand(38, false), [292, 256]);
  animal(LION, [], LION_LINES, stand(W - 38, true), [312, 244]);
  return { fill, line };
}

let drawing: Drawing | undefined;

const tile = new Tile(4, 0.36);

/** The painted panel at (x, y) metres over the bare `wood` of the lid. */
export function painted(x: number, y: number, wood: Spot): Spot {
  drawing ??= draw();
  const mx = x * 1000;
  const my = y * 1000;
  const k = Math.min(H - 1, Math.max(0, Math.floor(my))) * W + Math.min(W - 1, Math.floor(mx));
  const edge = Math.min(mx, W - mx, my, H - my);
  // Flaked where the brush was thin and where books rubbed: along the grain, more at the rim.
  const wearAt = tile.fbm(x, y, 0.09, 0.03, 201, 3) + 0.35 * tile.fbm(x, y, 0.02, 0.005, 202, 2);
  const left = smooth(-0.62, -0.05, wearAt + 0.25 * smooth(0, 40, edge) - 0.05);
  const strength = left * (0.8 + 0.2 * tile.fbm(x, y, 0.03, 0.02, 203, 2));
  if (edge < BORDER && edge >= 0) {
    // Triangles stand on the outer rim and hang from the inner line, in turns.
    const along = edge === my || edge === H - my ? mx : my;
    const t = (along / 43.5) % 1;
    const tooth = 1 - Math.abs(2 * t - 1);
    const black = smooth(-0.04, 0.04, tooth - edge / BORDER);
    return {
      h: wood.h + 0.1 * left,
      tone: 0.35 * wood.tone * (1 - strength) + strength * 0.88,
      a: 0,
      b: Math.max(wood.b, strength * black * 0.92, smooth(2.2, 0.8, Math.abs(edge - BORDER + 1))),
      rough: 0.78,
    };
  }
  const red =
    (drawing.fill[k] ?? 0) * strength * (0.78 + 0.22 * tile.fbm(x, y, 0.05, 0.03, 204, 2));
  const outline = (1 - smooth(0.2, 1.5, drawing.line[k] ?? 6)) * strength;
  return {
    h: wood.h + 0.1 * left,
    tone: 0.4 * wood.tone * (1 - strength) + strength * (0.8 + 0.1 * wearAt),
    a: red,
    b: Math.max(wood.b, outline * 0.85),
    rough: 0.76,
  };
}

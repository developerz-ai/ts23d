// The T-34's track: the belt line round sprocket, idler and road wheels, sagging on top, and the
// 550 mm waffle links laid along it. Every other link carries a guide horn; one finished link is
// copied round the belt, so the run clip can put each in its neighbour's place unseen.

import {
  box,
  dmath,
  hex,
  type Lod,
  type Mesh,
  merge,
  place,
  prism,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { TRACK_STEEL } from '../_lib/finish/field.ts';
import { onGround } from '../_lib/finish/finish.ts';
import { farBelt } from '../_lib/tracks/far-belt.ts';
import { bare, LINK_T, mudPack, spareRust, steel, TRACK_W, trackSteel, WHEEL_Z } from './plan.ts';

/** LOD2 belt: the link plate's steel with the earth of the near links already in it. */
const FAR_BELT_TONE: Vec3 = hex('#b3a597');
/** LOD1's pack is one slab over what near is grousers and pockets: mud with their bright steel in it. */
const MID_PACK: Vec3 = [
  0.55 * mudPack[0] + 0.45 * trackSteel[0],
  0.55 * mudPack[1] + 0.45 * trackSteel[1],
  0.55 * mudPack[2] + 0.45 * trackSteel[2],
];

export type Circle = { readonly x: number; readonly z: number; readonly r: number };
type Station = { readonly p: Vec2; readonly pitch: number; readonly len: number };

/** Clockwise (x right, z up) convex hull of points: walking it, outward is on the left. */
function hullCw(pts: Vec2[]): Vec2[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: Vec2, a: Vec2, b: Vec2): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Vec2[]): Vec2[] => {
    const h: Vec2[] = [];
    for (const p of list) {
      while (h.length >= 2 && cr(h[h.length - 2] as Vec2, h[h.length - 1] as Vec2, p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(s), ...half([...s].reverse())].reverse();
}

/** Evenly re-sample a closed polyline into n stations with their pitch (for place()). */
function resample(poly: readonly Vec2[], n: number): Station[] {
  const seg = poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length] as Vec2;
    return dmath.hypot(b[0] - a[0], b[1] - a[1]);
  });
  const total = seg.reduce((s, l) => s + l, 0);
  const out: Station[] = [];
  let i = 0;
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const d = (k / n) * total;
    while (acc + (seg[i] ?? 0) < d && i < poly.length - 1) acc += seg[i++] ?? 0;
    const a = poly[i] as Vec2;
    const b = poly[(i + 1) % poly.length] as Vec2;
    const t = (d - acc) / (seg[i] || 1);
    out.push({
      p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
      pitch: dmath.atan2(-(b[1] - a[1]), b[0] - a[0]),
      len: total / n,
    });
  }
  return out;
}

/** The track's centre line: a belt around sprocket, idler and road wheels, sagging on top. */
export function beltLine(wheels: readonly Circle[], ends: readonly Circle[], sag: number): Vec2[] {
  const off = LINK_T / 2;
  const pts: Vec2[] = [];
  for (const c of [...wheels, ...ends])
    for (let i = 0; i < 72; i++) {
      const t = (i / 72) * Math.PI * 2;
      pts.push([c.x + (c.r + off) * dmath.cos(t), c.z + (c.r + off) * dmath.sin(t)]);
    }
  const dense = resample(hullCw(pts), 600);
  const x0 = Math.min(...ends.map((c) => c.x));
  const x1 = Math.max(...ends.map((c) => c.x));
  const env = (x: number): number =>
    Math.max(
      0,
      ...wheels.map((w) =>
        Math.abs(x - w.x) < w.r + off
          ? w.z + Math.sqrt(dmath.pow(w.r + off, 2) - dmath.pow(x - w.x, 2))
          : 0,
      ),
    );
  return dense.map(({ p, pitch }) => {
    const topRun = dmath.cos(pitch) > 0.8 && p[1] > WHEEL_Z;
    if (!topRun || p[0] <= x0 || p[0] >= x1) return p;
    const drop = sag * dmath.sin((Math.PI * (p[0] - x0)) / (x1 - x0));
    return [p[0], Math.max(env(p[0]), p[1] - drop)];
  });
}

/**
 * Waffle-pattern cast link (X along the run, Z outward); every other one has a guide horn. A
 * dark manganese-steel plate under a grid of ribs, three across the run and seven along it, their
 * tops rubbed by the road, with dried mud packed in the pockets. A `spare` (hung on the glacis) is
 * clean and rusted all over.
 */
export function trackLink(pitch: number, horn: boolean, spare = false): Mesh {
  const body = spare ? spareRust : trackSteel;
  const face = spare ? spareRust : bare;
  const top = LINK_T * 0.5;
  const parts = [
    box({
      size: [pitch * 0.9, TRACK_W, LINK_T * 0.48],
      at: [0, 0, -LINK_T * 0.3],
      color: body,
    }),
    ...[-0.36, 0, 0.36].map((f) =>
      box({
        size: [0.016, TRACK_W * 0.98, top],
        at: [pitch * f, 0, 0],
        color: face,
        omit: ['bottom'],
      }),
    ),
    ...[-3, -2, -1, 0, 1, 2, 3].map((k) =>
      box({
        size: [pitch * 0.74, 0.015, top - 0.002],
        at: [0, (k / 3) * TRACK_W * 0.475, 0],
        color: face,
        omit: ['bottom', 'front', 'back'],
      }),
    ),
  ];
  if (!spare)
    parts.push(
      box({
        size: [pitch * 0.72, TRACK_W * 0.95, 0.016],
        color: mudPack,
        omit: ['bottom', 'front', 'back', 'left', 'right'],
      }),
    );
  if (horn) {
    // The horn: a rounded fin that runs between the two halves of every road wheel.
    const foot = -LINK_T * 0.3;
    parts.push(
      prism({
        profile: [
          [-pitch * 0.32, foot],
          [-pitch * 0.18, foot - 0.09],
          [-pitch * 0.07, foot - 0.13],
          [pitch * 0.07, foot - 0.13],
          [pitch * 0.18, foot - 0.09],
          [pitch * 0.32, foot],
        ],
        depth: 0.045,
        plane: 'xz',
        color: body,
      }),
    );
  }
  // The hinge pin at the leading edge, reaching into the next link: links are a chain, not a
  // row of loose plates (each pin sits ~8 mm into both links on a straight run).
  parts.push(
    box({
      size: [0.032, TRACK_W, 0.03],
      at: [pitch / 2, 0, -LINK_T * 0.3 - 0.012],
      color: steel,
      omit: ['left', 'right'],
    }),
  );
  return merge(parts);
}

/** Belt stations per LOD (LOD2: the slabs of `farBelt`'s ribbon). */
function stationsOf(lod: Lod, line: readonly Vec2[]): Station[] {
  const perimeter = resample(line, 1)[0]?.len ?? 1;
  return resample(line, lod === 2 ? 32 : Math.round(perimeter / (lod === 0 ? 0.172 : 0.25)));
}

/** Belt length after which the track repeats: horned and plain links alternate at LOD0. */
export function treadPitch(lod: Lod, line: readonly Vec2[]): number {
  return (stationsOf(lod, line)[0]?.len ?? 0.172) * (lod === 0 ? 2 : 1);
}

/**
 * The belt: links laid round `line`. `finish` colours ONE link (rust, mud) before it is placed, so
 * every link looks the same and the run clip can put each in its neighbour's place unseen (the
 * `treads` gate checks colour and UV one pitch on). Mud laid over the placed belt by its height
 * above the ground would stay put while the links run through it and jump at every wrap.
 */
export function trackMesh(
  lod: Lod,
  line: readonly Vec2[],
  y: number,
  finish: (link: Mesh) => Mesh,
): Mesh {
  const stations = stationsOf(lod, line);
  if (lod === 2)
    return farBelt(line, stations.length, {
      y,
      width: TRACK_W,
      thickness: LINK_T,
      color: FAR_BELT_TONE,
      strip: TRACK_STEEL,
    });
  const len = stations[0]?.len ?? 0.172;
  // LOD1's slab for a link keeps the mud pack on its road face (LOD0 lays two real links).
  const band = (): Mesh => {
    const slab = box({
      // 4 mm thinner, so the mud pack's face is the belt's outer face (never below ground).
      size: [len * 1.04, TRACK_W, LINK_T - 0.004],
      at: [0, 0, -LINK_T / 2],
      color: trackSteel,
    });
    return finish(
      merge([
        slab,
        box({
          size: [len * 0.8, TRACK_W * 0.9, 0.0045],
          at: [0, 0, LINK_T / 2 - 0.0045],
          color: MID_PACK,
          omit: ['bottom'],
        }),
      ]),
    );
  };
  const even = lod === 0 ? finish(trackLink(len, true)) : band();
  const odd = lod === 0 ? finish(trackLink(len, false)) : even;
  return onGround(
    merge(
      stations.map((s, i) =>
        place(i % 2 ? odd : even, {
          at: [s.p[0], y, s.p[1]],
          pitch: s.pitch,
        }),
      ),
    ),
  );
}

// The T-34's wheels, axle along Y through the origin, outer face +Y. Road wheel: a rubber tyre on a
// cast spider, twelve ribs running from the hub flange to the rim with a round hole between each
// pair (Commons, T-34-76 model 1943 lipiec 2007 RB1). Idler: the same casting without the tyre, ten
// slots. Sprocket: two discs pierced by six holes, joined by the rollers that take the guide horns.
// LOD0 cuts the holes, LOD1 paints them on a solid disc, LOD2 is a 28-triangle wheel.

import {
  box,
  cylinder,
  dmath,
  type Lod,
  lathe,
  type Mesh,
  MeshBuilder,
  merge,
  place,
  planar,
  stripRect,
  translate,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { black, greenDark, rubber, steel } from './plan.ts';

/** Half the width of one tyre of the pair, and how far each half stands off the wheel's middle. */
const HALF = 0.085;
const APART = 0.135;
/** How far the spider's web lies back from the tyre's face. */
const WEB = 0.06;

/** A flat web in the plane y, ribbed and pierced `n` times round the axle. */
interface Web {
  readonly rim: number;
  readonly hub: number;
  readonly n: number;
  /** Edges of one sector's rim: the ring round the web has `n × steps` sides. */
  readonly steps: number;
  readonly y: number;
  /** Hole centre (radius), and its half sizes along and across the radius. */
  readonly at: number;
  readonly hole: Vec2;
}

/**
 * The turn, in sectors, that lays the corners of a web's rim on those of the ring round it (a
 * lathe's first corner is at +Z): two circles cut into other chords leave slits between them.
 */
const inStep = (n: number, steps: number): number => (((n / 4 - 0.5) * steps) % 1) / steps;

/**
 * One sector of the web round its hole, turned `n` times: the outline (`steps` edges on the rim,
 * one point down each side, as many on the hub) is stitched to a hole point for point, and the
 * hole has a wall `depth` deep, so light falls into it. Faces +Y.
 */
function pierced(w: Web, depth: number, color: Vec3): Mesh {
  const a = Math.PI / w.n;
  const polar = (r: number, t: number): Vec2 => [r * dmath.cos(t), r * dmath.sin(t)];
  const across = Array.from({ length: w.steps + 1 }, (_, i) => (2 * i) / w.steps - 1);
  const outline: Vec2[] = [
    ...across.map((f) => polar(w.rim, f * a)),
    polar(w.at, a),
    ...across.map((f) => polar(w.hub, -f * a)),
    polar(w.at, -a),
  ];
  // The outline starts at the rim's near corner, half the rim's points back from the radius.
  const hole = outline.map((_, i): Vec2 => {
    const t = ((i - w.steps / 2) / outline.length) * Math.PI * 2;
    return [w.at + w.hole[0] * dmath.cos(t), w.hole[1] * dmath.sin(t)];
  });
  const b = new MeshBuilder();
  const strip = stripRect('plain');
  const uv: Vec2 = [strip.u0, (strip.v0 + strip.v1) / 2];
  const up: Vec3 = [0, 1, 0];
  const at = ([x, z]: Vec2, y: number, n: Vec3): number => b.vertex({ p: [x, y, z], n, uv, color });
  outline.forEach((p, i) => {
    const j = (i + 1) % outline.length;
    const q = outline[j] as Vec2;
    const h = hole[i] as Vec2;
    const k = hole[j] as Vec2;
    b.quad(at(p, w.y, up), at(h, w.y, up), at(k, w.y, up), at(q, w.y, up));
    const mid: Vec2 = [w.at - (h[0] + k[0]) / 2, -(h[1] + k[1]) / 2];
    const l = dmath.hypot(mid[0], mid[1]) || 1;
    const inward: Vec3 = [mid[0] / l, 0, mid[1] / l];
    b.quad(
      at(h, w.y, inward),
      at(h, w.y - depth, inward),
      at(k, w.y - depth, inward),
      at(k, w.y, inward),
    );
  });
  return round(b.build(), w.n, inStep(w.n, w.steps));
}

/** `n` copies of a mesh turned about the axle. */
const round = (m: Mesh, n: number, phase = 0): Mesh =>
  merge(Array.from({ length: n }, (_, i) => place(m, { pitch: ((i + phase) / n) * Math.PI * 2 })));

/** One tapered rib from `r0` to `r1` along +X, `h0` → `h1` proud of the web at `y`. */
function rib(y: number, [r0, r1]: Vec2, [h0, h1]: Vec2, color: Vec3): Mesh {
  const foot = 0.014;
  const top = 0.008;
  const face = (points: Vec3[]): Mesh => planar({ points, color });
  const side = (s: 1 | -1): Mesh => {
    const loop: Vec3[] = [
      [r0, y, s * foot],
      [r1, y, s * foot],
      [r1, y + h1, s * top],
      [r0, y + h0, s * top],
    ];
    return face(s < 0 ? loop.reverse() : loop);
  };
  return merge([
    side(1),
    side(-1),
    face([
      [r0, y + h0, top],
      [r1, y + h1, top],
      [r1, y + h1, -top],
      [r0, y + h0, -top],
    ]),
  ]);
}

/** The domed hub cap on its flange, `r` the flange's radius, standing on the web at `y`. */
const hubCap = (r: number, y: number, segments: number, color: Vec3): Mesh =>
  lathe({
    profile: [
      [r, y - 0.004],
      [r, y + 0.022],
      [r * 0.9, y + 0.028],
      [r * 0.68, y + 0.03],
      [r * 0.66, y + 0.052],
      [r * 0.56, y + 0.08],
      [r * 0.34, y + 0.098],
      [0, y + 0.104],
    ],
    segments,
    axis: 'y',
    color,
    caps: false,
  });

/** The inboard half behind the outboard one and the horns: a plain disc in its tyre. */
function innerHalf(lod: Lod, r: number, tyre: Vec3, paint: Vec3): Mesh {
  const segments = lod === 0 ? 14 : 10;
  return translate(
    merge([
      lathe({
        profile: [
          [r - 0.07, -HALF],
          [r, -HALF],
          [r, HALF],
          [r - 0.07, HALF],
        ],
        segments,
        axis: 'y',
        color: tyre,
      }),
      lathe({
        profile: [
          // The hub reaches the housing on the hull's side it turns on.
          [0, -HALF - 0.05],
          [r * 0.22, -HALF - 0.05],
          [r * 0.35, -HALF + 0.03],
          [r - 0.07, -HALF + 0.005],
          [r - 0.07, HALF - 0.005],
          [0, HALF - 0.03],
        ],
        segments,
        axis: 'y',
        color: paint,
      }),
    ]),
    [0, -APART, 0],
  );
}

interface Spider {
  readonly r: number;
  /** Depth of the tyre (or of the bare steel rim) from its outer radius in to the web. */
  readonly band: number;
  readonly hub: number;
  readonly n: number;
  readonly hole: Vec2;
  /** The running band: rubber on road wheels, bare steel on the idler. */
  readonly tread: Vec3;
}

/** Outboard half: running band, rim lip, ribbed and pierced web, hub cap, closed back. */
function outerHalf(lod: Lod, s: Spider, paint: Vec3): Mesh {
  const seat = s.r - s.band;
  const rim = seat - 0.018;
  const y = HALF - WEB;
  const web: Web = {
    rim,
    // Under the cap's flange, whose few sides cut inside its own circle.
    hub: s.hub * 0.9,
    n: s.n,
    steps: 3,
    y,
    at: s.hub + (rim - s.hub) * 0.57,
    hole: s.hole,
  };
  const turn = inStep(web.n, web.steps);
  const near = lod === 0;
  const segments = near ? web.n * web.steps : 16;
  const turned = (profile: Vec2[], color: Vec3, sides = segments): Mesh =>
    lathe({ profile, segments: sides, axis: 'y', color, caps: false });
  const parts = [
    turned(
      [
        [seat, -HALF],
        [s.r - 0.01, -HALF],
        [s.r, -HALF + 0.015],
        [s.r, HALF - 0.015],
        [s.r - 0.01, HALF],
        [seat, HALF],
      ],
      s.tread,
    ),
    // The rim's lip round the web, and the wheel's back.
    turned(
      [
        [seat, HALF - 0.002],
        [seat - 0.012, HALF - 0.002],
        [rim, y],
      ],
      paint,
    ),
    turned(
      [
        [0.06, -HALF + 0.03],
        [seat, -HALF + 0.005],
      ],
      paint,
      12,
    ),
    hubCap(s.hub, y, near ? 16 : 8, paint),
    round(rib(y, [s.hub - 0.006, rim + 0.004], [0.028, 0.02], paint), s.n, 0.5 + turn),
  ];
  if (near) {
    parts.push(
      pierced(web, 0.035, paint),
      // What the holes look into: the dark between the two halves.
      turned(
        [
          [rim, y - 0.045],
          [0.05, y - 0.045],
        ],
        black,
        12,
      ),
      round(
        cylinder({
          radius: 0.009,
          length: 0.012,
          segments: 5,
          axis: 'y',
          at: [s.hub * 0.8, y + 0.032, 0],
          color: greenDark,
        }),
        6,
      ),
    );
  } else {
    parts.push(
      turned(
        [
          [rim, y],
          [web.hub, y],
        ],
        paint,
      ),
      round(
        planar({
          points: Array.from({ length: 6 }, (_, i): Vec3 => {
            const t = -(i / 6) * Math.PI * 2;
            return [web.at + web.hole[0] * dmath.cos(t), y + 0.003, web.hole[1] * dmath.sin(t)];
          }),
          color: black,
        }),
        s.n,
        turn,
      ),
    );
  }
  return translate(merge(parts), [0, APART, 0]);
}

/** Double road wheel: two halves straddling the guide horns. */
export const roadWheel = (lod: Lod, r: number, paint: Vec3): Mesh =>
  merge([
    outerHalf(
      lod,
      { r, band: 0.07, hub: 0.118, n: 12, hole: [0.044, 0.044], tread: rubber },
      paint,
    ),
    innerHalf(lod, r, rubber, paint),
  ]);

/** Front idler: the spider alone, on a bare steel band the track keeps clean. */
export const idlerWheel = (lod: Lod, r: number, paint: Vec3): Mesh =>
  merge([
    outerHalf(lod, { r, band: 0.035, hub: 0.092, n: 10, hole: [0.05, 0.032], tread: steel }, paint),
    innerHalf(lod, r, steel, paint),
  ]);

/** Rear drive sprocket: two discs joined by six rollers that engage the guide horns. */
export function sprocket(lod: Lod, r: number, paint: Vec3): Mesh {
  const near = lod === 0;
  const web: Web = {
    rim: r - 0.02,
    hub: 0.1,
    n: 6,
    steps: 4,
    y: 0.13,
    at: 0.2,
    hole: [0.05, 0.05],
  };
  const segments = near ? web.n * web.steps : 12;
  const disc = (y: number, solid: boolean): Mesh =>
    lathe({
      profile: [
        [0.1, y - 0.03],
        [r, y - 0.03],
        [r, y + 0.03],
        [solid ? 0.1 : r - 0.02, y + 0.03],
      ],
      segments,
      axis: 'y',
      color: paint,
      caps: false,
    });
  const parts = [
    disc(0.1, !near),
    disc(-0.1, true),
    // Final-drive shaft and the bolted hub cap over it.
    lathe({
      profile: [
        [0.16, -0.25],
        [0.12, 0.128],
        [0.1, 0.152],
        [0.082, 0.166],
        [0.05, 0.205],
        [0, 0.215],
      ],
      segments: near ? 16 : segments,
      axis: 'y',
      color: paint,
    }),
  ];
  if (near)
    parts.push(
      pierced(web, 0.06, paint),
      // Rollers between the discs, their pins' heads on the outer face between the holes.
      round(
        merge([
          cylinder({
            radius: 0.05,
            length: 0.2,
            segments: 8,
            axis: 'y',
            at: [r - 0.06, 0, 0],
            color: steel,
          }),
          cylinder({
            radius: 0.026,
            length: 0.05,
            segments: 8,
            axis: 'y',
            at: [r - 0.058, 0.125, 0],
            color: greenDark,
          }),
        ]),
        6,
        0.5,
      ),
      round(box({ size: [0.018, 0.016, 0.018], at: [0.072, 0.17, -0.009], color: greenDark }), 6),
    );
  return merge(parts);
}

/**
 * LOD2: a 12-sided wheel from `inner` m inboard to 0.17 m outboard: a tread wall, the tyre's face
 * and the painted disc as one polygon 5 mm proud of it, so the far wheel keeps the near one's
 * blocks (dark tyre, dusty disc). `back` adds the inboard face that seats on the hull's housing.
 */
export function farWheel(r: number, paint: Vec3, inner = 0.28, back = false): Mesh {
  const sides = 12;
  const gon = (rr: number, y: number, color: Vec3): Mesh =>
    planar({
      points: Array.from({ length: sides }, (_, i): Vec3 => {
        const a = -((i + 0.5) / sides) * Math.PI * 2;
        return [dmath.cos(a) * rr, y, dmath.sin(a) * rr];
      }),
      color,
    });
  return merge([
    place(
      lathe({
        profile: [
          [r, -inner],
          [r, 0.17],
        ],
        segments: sides,
        axis: 'y',
        color: rubber,
      }),
      { pitch: Math.PI / sides },
    ),
    gon(r, 0.17, rubber),
    gon(r * 0.8, 0.175, paint),
    ...(back ? [place(gon(r, inner, paint), { yaw: Math.PI })] : []),
  ]);
}

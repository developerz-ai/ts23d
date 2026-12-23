// The West Village block built from the city kind's plan (`cityPlan`: heights, floors, seeds,
// neighbour-aware wall colours, window slots), with the facades a 19th-century Manhattan block
// actually has: true-scale brick, brownstone or stucco walls per edge, sash windows in frames,
// projecting cornices, shopfronts on the street-facing ground floors, stoops on the row houses,
// fire escapes on the walk-ups, rooftop water tanks and stair bulkheads, patched tar roofs, street
// trees (trees.ts) along concrete sidewalks, and grime and soot by exposure. LOD0 carries all of it; LOD1
// keeps walls, windows (decals), cornices, shopfront glazing, fire-escape platforms, tanks and
// trees; LOD2 keeps the massing with the window rows baked into the facades.

import {
  type BuildContext,
  box,
  type CityBuildingPlan,
  type CityInstance,
  cityPlan,
  cityWindows,
  dmath,
  hex,
  type Lod,
  lathe,
  type Mesh,
  MeshBuilder,
  merge,
  place,
  prism,
  type Rng,
  ROAD_WIDTH,
  type StripId,
  scale,
  tiled,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import type { OsmBuilding, OsmRoad } from '@developerz.ai/ts23d/data';
import { evenly } from '../_lib/surface/evenly.ts';
import { flatGround } from '../_lib/trees/flat-ground.ts';
import { along, distToLine, type Edge, edgesOf, inPoly } from './edges.ts';
import { fireEscape, IRON_BLACK, sashWindow, shopfront, stoop } from './facade.ts';
import {
  bondOf,
  FAR_BAND,
  FAR_BRICK,
  FAR_ROW,
  FAR_STONE,
  FAR_WALL,
  FAR_WINDOWS,
  farMasonry,
  farRows,
  farWall,
  glazed,
  PANE,
  SIDEWALK,
  SIDEWALK_BAND,
  STREET_ASPHALT,
  SURROUND,
  stuccoFar,
} from './materials.ts';
import {
  isBare,
  laneCuts,
  laneTone,
  pathOf,
  placeHash,
  ROAD_TOP,
  roadworks,
  type Stretch,
  stretches,
} from './roadworks.ts';
import { trees } from './trees.ts';
import { facadeWear, roofWear, shade, sillRuns, sillStains, sootRuns, streetWear } from './wear.ts';

export interface BlockStyle {
  readonly walls: readonly Vec3[];
  readonly roof: Vec3;
  readonly trim: Vec3;
  readonly ground: Vec3;
  readonly road: Vec3;
  readonly floorHeight: number;
}

/** Roof coatings besides tar: aluminium roof paint and pale ballast gravel. */
const SILVER_ROOF = hex('#a9aaa6');
const GRAVEL_ROOF = hex('#8c8478');

/** Bands the city kind takes off the top of a body (roof 0.3 m; cornice 0.45 m). */
const ROOF_BAND = 0.3;
const CORNICE = 0.45;
/** Window trims: white, black, Federal green, oxblood. */
const TRIMS: readonly Vec3[] = [
  [0.82, 0.8, 0.75],
  [0.06, 0.06, 0.06],
  [0.07, 0.16, 0.1],
  [0.25, 0.06, 0.05],
];
const CORNICE_PAINT: readonly Vec3[] = [
  [0.7, 0.66, 0.58],
  [0.12, 0.09, 0.07],
  [0.08, 0.12, 0.09],
];

const centroid = (ring: readonly Vec2[]): Vec2 => [
  ring.reduce((t, q) => t + q[0], 0) / ring.length,
  ring.reduce((t, q) => t + q[1], 0) / ring.length,
];

/** A square of half-side `r` round `q` lies inside the footprint, 0.4 m clear of its edges. */
function fitsOn(ring: readonly Vec2[], q: Vec2, r: number): boolean {
  return (
    [
      [r, r],
      [-r, r],
      [r, -r],
      [-r, -r],
    ].every(([dx = 0, dy = 0]) => inPoly([q[0] + dx, q[1] + dy], ring)) &&
    edgesOf(ring).every((e) => distToLine(q, [e.a, e.b]) > r + 0.4)
  );
}

/** Top of a rooftop water tank above the building's tagged height, metres. */
export const TANK_RISE = 1.8 + 0.13 + 4.0 - 0.01;

/** Where the building's water tank stands (the taller walk-ups, two in three; the first spot
 *  3.4 m off the stair bulkhead that fits on the roof), or null. */
export function tankAt(p: CityBuildingPlan): Vec2 | null {
  if (p.height <= 14 || p.seed % 3 === 1) return null;
  const c = centroid(p.ring);
  for (const [dx, dy] of [
    [3.4, 0],
    [-3.4, 0],
    [0, 3.4],
    [0, -3.4],
    [2.6, -2.6],
    [-2.6, 2.6],
  ] as const) {
    const q: Vec2 = [c[0] + dx, c[1] + dy];
    if (fitsOn(p.ring, q, 1.7)) return q;
  }
  return null;
}

/** Cornice brackets along an edge: one every ~4.8 m, at least both ends. */
const brackets = (len: number): number => Math.max(2, Math.round(len / 4.8) + 1);

/** Wall strip by colour (the stucco and brownstone colours are not brick): the true-scale strip
 *  for street faces up close, and its 2.7 m-band twin for side and rear walls and LOD1. */
function wallStrip(style: BlockStyle, wall: Vec3): { near: StripId; far: StripId } {
  const k = style.walls.indexOf(wall);
  if (k === 5) return { near: 'concrete', far: 'concrete' };
  return k === 3 ? { near: 'stone', far: FAR_STONE } : { near: 'brick', far: FAR_BRICK };
}

/** Clip a polygon to the half-plane f(p) ≤ 0 (Sutherland–Hodgman). */
function clip(poly: readonly Vec2[], f: (p: Vec2) => number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i] ?? [0, 0];
    const b = poly[(i + 1) % poly.length] ?? a;
    const [fa, fb] = [f(a), f(b)];
    if (fa <= 0) out.push(a);
    if (fa <= 0 !== fb <= 0) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

interface Site {
  readonly plans: readonly CityBuildingPlan[];
  readonly extent: readonly [number, number, number, number];
  readonly roads: readonly OsmRoad[];
}

/** Granite kerb, stained by the gutter, and road paint (linear RGB): worn, greyed lane paint. */
const KERB = hex('#8a867e');
const PAINT: Vec3 = [0.6, 0.59, 0.55];
/** Paint worn by traffic: each dash its own fade toward the asphalt, one in five gone. */
const fadedPaint = (x: number, y: number): Vec3 | null => {
  const h = placeHash(x, y);
  if (h < 0.2) return null;
  const k = 0.55 + 0.45 * h;
  return [PAINT[0] * k, PAINT[1] * k, PAINT[2] * k];
};

/** The t-interval of a→b (metres from a) inside the rectangle shrunk by `pad`, or null. */
function inside(a: Vec2, b: Vec2, ext: Site['extent'], pad: number): [number, number] | null {
  const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
  let [t0, t1] = [0, len];
  for (const k of [0, 1] as const) {
    const d = ((b[k] ?? 0) - (a[k] ?? 0)) / len;
    const [lo, hi] = [(ext[k] ?? 0) + pad, (ext[k + 2] ?? 0) - pad];
    if (Math.abs(d) < 1e-9) {
      if ((a[k] ?? 0) < lo || (a[k] ?? 0) > hi) return null;
      continue;
    }
    const [s0, s1] = [(lo - (a[k] ?? 0)) / d, (hi - (a[k] ?? 0)) / d];
    t0 = Math.max(t0, Math.min(s0, s1));
    t1 = Math.min(t1, Math.max(s0, s1));
  }
  return t1 - t0 > 0.5 ? [t0, t1] : null;
}

type Box = readonly [number, number, number, number];

/** Plan bounds of a polyline. */
function boxOf(line: readonly Vec2[]): Box {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of line) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

const grow = (b: Box, d: number): Box => [b[0] - d, b[1] - d, b[2] + d, b[3] + d];

/** The smallest plan distance between two boxes (0 when they overlap). */
const boxGap = (a: Box, b: Box): number =>
  dmath.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));

/** Runs of a line (offset `off` from a→b) that stay out of every other carriageway. */
function runs(
  a: Vec2,
  b: Vec2,
  span: readonly [number, number],
  off: number,
  clear: (p: Vec2) => boolean,
): [number, number][] {
  const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
  const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const out: [number, number][] = [];
  let start = -1;
  for (let t = span[0]; t <= span[1] + 1e-9; t += 0.5) {
    const ok = clear([a[0] + ux * t - uy * off, a[1] + uy * t + ux * off]);
    if (ok && start < 0) start = t;
    if ((!ok || t + 0.5 > span[1]) && start >= 0) {
      // To the very end of a clear line: the next leg of the street takes up there.
      const stop = ok ? span[1] : t;
      if (stop - start > 1) out.push([start, stop]);
      start = -1;
    }
  }
  return out;
}

/** A flat strip along a→b from t0 to t1, `off` to the left, `w` wide, `h` tall, base at z. */
function runStrip(
  a: Vec2,
  b: Vec2,
  [t0, t1]: readonly [number, number],
  o: { off: number; w: number; h: number; z: number; color: Vec3; strip?: StripId },
): Mesh {
  const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
  const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const t = (t0 + t1) / 2;
  return place(
    box({
      size: [t1 - t0, o.w, o.h],
      color: o.color,
      strip: o.strip ?? 'plain',
      omit: ['bottom'],
    }),
    {
      at: [a[0] + ux * t - uy * o.off, a[1] + uy * t + ux * o.off, o.z],
      yaw: dmath.atan2(uy, ux),
    },
  );
}

/** A point on the sheet's plain row. */
const PLAIN_UV: Vec2 = [0.5, 0.004];

/** How far from another street's mouth the lanes have worn into the asphalt, metres. */
const WORN_IN = 4;

/** The pieces of one leg of a street whose lanes traffic has worn, and the tone at each point. */
function wornLanes(
  outline: readonly Vec2[],
  leg: { readonly a: Vec2; readonly u: Vec2; readonly from: number; readonly len: number },
  spans: readonly Stretch[],
  width: number,
  open: (s: number) => boolean,
): { pieces: Vec2[][]; tone: (p: Vec2) => Vec3 } {
  const along = (p: Vec2): number =>
    leg.from + (p[0] - leg.a[0]) * leg.u[0] + (p[1] - leg.a[1]) * leg.u[1];
  const aside = (p: Vec2): number => (p[1] - leg.a[1]) * leg.u[0] - (p[0] - leg.a[0]) * leg.u[1];
  const weight = (s: number): number => {
    const span = spans.find((q) => s >= q.from - 1e-6 && s <= q.to + 1e-6);
    if (!span)
      return spans.some((q) => (s > q.to && open(q.to)) || (s < q.from && open(q.from))) ? 1 : 0;
    const start = open(span.from) ? 1 : (s - span.from) / WORN_IN;
    const end = open(span.to) ? 1 : (span.to - s) / WORN_IN;
    return Math.max(0, Math.min(1, start, end));
  };
  const at = [leg.from - 1, leg.from + leg.len + 1];
  for (const q of spans)
    for (const s of [q.from, q.from + WORN_IN, q.to - WORN_IN, q.to])
      if (s > leg.from + 0.01 && s < leg.from + leg.len - 0.01) at.push(s);
  at.sort((p, q) => p - q);
  const cuts = [-width, ...laneCuts(width).slice(1, -1), width];
  const pieces: Vec2[][] = [];
  for (let i = 0; i + 1 < at.length; i++) {
    const [s0 = 0, s1 = 0] = [at[i], at[i + 1]];
    const cross = clip(
      clip(outline, (p) => s0 - along(p)),
      (p) => along(p) - s1,
    );
    if (cross.length < 3) continue;
    const mid = (Math.max(s0, leg.from) + Math.min(s1, leg.from + leg.len)) / 2;
    if (weight(mid) === 0) pieces.push(cross);
    else
      for (let k = 0; k + 1 < cuts.length; k++) {
        const [o0 = 0, o1 = 0] = [cuts[k], cuts[k + 1]];
        const lane = clip(
          clip(cross, (p) => o0 - aside(p)),
          (p) => aside(p) - o1,
        );
        if (lane.length >= 3) pieces.push(lane);
      }
  }
  return {
    pieces,
    tone: (p) => {
      const w = weight(along(p));
      const t = laneTone(aside(p), width);
      return [1 + (t[0] - 1) * w, 1 + (t[1] - 1) * w, 1 + (t[2] - 1) * w];
    },
  };
}

/** A carriageway 4 cm proud of the slab: its top cut along the asphalt's bands (and along its worn
 *  lanes, if it has any), and its bare edges. */
export function carriageway(
  outline: readonly Vec2[],
  color: Vec3,
  lod: Lod,
  lanes?: { readonly pieces: readonly (readonly Vec2[])[]; readonly tone: (p: Vec2) => Vec3 },
): Mesh {
  const bigger = [1, 1.5, 3][lod] ?? 3;
  const h = ROAD_TOP;
  const plain = flatGround(lanes?.pieces ?? [outline], {
    z: h,
    strip: STREET_ASPHALT,
    band: 4 * bigger,
    bigger,
    color,
  });
  const top = lanes
    ? shade(plain, (p, _n, c) => {
        const t = lanes.tone([p[0], p[1]]);
        return [c[0] * t[0], c[1] * t[1], c[2] * t[2]];
      })
    : plain;
  const dark = scale(color, 0.1);
  const mb = new MeshBuilder();
  for (const { a, b, n } of edgesOf(outline)) {
    const [p, q, r, t] = [
      [a[0], a[1], 0],
      [b[0], b[1], 0],
      [b[0], b[1], h],
      [a[0], a[1], h],
    ].map(([x = 0, y = 0, z = 0]) =>
      mb.vertex({ p: [x, y, z], n: [n[0], n[1], 0], uv: PLAIN_UV, color: dark }),
    );
    if (p === undefined || q === undefined || r === undefined || t === undefined) continue;
    mb.tri(p, q, r);
    mb.tri(p, r, t);
  }
  return merge([top, mb.build()]);
}

/**
 * Ground slab (5 ft concrete flags), the asphalt carriageways clipped to it, granite kerbs along
 * both edges (cut at the crossings), what traffic and the utilities leave on them (roadworks.ts) and
 * the lane paint: a dashed centre line and solid parking lines 2.4 m in from each kerb.
 */
/** What the sill (6 cm), the lintel below it (15 cm) and a hand of clean wall take of a pier's height. */
export const SILL_TO_LINTEL = 0.26;

function streets(ctx: BuildContext, s: Site, style: BlockStyle): void {
  const [x0, y0, x1, y1] = s.extent;
  ctx.part(
    'ground',
    merge([
      box({
        size: [x1 - x0, y1 - y0, 0.2],
        at: [(x0 + x1) / 2, (y0 + y1) / 2, -0.2],
        color: style.ground,
        strip: 'concrete',
        omit: ['top', 'bottom'],
      }),
      tiled({
        origin: [x0, y0, 0],
        u: [x1 - x0, 0, 0],
        v: [0, y1 - y0, 0],
        color: style.ground,
        strip: SIDEWALK,
        vMetres: SIDEWALK_BAND,
      }),
    ]),
  );
  const roads: Mesh[] = [];
  const marks: Mesh[] = [];
  const carriageways = s.roads
    .filter((o) => ROAD_WIDTH[o.highway])
    .map((o) => ({ road: o, box: boxOf(o.line), keep: (ROAD_WIDTH[o.highway] ?? 0) / 2 + 1 }));
  for (const r of s.roads) {
    const width = ROAD_WIDTH[r.highway];
    if (!width) continue;
    // Clear of every OTHER carriageway (plus a 1 m kerb return): kerbs and paint stop there.
    const others = carriageways.filter((o) => o.road !== r);
    const path = pathOf(r.line);
    const free = (p: Vec2): boolean =>
      p[0] > x0 &&
      p[0] < x1 &&
      p[1] > y0 &&
      p[1] < y1 &&
      others.every((o) => distToLine(p, o.road.line) > o.keep);
    const spans = stretches(path, width, free);
    const works = roadworks(path, spans, width, {
      rng: ctx.rng.fork(`roadworks_${s.roads.indexOf(r)}`),
      color: style.road,
      lod: ctx.lod,
    });
    marks.push(...works.meshes);
    // A stretch that ends at the slab's rim is cut there, not worn out.
    const atRim = (d: number): boolean => {
      const { p } = path.at(d);
      return Math.min(p[0] - x0, x1 - p[0], p[1] - y0, y1 - p[1]) < 0.8;
    };
    let from = 0;
    for (let i = 0; i + 1 < r.line.length; i++) {
      const a = r.line[i] ?? [0, 0];
      const b = r.line[i + 1] ?? a;
      const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.05) continue;
      // Only carriageways whose box comes within reach of this segment's samples (they lie in its
      // box grown by the kerb offset and a sample step) can stop a run: the rest are clear by box.
      const reach = grow(boxOf([a, b]), width / 2 + 0.6);
      const near = others.filter((o) => boxGap(o.box, reach) <= o.keep);
      const clear = (p: Vec2): boolean => near.every((o) => distToLine(p, o.road.line) > o.keep);
      const painted = (p: Vec2): boolean => clear(p) && !isBare(p, works.bare);
      const [nx, ny] = [(-(b[1] - a[1]) / len) * (width / 2), ((b[0] - a[0]) / len) * (width / 2)];
      let poly: Vec2[] = [
        [a[0] - nx, a[1] - ny],
        [b[0] - nx, b[1] - ny],
        [b[0] + nx, b[1] + ny],
        [a[0] + nx, a[1] + ny],
      ];
      for (const f of [
        (p: Vec2) => x0 - p[0],
        (p: Vec2) => p[0] - x1,
        (p: Vec2) => y0 - p[1],
        (p: Vec2) => p[1] - y1,
      ])
        poly = clip(poly, f);
      const u: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      if (poly.length >= 3)
        roads.push(
          carriageway(
            poly,
            style.road,
            ctx.lod,
            ctx.lod < 2 ? wornLanes(poly, { a, u, from, len }, spans, width, atRim) : undefined,
          ),
        );
      from += len;
      for (const side of [-1, 1]) {
        const off = side * (width / 2 + 0.09);
        const span = inside(a, b, s.extent, 0.3);
        if (!span) continue;
        for (const run of runs(a, b, span, off, clear)) {
          marks.push(
            runStrip(a, b, run, { off, w: 0.18, h: 0.12, z: 0, color: KERB, strip: 'stone' }),
          );
        }
        const line = side * (width / 2 - 2.4);
        if (width >= 9)
          for (const run of runs(a, b, span, line, painted))
            marks.push(
              runStrip(a, b, run, {
                off: line,
                w: 0.12,
                h: 0.004,
                z: 0.039,
                color: scale(PAINT, 0.8),
              }),
            );
      }
      const span = inside(a, b, s.extent, 0.5);
      if (!span) continue;
      for (const [r0, r1] of runs(a, b, span, 0, painted))
        for (let t = r0; t + 3 <= r1; t += 9) {
          const color = fadedPaint(
            a[0] + (b[0] - a[0]) * (t / len),
            a[1] + (b[1] - a[1]) * (t / len),
          );
          if (color)
            marks.push(runStrip(a, b, [t, t + 3], { off: 0, w: 0.12, h: 0.004, z: 0.039, color }));
        }
    }
  }
  if (roads.length) ctx.part('streets', merge([...roads, ...marks]));
}

/**
 * Does this edge face a street? Its outward probe (3 m out) is in the open and either near a
 * mapped carriageway or near the slab's edge (the block's other streets run just outside the
 * pinned bbox); rear-yard faces are deep inside the block.
 */
const onStreet = (e: Edge, s: Site): boolean => {
  const q = along(e, e.len / 2, 3);
  if (s.plans.some((p) => inPoly(q, p.ring))) return false;
  const [x0, y0, x1, y1] = s.extent;
  const rim = Math.min(q[0] - x0, x1 - q[0], q[1] - y0, y1 - q[1]);
  return (
    rim < 9 || s.roads.some((r) => distToLine(q, r.line) < (ROAD_WIDTH[r.highway] ?? 0) / 2 + 5)
  );
};

/** Footprint pulled 3 cm toward its centroid: the hidden cap under the roof band. */
function shrink(ring: readonly Vec2[], d: number): Vec2[] {
  const c: Vec2 = [
    ring.reduce((s, p) => s + p[0], 0) / ring.length,
    ring.reduce((s, p) => s + p[1], 0) / ring.length,
  ];
  return ring.map((p) => {
    const l = dmath.hypot(p[0] - c[0], p[1] - c[1]) || 1;
    return [p[0] - ((p[0] - c[0]) / l) * d, p[1] - ((p[1] - c[1]) / l) * d];
  });
}

/** The triangles of `m` whose normal faces up (vertices compacted): a prism's top cap alone. */
function topFaces(m: Mesh): Mesh {
  const ids: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3)
    if ((m.normals[(m.indices[t] ?? 0) * 3 + 2] ?? 0) > 0.5)
      ids.push(m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0);
  const map = new Map<number, number>();
  for (const i of ids) if (!map.has(i)) map.set(i, map.size);
  const pick = (a: Float32Array, k: number): Float32Array => {
    const out = new Float32Array(map.size * k);
    for (const [from, to] of map) out.set(a.subarray(from * k, from * k + k), to * k);
    return out;
  };
  return {
    positions: pick(m.positions, 3),
    normals: pick(m.normals, 3),
    uvs: pick(m.uvs, 2),
    colors: pick(m.colors, 3),
    indices: Uint32Array.from(ids, (i) => map.get(i) ?? 0),
  };
}

/** One building: walls, cap, roof band, cornices, windows and its facade pieces. */
function building(
  ctx: BuildContext,
  p: CityBuildingPlan,
  s: Site,
  style: BlockStyle,
  rng: Rng,
): void {
  const lod: Lod = ctx.lod;
  const name = `b${p.id}`;
  const wallH = p.height - ROOF_BAND;
  const top = p.base + wallH;
  const strip = wallStrip(style, p.wall);
  const age = rng.range(0.2, 1);
  const trim = TRIMS[p.seed % TRIMS.length] ?? TRIMS[0] ?? [1, 1, 1];
  const edges = edgesOf(p.ring);
  const street = new Set(
    edges.filter((e) => !p.party[e.i] && e.len > 2 && onStreet(e, s)).map((e) => e.i),
  );
  const tall = p.floors >= 4;
  const shops = new Set<number>();
  const stoops = new Map<number, number>();
  const escapes = new Map<number, number>();
  for (const e of edges) {
    if (!street.has(e.i)) continue;
    const r = rng.next();
    if (r < (tall ? 0.85 : 0.55) && e.len > 4) shops.add(e.i);
    else if (!tall && p.floors >= 3 && e.len > 4.5) stoops.set(e.i, rng.range(1.6, e.len - 1.6));
    if (tall && !shops.has(e.i) && e.len > 6 && rng.next() < 0.7) escapes.set(e.i, e.len / 2);
    else if (tall && shops.has(e.i) && e.len > 9 && rng.next() < 0.5) escapes.set(e.i, e.len * 0.6);
  }

  // ---- walls: every edge at true scale (brick 75 mm courses), one face per edge.
  const walls: Mesh[] = [];
  // Faces of one band (every face far; side and rear walls at LOD1) have vertex rows only at
  // their foot and top: they take the wall's mean wear, not the black of its two ends.
  const coarse: Mesh[] = [];
  const sootRng = rng.fork('soot');
  for (const e of edges) {
    const near = lod === 0 && street.has(e.i);
    const one = lod === 2 || (lod === 1 && !street.has(e.i));
    const rows = farRows(wallH, !p.party[e.i]);
    const stucco = one && strip.far === 'concrete';
    const wall = tiled({
      origin: [e.a[0], e.a[1], 0],
      u: [e.b[0] - e.a[0], e.b[1] - e.a[1], 0],
      v: [0, 0, wallH],
      color: stucco ? stuccoFar(p.wall) : one ? farMasonry(p.wall, strip.far) : p.wall,
      // Street faces at true scale up close, on the same bond painted over 2.7 m bands at LOD1;
      // side and rear walls in 2.7 m bands at LOD0, in a few tall ones from LOD1 on, far every face
      // (the same mean colour), in masonry too far off to count its bricks.
      strip: near ? strip.near : stucco ? 'plain' : one ? FAR_WALL : strip.far,
      ...(one
        ? { vMetres: wallH / rows + 0.01 }
        : near
          ? {}
          : // A 1.1 m first band, so the street grime has a vertex row to end at.
            { vMetres: FAR_BAND, vOffset: FAR_BAND - 1.1 }),
    });
    if (one) coarse.push(stucco ? wall : evenly(wall, wallH / rows / FAR_ROW));
    else walls.push(wall);
    // Soot runs under the cornice on the street faces (LOD0/1; far, the soot band alone).
    if (lod < 2 && street.has(e.i) && wallH > 6)
      walls.push(
        ...sootRuns(sootRng, e, {
          top: wallH - CORNICE,
          wall: p.wall,
          strip: near ? strip.near : strip.far,
        }),
      );
  }
  // The hidden cap under the roof band: the footprint read from above (and its silhouette),
  // its top face only, flush with the band's underside. Far, the roof band alone carries both.
  if (lod < 2)
    walls.push(
      place(
        topFaces(
          prism({
            profile: shrink(p.ring, 0.03),
            depth: 0.02,
            centred: false,
            color: p.wall,
            strip: 'plain',
          }),
        ),
        { at: [0, 0, wallH - 0.02] },
      ),
    );
  const wear = { base: 0, top: wallH, age };
  const wallRng = rng.fork('wall');
  const worn = facadeWear(wallRng, wear);
  ctx.part(
    name,
    merge([
      ...(walls.length ? [shade(merge(walls), worn)] : []),
      ...(coarse.length ? [shade(merge(coarse), facadeWear(wallRng, { ...wear, far: true }))] : []),
    ]),
    { at: [0, 0, p.base] },
  );

  // ---- roof band with patches, bulkhead and water tank. Each roof has its own finish, as on
  // the aerials: black tar, a silver aluminium coating, or pale ballast gravel (one tar tone for
  // every roof read as a single dark slab from above).
  const roofTone = rng.range(0.8, 1.2);
  const finish = rng.next();
  const base: Vec3 = finish < 0.45 ? style.roof : finish < 0.8 ? SILVER_ROOF : GRAVEL_ROOF;
  const roofC: Vec3 = [base[0] * roofTone, base[1] * roofTone, base[2] * roofTone];
  const roof: Mesh[] = [
    prism({ profile: p.ring, depth: ROOF_BAND, centred: false, color: roofC, strip: 'concrete' }),
  ];
  const c: Vec2 = [
    p.ring.reduce((t, q) => t + q[0], 0) / p.ring.length,
    p.ring.reduce((t, q) => t + q[1], 0) / p.ring.length,
  ];
  const fits = (q: Vec2, r: number): boolean =>
    [
      [r, r],
      [-r, r],
      [r, -r],
      [-r, -r],
    ].every(([dx = 0, dy = 0]) => inPoly([q[0] + dx, q[1] + dy], p.ring)) &&
    edges.every((e) => distToLine(q, [e.a, e.b]) > r + 0.4);
  // Patches (LOD0/1) and vents (LOD0) draw from their own streams, so later draws (cornice
  // depth) match on every LOD. A patch is a fresh sheet of membrane: blacker new tar on a grey
  // roof, a fresh silver coat on a dark one, each a few metres across, so no roof is one colour.
  const patchRng = rng.fork('roof_patches');
  const [rx0, ry0, rx1, ry1] = [
    Math.min(...p.ring.map((q) => q[0])),
    Math.min(...p.ring.map((q) => q[1])),
    Math.max(...p.ring.map((q) => q[0])),
    Math.max(...p.ring.map((q) => q[1])),
  ];
  const spot = (r: Rng): Vec2 => [r.range(rx0, rx1), r.range(ry0, ry1)];
  if (lod < 2)
    for (let k = 0; k < 9; k++) {
      const q = spot(patchRng);
      const [w, d] = [patchRng.range(1.5, 5), patchRng.range(1.5, 5)];
      const g = patchRng.next() < 0.5 ? patchRng.range(0.4, 0.65) : patchRng.range(1.35, 1.8);
      if (!fits(q, Math.max(w, d) / 2)) continue;
      roof.push(
        box({
          size: [w, d, 0.02],
          at: [q[0], q[1], ROOF_BAND - 0.008],
          color: [
            Math.min(0.8, roofC[0] * g),
            Math.min(0.8, roofC[1] * g),
            Math.min(0.8, roofC[2] * g),
          ],
          strip: 'concrete',
          omit: ['bottom'],
        }),
      );
    }
  // Vents stand on the roof, above its tagged height: they go with the rooftop structures.
  const vents: Mesh[] = [];
  const ventRng = rng.fork('roof_vents');
  if (lod === 0)
    for (let k = 0; k < 4; k++) {
      const q = spot(ventRng);
      const h = ventRng.range(0.4, 0.9);
      if (!fits(q, 0.5)) continue;
      vents.push(
        box({
          size: [0.5, 0.5, h],
          at: [q[0], q[1], ROOF_BAND - 0.01],
          color: [0.55, 0.55, 0.53],
          strip: 'aluminium',
          omit: ['bottom'],
        }),
      );
    }
  // Rooftop structures stand on the roof but are not the tagged height: their own part.
  const rooftop: Mesh[] = [...vents];
  if (p.floors >= 3 && lod < 2 && fits(c, 1.6))
    rooftop.push(
      box({
        size: [2.4, 2.8, 2.5],
        at: [c[0], c[1], ROOF_BAND - 0.01],
        color: p.wall,
        strip: strip.far,
      }),
    );
  {
    const q = tankAt(p);
    if (q) {
      const legs = 1.8;
      const tank: Mesh[] = [];
      if (lod < 2)
        for (const [dx, dy] of [
          [1, 1],
          [-1, 1],
          [1, -1],
          [-1, -1],
        ] as const)
          tank.push(
            box({
              size: [0.14, 0.14, legs],
              at: [q[0] + dx * 1.0, q[1] + dy * 1.0, ROOF_BAND - 0.01],
              color: IRON_BLACK,
              strip: 'steel_painted',
              omit: ['bottom'],
            }),
          );
      // Far: one block for the stand and its deck, the tank bearing on its top.
      else
        tank.push(
          box({
            size: [1.6, 1.6, legs + 0.15],
            at: [q[0], q[1], ROOF_BAND - 0.01],
            color: IRON_BLACK,
          }),
        );
      if (lod < 2)
        tank.push(
          box({
            size: [2.3, 2.3, 0.15],
            at: [q[0], q[1], ROOF_BAND + legs - 0.01],
            color: IRON_BLACK,
            strip: 'steel_painted',
          }),
        );
      const z0 = ROOF_BAND + legs + 0.13;
      tank.push(
        place(
          lathe({
            profile: [
              [0, 0],
              [1.45, 0],
              [1.5, 3.0],
              [1.62, 3.0],
              [0, 4.0],
            ],
            segments: ctx.pick([8, 6, 6]),
            color: [0.42, 0.36, 0.3],
            strip: 'wood_weathered',
          }),
          { at: [q[0], q[1], z0] },
        ),
      );
      rooftop.push(...tank);
    }
  }
  ctx.part(`${name}_roof`, shade(merge(roof), roofWear(rng.fork('roof'))), { at: [0, 0, top] });
  if (rooftop.length) ctx.part(`rooftop_${p.id}`, merge(rooftop), { at: [0, 0, top] });

  // ---- cornices on the street edges (all LODs but the far one).
  if (lod < 2) {
    const depth = rng.range(0.45, 0.8);
    const paint = CORNICE_PAINT[p.seed % CORNICE_PAINT.length] ?? trim;
    const corn: Mesh[] = [];
    for (const e of edges) {
      if (!street.has(e.i)) continue;
      corn.push(
        place(
          box({
            size: [depth + 0.05, e.len, CORNICE],
            at: [depth / 2 - 0.025, e.len / 2, -CORNICE],
            color: paint,
            strip: 'wood_painted',
          }),
          { at: [e.a[0], e.a[1], 0], yaw: e.yaw },
        ),
      );
      if (lod === 0)
        // Frieze under the cornice and its brackets every ~4.8 m.
        corn.push(
          place(
            merge([
              box({
                size: [0.1, e.len, 0.35],
                at: [0.025, e.len / 2, -CORNICE - 0.35],
                color: paint,
                strip: 'wood_painted',
                omit: ['back', 'top'],
              }),
              ...Array.from({ length: brackets(e.len) }, (_, k) =>
                box({
                  size: [depth - 0.05, 0.12, 0.3],
                  at: [
                    (depth - 0.05) / 2,
                    0.15 + ((e.len - 0.3) * k) / (brackets(e.len) - 1),
                    -CORNICE - 0.3,
                  ],
                  color: paint,
                  strip: 'wood_painted',
                  // Back in the frieze, top under the cornice: never seen.
                  omit: ['back', 'top'],
                }),
              ),
            ]),
            { at: [e.a[0], e.a[1], 0], yaw: e.yaw },
          ),
        );
    }
    if (corn.length) ctx.part(`${name}_cornice`, merge(corn), { at: [0, 0, top] });
  }

  // ---- windows: the plan's slots, less those behind shopfronts and stoop doors. Framed sashes
  // at LOD0 (stone sills and lintels on the street faces), decals at LOD1 on the street faces
  // and a painted row of them to a storey on the others. Far, every open face keeps those rows.
  const fh = p.floorHeight;
  const wins: Mesh[] = [];
  const streakRng = rng.fork('streaks');
  const stains: Mesh[] = [];
  const slots = cityWindows(p);
  const edgeOf = (w: CityInstance): Edge | undefined =>
    edges.find(
      (g) => Math.abs(g.yaw - w.yaw) < 1e-9 && distToLine([w.at[0], w.at[1]], [g.a, g.b]) < 0.01,
    );
  /** A face whose storeys are a quad each: past LOD0, since up close every face has framed sashes. */
  const banded = (e: Edge): boolean =>
    !p.party[e.i] && e.len >= 3 && (lod === 2 || (lod === 1 && !street.has(e.i)));
  /** `t0`..`t1` metres along `e` and from `z` up to `z + h`, 1 cm proud. */
  const storey = (
    e: Edge,
    [t0, t1]: Vec2,
    [z, h]: Vec2,
    look: { color: Vec3; strip: StripId },
  ): Mesh => {
    const o = along(e, t0, 0.01);
    return tiled({
      origin: [o[0], o[1], z],
      u: [e.u[0] * (t1 - t0), e.u[1] * (t1 - t0), 0],
      v: [0, 0, h],
      vMetres: 100,
      ...look,
    });
  };
  const rows: Mesh[] = [];
  for (const e of edges.filter(banded)) {
    if (shops.has(e.i))
      wins.push(
        storey(e, [0.4, e.len - 0.4], [fh * PANE.foot, fh * PANE.high], {
          color: [0.05, 0.06, 0.07],
          strip: 'glass',
        }),
      );
    const mine = slots.filter((w) => edgeOf(w) === e);
    for (const z of new Set(mine.map((w) => w.at[2] - p.base))) {
      if (z < fh && shops.has(e.i)) continue;
      const row = mine.filter((w) => w.at[2] - p.base === z);
      const h = (row[0]?.scale[2] ?? 0) / PANE.high;
      const mids = row.map((w) => (w.at[0] - e.a[0]) * e.u[0] + (w.at[1] - e.a[1]) * e.u[1]);
      // Where a neighbour's wall stands against the face the row is broken off.
      const runs: number[][] = [];
      for (const t of mids.toSorted((a, b) => a - b)) {
        const run = runs.at(-1);
        if (run && t - (run.at(-1) ?? t) < p.bay * 1.5) run.push(t);
        else runs.push([t]);
      }
      for (const run of runs) {
        const [t0, t1] = [(run[0] ?? 0) - p.bay / 2, (run.at(-1) ?? 0) + p.bay / 2];
        rows.push(
          glazed(
            storey(e, [t0, t1], [z - h * SURROUND, h * (PANE.high + 2 * SURROUND)], {
              color: farWall(p.wall, strip.far),
              strip: FAR_WINDOWS,
            }),
            run.length,
            e.i + Math.round(z / fh) * 3,
          ),
        );
      }
    }
  }
  if (rows.length)
    wins.push(shade(merge(rows), facadeWear(rng.fork('rows'), { ...wear, far: true })));
  if (lod < 2) {
    for (const w of slots) {
      const e = edgeOf(w);
      if (e && banded(e)) continue;
      const floor0 = w.at[2] < p.base + fh;
      if (e && floor0 && shops.has(e.i)) continue;
      if (e && floor0 && stoops.has(e.i)) {
        const t = (w.at[0] - e.a[0]) * e.u[0] + (w.at[1] - e.a[1]) * e.u[1];
        if (Math.abs(t - (stoops.get(e.i) ?? 0)) < 1.5) continue;
      }
      const ww = w.scale[1];
      const onFront = !!e && street.has(e.i);
      const sill = lod === 0 && onFront && !floor0;
      // Every upper window up close streaks the wall under it (side and rear faces too: the
      // hero corner looks at walls on the slab's rim, which no mapped street runs past).
      const streak = lod === 0 && !floor0;
      // Side and rear walls take the flat sash decal (as at LOD1): their triangles pay for the
      // sill streaks on the street faces, where the wear reads.
      const at = { at: [w.at[0], w.at[1], w.at[2] - p.base] as Vec3, yaw: w.yaw };
      wins.push(place(sashWindow(ww, w.scale[2], trim, lod, sill, !onFront), at));
      // Every sill its own, none longer than the wall down to the lintel of the window below: longer
      // ones hung over its panes. Every window throws the same dice, streaked or not.
      if (streak && e) {
        const runs = sillRuns(streakRng, ww, fh - w.scale[2] - SILL_TO_LINTEL);
        if (runs.length)
          stains.push(
            place(
              place(
                sillStains(runs, {
                  wall: p.wall,
                  // The far bond is the near one on a band tall enough for the longest run.
                  strip: strip.far,
                  t: (w.at[0] - e.a[0]) * e.u[0] + (w.at[1] - e.a[1]) * e.u[1],
                  z: w.at[2] - p.base - 0.06 + (onFront ? 0 : FAR_BAND - 1.1),
                  ...bondOf(strip.far),
                }),
                { at: [-0.004, 0, -0.06] },
              ),
              at,
            ),
          );
      }
    }
  }
  // They end in the colour the wall has there, sooty as it is.
  if (stains.length) wins.push(shade(merge(stains), worn));
  if (wins.length) ctx.part(`${name}_windows`, merge(wins), { at: [0, 0, p.base] });

  // ---- street-level and fire-escape pieces.
  const extras: Mesh[] = [];
  for (const e of edges) {
    const at = { at: [e.a[0], e.a[1], 0] as Vec3, yaw: e.yaw };
    if (shops.has(e.i) && lod < 2)
      extras.push(
        place(place(shopfront(e.len - 0.6, fh, p.seed + e.i, lod), { at: [0, 0.3, 0] }), at),
      );
    const sy = stoops.get(e.i);
    if (sy !== undefined && lod === 0)
      extras.push(place(place(stoop(trim, lod), { at: [0, sy, 0] }), at));
    // Fire escapes are LOD0 only: their rails are sub-pixel at LOD1 distance.
    const fy = escapes.get(e.i);
    if (fy !== undefined && lod === 0)
      extras.push(
        place(
          place(fireEscape(Math.min(3.2, e.len - 1), p.floors, fh, lod), { at: [0, fy, 0] }),
          at,
        ),
      );
  }
  if (extras.length)
    ctx.part(`${name}_street`, shade(merge(extras), streetWear(rng.fork('street'), 0)), {
      at: [0, 0, p.base],
    });
}

export function buildBlock(
  ctx: BuildContext,
  buildings: readonly OsmBuilding[],
  roads: readonly OsmRoad[],
  style: BlockStyle,
): void {
  const plans = cityPlan(buildings, { walls: style.walls, floorHeight: style.floorHeight });
  const pts = plans.flatMap((p) => p.ring);
  const extent = [
    Math.min(...pts.map((p) => p[0])) - 4,
    Math.min(...pts.map((p) => p[1])) - 4,
    Math.max(...pts.map((p) => p[0])) + 4,
    Math.max(...pts.map((p) => p[1])) + 4,
  ] as const;
  const site: Site = { plans, extent, roads };
  streets(ctx, site, style);
  trees(ctx, { rings: plans.map((p) => p.ring), extent, roads });
  for (const p of plans) building(ctx, p, site, style, ctx.rng.fork(`b${p.id}`));
}

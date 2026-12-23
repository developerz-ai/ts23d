// Warden Hall walls from the cell plan: LOD0 lays every block (running bond, chamfered round its
// outward face only, tone jitter; faces buried against a neighbour are left out), LOD1 merges each
// column's runs into one box, LOD2 one box per course pair along each side, every other pair a
// shade darker so the coursing survives as 1 m value stripes. Holes, ragged tops and the gate
// opening come from the plan, so all three LODs agree on what is standing. Plus the plinth with
// its nosed steps, pilasters between bays and framed windows (stone jambs, head and sill, a
// timber casement of six lights, lamplit or dark).

import {
  box,
  DEFAULT_SHEET,
  dmath,
  type Lod,
  type Mesh,
  MeshBuilder,
  merge,
  place,
  prism,
  type Rng,
  type StripId,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { tessellate } from '../_lib/finish/finish.ts';
import { cut, facets, type Plane } from '../_lib/rts/facets.ts';
import { BONE, BONE_DARK, pebble, SLATE, SOOT } from '../_lib/rts/style.ts';
import { projectStripUV } from '../_lib/terrain/strip-inset.ts';
import {
  ARRIS,
  type Bay,
  BROKEN_PLINTH,
  bayTop,
  COLS,
  COURSE,
  GATE_HALF,
  HALF_X,
  HALF_Y,
  PLINTH,
  PLINTH_OUT,
  ROWS,
  WALL_T,
} from './plan.ts';
import { type RainStain, stainGrid, stainTone } from './rain.ts';
import { CORE, JOINT } from './stone.ts';

type Face = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';

/** The box faces that point along the bay (toward its start, toward its end). */
function ends(b: Bay): [Face, Face] {
  if (b.dir[0] > 0) return ['back', 'front'];
  if (b.dir[0] < 0) return ['front', 'back'];
  return b.dir[1] > 0 ? ['right', 'left'] : ['left', 'right'];
}

/** An axis-aligned block: `t0..t1` along the bay, rows r0..r1, full wall thickness. */
function block(
  b: Bay,
  t0: number,
  t1: number,
  r0: number,
  r1: number,
  color: Vec3,
  bevel: number,
  strip: StripId = 'concrete',
  omit: readonly Face[] = [],
): Mesh {
  const mid = (t0 + t1) / 2;
  const at: Vec3 = [
    b.origin[0] + b.dir[0] * mid,
    b.origin[1] + b.dir[1] * mid,
    b.origin[2] + r0 * COURSE,
  ];
  const along = t1 - t0;
  const size: Vec3 =
    b.dir[0] !== 0 ? [along, WALL_T, (r1 - r0) * COURSE] : [WALL_T, along, (r1 - r0) * COURSE];
  return box({ size, at, color, strip, bevel, omit });
}

/** The box face that looks out of the wall on bay b. */
function outward(b: Bay): Face {
  return b.out[0] > 0 ? 'front' : b.out[0] < 0 ? 'back' : b.out[1] > 0 ? 'left' : 'right';
}

const OPPOSITE: Record<Face, Face> = {
  front: 'back',
  back: 'front',
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
};
const opposite = (f: Face): Face => OPPOSITE[f];

/** Value of a chamfer at the arris the weather keeps clean (deep in the joint: `JOINT`). */
const WORN = 1.1;
const shade = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];

/**
 * LOD0 dressed block: chamfered only round its outward face (the arrises the camera sees, where
 * neighbours meet in a V joint), flat everywhere else. A fully bevelled box keeps its 12 chamfers
 * even on faces buried in the wall: 36–44 triangles a block against 10–20 here, same silhouette.
 */
function dressed(
  b: Bay,
  t0: number,
  t1: number,
  r: number,
  color: Vec3,
  bev: number,
  omit: readonly Face[],
  stains: readonly RainStain[] = [],
): Mesh {
  const keep = outward(b);
  const body = block(b, t0, t1, r, r + 1, color, 0, 'concrete', [...omit, keep]);
  // Pull the body's outward face back by the chamfer depth: the frustum below closes it.
  const o = b.out;
  const shift = (m: Mesh): Mesh => {
    const positions = new Float32Array(m.positions);
    const k = keep === 'front' || keep === 'left' ? 1 : -1;
    const axis = b.out[0] !== 0 ? 0 : 1;
    const face = (b.origin[axis] ?? 0) + (k * WALL_T) / 2;
    for (let i = axis; i < positions.length; i += 3)
      if (Math.abs((positions[i] ?? 0) - face) < 1e-5) positions[i] = face - k * bev;
    return { ...m, positions };
  };
  const z0 = (b.origin[2] ?? 0) + r * COURSE;
  const z1 = z0 + COURSE;
  const rect = stripRect('concrete');
  const P = (t: number, z: number, d: number): Vec3 => [
    b.origin[0] + b.dir[0] * t + o[0] * d,
    b.origin[1] + b.dir[1] * t + o[1] * d,
    z,
  ];
  const f = WALL_T / 2;
  const outer = [P(t0, z0, f - bev), P(t1, z0, f - bev), P(t1, z1, f - bev), P(t0, z1, f - bev)];
  const inner = [
    P(t0 + bev, z0 + bev, f),
    P(t1 - bev, z0 + bev, f),
    P(t1 - bev, z1 - bev, f),
    P(t0 + bev, z1 - bev, f),
  ];
  const tOf = [t0, t1, t1, t0, t0 + bev, t1 - bev, t1 - bev, t0 + bev];
  const zOf = [z0, z0, z1, z1, z0 + bev, z0 + bev, z1 - bev, z1 - bev];
  const all = [...outer, ...inner];
  const mb = new MeshBuilder();
  /** `joint`: a chamfer runs from the shadow in the joint out to a worn, paler arris. */
  const quad = (ids: readonly number[], joint = false): void => {
    const [i0 = 0, i1 = 0, i2 = 0] = ids;
    const p0 = all[i0] ?? [0, 0, 0];
    const p1 = all[i1] ?? [0, 0, 0];
    const p2 = all[i2] ?? [0, 0, 0];
    const u: Vec3 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const v: Vec3 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    let n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = dmath.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
    // Every face of the frustum looks out of the wall: flip the winding if this one does not.
    const flip = n[0] * o[0] + n[1] * o[1] < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    const vs = ids.map((i) =>
      mb.vertex({
        p: all[i] ?? [0, 0, 0],
        n,
        uv: [
          rect.u0 + (((tOf[i] ?? 0) - t0) / rect.metres) * (rect.u1 - rect.u0),
          rect.v0 + (((zOf[i] ?? 0) - z0) / COURSE) * (rect.v1 - rect.v0),
        ],
        color: shade(
          stainTone(color, stains, tOf[i] ?? 0, zOf[i] ?? 0),
          joint ? (i < 4 ? JOINT : WORN) : 1,
        ),
      }),
    );
    const [w0 = 0, w1 = 0, w2 = 0, w3 = 0] = vs;
    if (flip) mb.quad(w0, w3, w2, w1);
    else mb.quad(w0, w1, w2, w3);
  };
  // The outward face: one quad, or a fine grid where a stain runs over it (D591).
  const g = stainGrid(stains, t0 + bev, t1 - bev, z0 + bev, z1 - bev);
  if (g.ts.length === 2 && g.zs.length === 2) quad([4, 5, 6, 7]);
  else {
    const n: Vec3 = [o[0], o[1], 0];
    const id = g.zs.map((z) =>
      g.ts.map((t) =>
        mb.vertex({
          p: P(t, z, f),
          n,
          uv: [
            rect.u0 + ((t - t0) / rect.metres) * (rect.u1 - rect.u0),
            rect.v0 + ((z - z0) / COURSE) * (rect.v1 - rect.v0),
          ],
          color: stainTone(color, stains, t, z),
        }),
      ),
    );
    // Wound like the single quad: t along the bay, z up; flipped where that looks into the wall.
    const ccw = b.dir[0] * o[1] - b.dir[1] * o[0] < 0;
    for (let j = 0; j + 1 < g.zs.length; j++)
      for (let i = 0; i + 1 < g.ts.length; i++) {
        const a = id[j]?.[i] ?? 0;
        const bb = id[j]?.[i + 1] ?? 0;
        const c = id[j + 1]?.[i + 1] ?? 0;
        const d = id[j + 1]?.[i] ?? 0;
        if (ccw) mb.quad(a, bb, c, d);
        else mb.quad(a, d, c, bb);
      }
  }
  quad([0, 1, 5, 4], true);
  quad([1, 2, 6, 5], true);
  quad([2, 3, 7, 6], true);
  quad([3, 0, 4, 7], true);
  return merge([shift(body), mb.build()]);
}

const has = (b: Bay, r: number, c: number): boolean => b.cells[r]?.[c] === true;

/**
 * A block the breach runs through: `torn` names its open ends. Each lost a wedge from there to its top,
 * split off in two or three flat faces, pale inside; its sound faces stay the wall's.
 */
function torn(
  b: Bay,
  t0: number,
  t1: number,
  r: number,
  skin: Vec3,
  open: { readonly start: boolean; readonly end: boolean },
  rng: Rng,
): Mesh {
  const [along, half] = [t1 - t0, COURSE / 2];
  const h: Vec3 = b.dir[0] !== 0 ? [along / 2, WALL_T / 2, half] : [WALL_T / 2, along / 2, half];
  const planes: Plane[] = [];
  for (const [on, way] of [
    [open.start, -1],
    [open.end, 1],
  ] as const) {
    if (!on) continue;
    // One face sweeps back through the wall, one leans up over the bed below, one takes the corner.
    for (const [side, up, keep] of [
      [rng.range(-0.45, 0.45), rng.range(0.15, 0.6), rng.range(0.45, 0.8)],
      [rng.range(0.5, 1), rng.range(-0.3, 0.2), rng.range(0.55, 0.9)],
      [-rng.range(0.4, 0.9), rng.range(0.3, 0.9), rng.range(0.6, 0.95)],
    ] as const) {
      const n: Vec3 = [b.dir[0] * way + b.out[0] * side, b.dir[1] * way + b.out[1] * side, up];
      const l = dmath.hypot(...n);
      const u: Vec3 = [n[0] / l, n[1] / l, n[2] / l];
      // Through a point `keep` of the way to the open end, so the end in the wall stays whole.
      const p = (along / 2) * way * (2 * keep - 1);
      const through = u[0] * b.dir[0] * p + u[1] * b.dir[1] * p;
      // Never past the far end's own corners: the sound stone there has no face of its own behind it.
      const whole =
        -(u[0] * b.dir[0] + u[1] * b.dir[1]) * way * (along / 2) +
        Math.abs(u[0] * b.out[0] + u[1] * b.out[1]) * (WALL_T / 2) +
        Math.abs(u[2]) * half;
      planes.push({ n: u, d: Math.max(through, whole) });
    }
  }
  const mid = (t0 + t1) / 2;
  const m = facets(cut(h, planes), {
    rim: 0,
    strip: 'concrete',
    color: (_, n) => {
      const split = Math.max(Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])) < 0.999;
      return split ? shade(CORE, rng.range(0.86, 1.06)) : shade(skin, 0.94);
    },
  });
  return projectStripUV(
    place(m, {
      at: [
        b.origin[0] + b.dir[0] * mid,
        b.origin[1] + b.dir[1] * mid,
        b.origin[2] + r * COURSE + half,
      ],
    }),
    'concrete',
    1,
  );
}

/** Every cell under t0..t1 present in row r (so a face against that row is buried). */
function covered(b: Bay, r: number, t0: number, t1: number): boolean {
  const w = b.len / COLS;
  for (let c = Math.floor(t0 / w + 1e-6); c < Math.ceil(t1 / w - 1e-6); c++)
    if (!has(b, r, c)) return false;
  return true;
}

/**
 * Whether a stone stands in row r at `t` along bay `b`, looked up in the next bay of the same wall past
 * its ends; the corners count as standing (another wall butts there), and so does the gate's opening.
 */
const neighbour =
  (list: readonly Bay[], b: Bay, corner = true) =>
  (r: number, t: number): boolean => {
    const [side, k] = b.id.split('_');
    const past = t < 0 ? -1 : t > b.len ? 1 : 0;
    const on = past === 0 ? b : list.find((x) => x.id === `${side}_${Number(k) + past}`);
    if (!on) return corner;
    const c = Math.floor((t - past * b.len) / (b.len / COLS));
    return has(on, r, c) || (corner && (on.doorCols[c] ?? false));
  };

/** LOD0: every block in running bond (odd rows offset half a block). */
function blocks(
  b: Bay,
  rng: Rng,
  stains: readonly RainStain[] = [],
  /** Is there a stone at `t` along this bay, or past its ends in the next one, in row r? */
  beside: (r: number, t: number) => boolean = () => false,
  /** A broken wall: the same, but where another wall or the gate begins nothing is torn. */
  stood?: (r: number, t: number) => boolean,
): Mesh[] {
  const hurt = rng.fork(`torn_${b.id}`);
  const w = b.len / COLS;
  const out: Mesh[] = [];
  const [start, end] = ends(b);
  const lay = (t0: number, t1: number, r: number): void => {
    // Dressed stone: every block its own value and warmth (±12%), one in ten from a darker bed.
    const k = rng.range(0.84, 1.08) * (rng.next() < 0.1 ? 0.8 : 1);
    const warm = rng.range(-0.05, 0.05);
    const omit: Face[] = [];
    // The bottom course sits on the plinth; any face against a neighbour is never seen.
    if (r === 0 || covered(b, r - 1, t0, t1)) omit.push('bottom');
    // Under a stone that split, the bed it lay on shows beside what is left of it.
    const bedded = !stood || (stood(r + 1, t0 - 0.75 * w) && stood(r + 1, t1 + 0.75 * w));
    if (bedded && covered(b, r + 1, t0, t1) && r + 1 < b.cells.length) omit.push('top');
    // A torn stone beside this one is whole at the end they share.
    if (beside(r, t0 - 1e-3)) omit.push(start);
    if (beside(r, t1 + 1e-3)) omit.push(end);
    const tone: Vec3 = [BONE[0] * k * (1 + warm), BONE[1] * k, BONE[2] * k * (1 - warm * 1.5)];
    const open = stood && { start: !stood(r, t0 - 0.05), end: !stood(r, t1 + 0.05) };
    if (open && (open.start || open.end)) out.push(torn(b, t0, t1, r, tone, open, hurt));
    else out.push(dressed(b, t0, t1, r, tone, ARRIS, omit, stains));
  };
  b.cells.forEach((row, r) => {
    if (r % 2 === 0) {
      row.forEach((on, c) => {
        if (on) lay(c * w, (c + 1) * w, r);
      });
      return;
    }
    // Odd row: half block, then blocks straddling two cells, then half block.
    if (has(b, r, 0)) lay(0, w / 2, r);
    for (let c = 0; c < COLS - 1; c++)
      if (has(b, r, c) && has(b, r, c + 1)) lay((c + 0.5) * w, (c + 1.5) * w, r);
      else if (has(b, r, c)) lay((c + 0.5) * w, (c + 1) * w, r);
      else if (has(b, r, c + 1)) lay((c + 1) * w, (c + 1.5) * w, r);
    if (has(b, r, COLS - 1)) lay((COLS - 0.5) * w, COLS * w, r);
  });
  return out;
}

/** Do the front/back wall cells at plan point `p` stand on every row r0..r1−1? */
function standing(list: readonly Bay[], p: Vec3, r0: number, r1: number): boolean {
  return list.some((b) => {
    if (b.dir[0] !== 0) return false;
    const [dx, dy] = [p[0] - b.origin[0], p[1] - b.origin[1]];
    const t = dx * b.dir[0] + dy * b.dir[1];
    const o = dx * b.out[0] + dy * b.out[1];
    if (Math.abs(o) > WALL_T / 2 || t < -1e-6 || t > b.len + 1e-6) return false;
    const c = Math.min(COLS - 1, Math.floor(t / (b.len / COLS)));
    for (let r = r0; r < r1; r++) if (!has(b, r, c)) return false;
    return true;
  });
}

/**
 * LOD2: each side's courses as runs of present cells (bays on one side are contiguous and equal),
 * paired into 1 m bands, every other band 9% darker: the coursing reads as value stripes on the
 * far mesh. Left out: inside faces under a roof (`roofed`; a roofless stage shows them from
 * above, and a `holed` roof shows a plain lining), tops under a standing course or a gable, and side-wall ends buried in a front or back
 * wall still standing on those rows.
 */
function courses(list: readonly Bay[], roofed: boolean, holed: boolean, each = false): Mesh[] {
  const out: Mesh[] = [];
  const sides = new Map<string, Bay[]>();
  for (const b of list) {
    const side = b.id.split('_')[0] ?? b.id;
    sides.set(side, [...(sides.get(side) ?? []), b]);
  }
  for (const bays of sides.values()) {
    const first = bays[0];
    if (!first) continue;
    const w = first.len / COLS;
    const span: Bay = { ...first, len: first.len * bays.length };
    const cell = (r: number, i: number): boolean =>
      has(bays[Math.floor(i / COLS)] ?? first, r, i % COLS) && i < bays.length * COLS;
    // Under a roof the inside face is never seen at crowd distance; the outward face always is.
    const hidden: Face[] = roofed ? ['bottom', opposite(outward(first))] : ['bottom'];
    const side = first.dir[0] !== 0;
    const [start, end] = ends(first);
    const n = bays.length * COLS;
    /** Runs of i where `on(i)`, each laid as rows r0..r1. */
    // The front and back walls run out to the corners: stopped at the side walls' middle, they left a
    // notch there, and through it the side wall's open end.
    const corner = side ? 0 : WALL_T / 2;
    const reach = (i: number): number => i * w + (i === 0 ? -corner : i === n ? corner : 0);
    const lay = (on: (i: number) => boolean, r0: number, r1: number, tone: Vec3): void => {
      let i = 0;
      while (i < n) {
        if (!on(i)) {
          i++;
          continue;
        }
        const i0 = i;
        while (i < n && on(i)) i++;
        let under = true;
        for (let j = i0; j < i; j++) under = under && cell(r1, j);
        // A run under a full course shows no top; nor does the eaves course of a gable end (front
        // and back) under a roof: the gable infill stands on it, full width.
        const gabled = roofed && !side && r1 === first.cells.length;
        const omit: Face[] = under || gabled ? [...hidden, 'top'] : [...hidden];
        // A side wall runs between the front and back walls: its ends are buried where they stand.
        const tip = (t: number): Vec3 => [
          span.origin[0] + span.dir[0] * t,
          span.origin[1] + span.dir[1] * t,
          0,
        ];
        if (side && i0 === 0 && standing(list, tip(-WALL_T / 2), r0, r1)) omit.push(start);
        if (side && i === n && standing(list, tip(n * w + WALL_T / 2), r0, r1)) omit.push(end);
        // The LOD0 blocks' strip: the far wall keeps their value instead of turning grey.
        out.push(block(span, reach(i0), reach(i), r0, r1, tone, 0, 'concrete', omit));
      }
    };
    if (each) {
      // LOD1: every course a run of its own, one in two a shade darker, as the joints of LOD0 read from
      // here. (Cut into upright columns, the stones were gone and the hall looked planked.)
      for (let r = 0; r < first.cells.length; r++) {
        const k = r % 2 === 0 ? 1.05 : 0.76;
        lay((i) => cell(r, i), r, r + 1, [BONE[0] * k, BONE[1] * k, BONE[2] * k]);
      }
      continue;
    }
    // Courses in pairs: a run standing in both rows is one box, so a wall knocked about by holes
    // does not double its runs; the pairs alternate 9% darker, 1 m value stripes.
    for (let r = 0; r < first.cells.length; r += 2) {
      const k = (r / 2) % 2 === 0 ? 1 : 0.91;
      const tone: Vec3 = [BONE[0] * k, BONE[1] * k, BONE[2] * k];
      const both = (i: number): boolean => cell(r, i) && cell(r + 1, i);
      lay(both, r, r + 2, tone);
      lay((i) => cell(r, i) && !both(i), r, r + 1, tone);
      lay((i) => cell(r + 1, i) && !both(i), r + 1, r + 2, tone);
    }
    if (roofed && holed) out.push(...lining(span, reach, n, first.cells.length, cell));
  }
  return out;
}

type Cells = (r: number, i: number) => boolean;
/** Rows r0..r1 and columns i0..i1 of a wall. */
type Patch = readonly [r0: number, r1: number, i0: number, i1: number];

/** Covers every cell with patches, each grown along its row first and then over the rows above. */
function patches(rows: number, n: number, cell: Cells): Patch[] {
  const out: Patch[] = [];
  const free = (r: number, i: number): boolean =>
    cell(r, i) && !out.some(([r0, r1, i0, i1]) => r >= r0 && r < r1 && i >= i0 && i < i1);
  for (let r = 0; r < rows; r++)
    for (let i = 0; i < n; i++) {
      if (!free(r, i)) continue;
      let [r1, i1] = [r + 1, i + 1];
      while (i1 < n && free(r, i1)) i1++;
      const row = (q: number): boolean =>
        Array.from({ length: i1 - i }, (_, k) => free(q, i + k)).every(Boolean);
      while (r1 < rows && row(r1)) r1++;
      out.push([r, r1, i, i1]);
    }
  return out;
}

/** The inside of a far wall, seen through a hole in the roof: its standing cells in few plain faces. */
function lining(
  span: Bay,
  reach: (i: number) => number,
  n: number,
  rows: number,
  cell: Cells,
): Mesh[] {
  const along = patches(rows, n, cell);
  const up = patches(n, rows, (i, r) => cell(r, i)).map(
    ([i0, i1, r0, r1]): Patch => [r0, r1, i0, i1],
  );
  const inside = opposite(outward(span));
  const omit = (Object.keys(OPPOSITE) as Face[]).filter((f) => f !== inside);
  return (up.length < along.length ? up : along).map(([r0, r1, i0, i1]) =>
    block(span, reach(i0), reach(i1), r0, r1, BONE_DARK, 0, 'concrete', omit),
  );
}

export interface WallMeshes {
  readonly walls: Mesh | null;
  readonly trim: Mesh | null;
  readonly frames: Mesh | null;
  readonly windows: Mesh | null;
  /** The panes of a hall with no lamp behind them (`lit` false): no glow. */
  readonly dark: Mesh | null;
  /** Window sill centres: where rain streaks start (weather fasteners). */
  readonly sills: readonly Vec3[];
}

/** A point `t` along bay b, `o` out from its centreline, at height z. */
const onBay = (b: Bay, t: number, o: number, z: number): Vec3 => [
  b.origin[0] + b.dir[0] * t + b.out[0] * o,
  b.origin[1] + b.dir[1] * t + b.out[1] * o,
  z,
];

/** A box on a bay's face: `along` × `out` × `h`, base centre at `p`. */
const faceBox = (
  b: Bay,
  p: Vec3,
  along: number,
  out: number,
  h: number,
  color: Vec3,
  omit: readonly Face[] = [],
): Mesh => box({ size: b.dir[0] !== 0 ? [along, out, h] : [out, along, h], at: p, color, omit });

/** Every face of a box on bay b except the one looking out of the wall. */
function allBut(b: Bay): Face[] {
  const keep: Face =
    b.out[0] > 0 ? 'front' : b.out[0] < 0 ? 'back' : b.out[1] > 0 ? 'left' : 'right';
  return (['top', 'bottom', 'front', 'back', 'left', 'right'] as const).filter((f) => f !== keep);
}

/** A window mid-bay where rows 4–6 stand (none in the gate bay). */
const glazed = (b: Bay): boolean => !b.door && [4, 5, 6].every((r) => b.cells[r]?.every(Boolean));

/** Window sill and head height. */
const WIN = { w: 0.8, z0: PLINTH + 4 * COURSE + 0.05, h: 1.2 } as const;

/** Stone surround depth proud of the wall, and the glazing's depth: the light sits in a reveal. */
export const REVEAL = { surround: 0.2, glass: 0.02 } as const;
/** Lamplight seen through old glass: a deep amber, so the lit pane is warm, not a yellow card. */
export const WINDOW_LIGHT: Vec3 = [0.62, 0.3, 0.06];
/** The same glass with nobody home: it shows the dark room; a broken light shows only black. */
const DARK_GLASS: Vec3 = [0.045, 0.055, 0.065];
const NO_GLASS: Vec3 = [0.006, 0.006, 0.007];
/** Oiled timber casement frame and glazing bars. */
const TIMBER: Vec3 = [0.3, 0.2, 0.12];

/** Lights of a casement, across and up. */
const LIGHTS = { across: 2, up: 3 } as const;

/**
 * The glass, light by light (LOD0): old panes never glow alike. A lamp stands low in the room, so the
 * bottom lights are the brightest and each pane differs a little; a dark hall's panes reflect and
 * one in four is knocked out.
 */
function glazing(b: Bay, lod: Lod, lit: boolean, rng: Rng): Mesh {
  const t = b.len / 2;
  const [o, deep] =
    lod === 2 ? [WALL_T / 2 - 0.025, 0.06] : [WALL_T / 2 + REVEAL.glass / 2, REVEAL.glass];
  const face = (at: number, z: number, w: number, h: number, c: Vec3): Mesh =>
    faceBox(b, onBay(b, at, o, z), w, deep, h, c, allBut(b));
  if (lod > 0) return face(t, WIN.z0, WIN.w, WIN.h, lit ? WINDOW_LIGHT : DARK_GLASS);
  const [w, h] = [WIN.w / LIGHTS.across, WIN.h / LIGHTS.up];
  const room = rng.range(0.65, 1);
  const out: Mesh[] = [];
  for (let i = 0; i < LIGHTS.across; i++)
    for (let j = 0; j < LIGHTS.up; j++) {
      const k = room * ([1.25, 0.8, 0.45][j] ?? 1) * rng.range(0.75, 1.15);
      const c: Vec3 = lit
        ? [Math.min(1, WINDOW_LIGHT[0] * k), WINDOW_LIGHT[1] * k, WINDOW_LIGHT[2] * k]
        : rng.next() < 0.25
          ? NO_GLASS
          : [DARK_GLASS[0] * k, DARK_GLASS[1] * k, DARK_GLASS[2] * k];
      out.push(face(t + (i - (LIGHTS.across - 1) / 2) * w, WIN.z0 + j * h, w, h, c));
    }
  return merge(out);
}

/**
 * One framed window mid-bay (D594): the glass set back in a 18 cm reveal — the stone surround
 * (jambs, head, a sill wider than the opening) stands 20 cm proud of the wall, the pane 2 cm —
 * inside a timber casement with its glazing bars (LOD0). LOD2: the lit face alone.
 */
function window(b: Bay, lod: Lod, lit: boolean, rng: Rng): { frame: Mesh; pane: Mesh; sill: Vec3 } {
  const t = b.len / 2;
  const face = WALL_T / 2;
  const { surround: S, glass: G } = REVEAL;
  // Faces against the wall, a neighbour or the pane are never seen.
  const back = opposite(outward(b));
  const jamb: Face[] = [back, 'top', 'bottom'];
  const pane = glazing(b, lod, lit, rng);
  const parts: Mesh[] = [
    // Sill: proud of the surround, wider than the opening (where the rain drips off).
    faceBox(
      b,
      onBay(b, t, face + (S + 0.06) / 2, WIN.z0 - 0.12),
      WIN.w + 0.36,
      S + 0.06,
      0.12,
      BONE_DARK,
      [back],
    ),
    // Head (lintel) and the two jambs, the reveal's sides.
    faceBox(b, onBay(b, t, face + S / 2, WIN.z0 + WIN.h), WIN.w + 0.28, S, 0.2, BONE_DARK, [back]),
    ...[-1, 1].map((s) =>
      faceBox(
        b,
        onBay(b, t + s * (WIN.w / 2 + 0.07), face + S / 2, WIN.z0),
        0.14,
        S,
        WIN.h,
        BONE_DARK,
        jamb,
      ),
    ),
  ];
  if (lod === 0) {
    // Casement frame round the light, set back in the reveal, and the glazing-bar cross.
    const d = 0.05;
    const o = face + G + d / 2;
    parts.push(
      faceBox(b, onBay(b, t, o, WIN.z0), WIN.w, d, 0.07, TIMBER, [back]),
      faceBox(b, onBay(b, t, o, WIN.z0 + WIN.h - 0.07), WIN.w, d, 0.07, TIMBER, [back]),
      ...[-1, 1].map((s) =>
        faceBox(
          b,
          onBay(b, t + s * (WIN.w / 2 - 0.035), o, WIN.z0 + 0.07),
          0.07,
          d,
          WIN.h - 0.14,
          TIMBER,
          jamb,
        ),
      ),
      faceBox(
        b,
        onBay(b, t, face + G + 0.02, WIN.z0 + 0.07),
        0.045,
        0.04,
        WIN.h - 0.14,
        TIMBER,
        jamb,
      ),
      ...[1, 2].map((j) =>
        faceBox(
          b,
          onBay(b, t, face + G + 0.02, WIN.z0 + (WIN.h * j) / LIGHTS.up - 0.02),
          WIN.w - 0.14,
          0.04,
          0.04,
          TIMBER,
          [back],
        ),
      ),
    );
  }
  // LOD1 keeps the cross as flat strips a centimetre before the pane: one upright, two across.
  if (lod === 1) {
    const bar = (at: number, z: number, w: number, h: number): Mesh =>
      faceBox(b, onBay(b, at, face + G, z), w, 0.02, h, TIMBER, allBut(b));
    parts.push(
      bar(t, WIN.z0, 0.07, WIN.h),
      ...[1, 2].map((j) => bar(t, WIN.z0 + (WIN.h * j) / LIGHTS.up - 0.03, WIN.w, 0.06)),
    );
  }
  return {
    frame: merge(parts),
    pane,
    sill: onBay(b, t, face + S + 0.03, WIN.z0 - 0.12),
  };
}

/** Fresh lime mortar run down a face: paler and greyer than the stone. */
const MORTAR_WET: Vec3 = [0.86, 0.85, 0.8];

/** Grime at the top of a sill streak (lime wash and soot carried down by rain). */
const STREAK: Vec3 = [0.26, 0.24, 0.2];

/** The two front corners of the hall, where quoins replace the pilasters. */
export const CORNERS: readonly Vec3[] = [
  [HALF_X + WALL_T / 2, -(HALF_Y + WALL_T / 2), PLINTH],
  [HALF_X + WALL_T / 2, HALF_Y + WALL_T / 2, PLINTH],
];

const near = (p: Vec3, c: Vec3): boolean => dmath.hypot(p[0] - c[0], p[1] - c[1]) < 0.7;

/** Near a front corner (plan distance), where a quoin stack stands. */
const atCorner = (p: Vec3): boolean => CORNERS.some((c) => near(p, c));

/** Courses standing unbroken from the plinth in column `c` of bay b. */
function columnRows(b: Bay, c: number): number {
  let r = 0;
  while (has(b, r, c)) r++;
  return r;
}

/**
 * How many courses a quoin stack at `corner` takes: as tall as the shorter of the two walls meeting
 * there, measured on each wall's column at that corner, so damage at the other corner (or mid-bay)
 * never truncates it. 0 when no wall reaches the corner.
 */
export function quoinRows(list: readonly Bay[], corner: Vec3): number {
  const ends = list.flatMap((b) => [
    ...(near(onBay(b, 0, WALL_T / 2, 0), corner) ? [columnRows(b, 0)] : []),
    ...(near(onBay(b, b.len, WALL_T / 2, 0), corner) ? [columnRows(b, COLS - 1)] : []),
  ]);
  return ends.length ? Math.min(...ends) : 0;
}

/**
 * Quoins on a front corner, `rows` courses: dressed blocks alternately long on the front face and
 * long on the side face, 8 cm proud of both and a step lighter than the walling.
 */
function quoins(corner: Vec3, rows: number, rng: Rng): Mesh[] {
  const sy = Math.sign(corner[1]);
  const out: Mesh[] = [];
  for (let r = 0; r < rows; r++) {
    const longFront = r % 2 === 0;
    const ax = longFront ? 0.45 : 0.85;
    const ay = longFront ? 0.85 : 0.45;
    const k = rng.range(1.1, 1.2);
    out.push(
      box({
        size: [ax + 0.08, ay + 0.08, COURSE - 0.04],
        at: [
          corner[0] + 0.08 - (ax + 0.08) / 2,
          corner[1] - sy * (ay / 2 - 0.04),
          corner[2] + r * COURSE + 0.02,
        ],
        color: [Math.min(1, BONE[0] * k), Math.min(1, BONE[1] * k), Math.min(1, BONE[2] * k)],
        strip: 'concrete',
      }),
    );
  }
  return out;
}

/** The string course: a step darker than the walling, so the band reads at hero distance. */
const COURSE_TONE: Vec3 = [BONE_DARK[0] * 0.85, BONE_DARK[1] * 0.85, BONE_DARK[2] * 0.82];

/** String course at sill level: a 20 cm band 15 cm proud, run per standing column. */
function stringCourse(b: Bay, stood?: (r: number, t: number) => boolean): Mesh[] {
  const w = b.len / COLS;
  const out: Mesh[] = [];
  for (let c = 0; c < COLS; c++) {
    if (!(has(b, 3, c) && has(b, 4, c))) continue;
    const t0 = c * w;
    const t1 = (c + 1) * w;
    // Stop short of a corner quoin; run through the pilasters (they sit over it).
    // It broke off with the stone it was bonded to.
    const torn = (t: number): number => (stood && !(stood(3, t) && stood(4, t)) ? 0.45 : 0);
    const a = atCorner(onBay(b, t0, WALL_T / 2, 0)) ? t0 + 0.9 : t0 + torn(t0 - 0.05);
    const z = atCorner(onBay(b, t1, WALL_T / 2, 0)) ? t1 - 0.9 : t1 - torn(t1 + 0.05);
    if (z - a < 0.1) continue;
    out.push(
      faceBox(
        b,
        onBay(b, (a + z) / 2, WALL_T / 2 + 0.04, WIN.z0 - 0.32),
        z - a,
        0.22,
        0.2,
        COURSE_TONE,
        ['bottom'],
      ),
    );
  }
  return out;
}

/**
 * Walls, pilasters and windows for this LOD (the hall scorches them after restripping). `roofed`:
 * a roof closes the hall over the walls, so the far mesh may drop their inside faces. `dressed`
 * (a finished hall): quoins on the front corners and a string course at sill level (LOD0).
 */
export function walls(
  lod: Lod,
  list: readonly Bay[],
  rng: Rng,
  roofed: boolean,
  dressed = false,
  /** A wall going up: lime mortar slopped off the top course runs down the outer faces (LOD0). */
  mortar = false,
  /** Lamps burn behind the windows; a hall on fire is dark behind its broken panes. */
  lit = true,
  /** The roof has a hole: the far walls keep an inside. */
  holed = false,
  /** Bays that broke: the stones along a break are split, not sawn (LOD0), and take their pilaster along. */
  wrecked: (b: Bay) => boolean = () => false,
): WallMeshes {
  // Stains on the stones (LOD0): rain off every sill, lime mortar slopped off a rising wall.
  const stainsOf = new Map<Bay, RainStain[]>();
  if (lod === 0) {
    const mr = rng.fork('mortar');
    for (const b of list) {
      const own: RainStain[] = [];
      const top = bayTop(b);
      if (mortar && top >= 2)
        for (let i = 0; i < 2; i++) {
          const t = b.len * mr.range(0.15, 0.85);
          // Only under a column standing to the top course.
          if (!has(b, top - 1, Math.min(COLS - 1, Math.floor(t / (b.len / COLS))))) continue;
          own.push({
            t,
            top: PLINTH + top * COURSE - 0.02,
            len: mr.range(0.6, 1.3),
            w: mr.range(0.16, 0.28),
            color: MORTAR_WET,
            k: 0.75,
          });
        }
      if (glazed(b))
        // One soft run of grime off each sill, spreading as it falls.
        own.push({
          t: b.len / 2 + mr.range(-0.06, 0.06),
          top: WIN.z0 - (dressed ? 0.32 : 0.12),
          len: mr.range(1.1, 1.5),
          w: mr.range(0.5, 0.62),
          color: STREAK,
          k: 0.8,
        });
      stainsOf.set(b, own);
    }
  }
  const ms =
    lod === 0
      ? list.flatMap((b) =>
          blocks(
            b,
            rng,
            stainsOf.get(b),
            neighbour(list, b, false),
            wrecked(b) ? neighbour(list, b) : undefined,
          ),
        )
      : lod === 1
        ? courses(list, false, false, true)
        : courses(list, roofed, holed);
  const trim: Mesh[] = [];
  const frames: Mesh[] = [];
  const panes: Mesh[] = [];
  const glass = rng.fork('glass');
  const sills: Vec3[] = [];
  const quoined = dressed && lod === 0;
  if (quoined) {
    const qr = rng.fork('quoins');
    for (const c of CORNERS) {
      const rows = quoinRows(list, c);
      if (rows > 0) trim.push(...quoins(c, rows, qr));
    }
    for (const b of list)
      trim.push(...stringCourse(b, wrecked(b) ? neighbour(list, b) : undefined));
  }
  for (const b of list) {
    // In a broken wall a pilaster went with the lower of the columns it was bonded to.
    const before = list.find((x) => x.id === b.id.replace(/\d+$/, (k) => String(Number(k) - 1)));
    const top = wrecked(b)
      ? Math.min(columnRows(b, 0), before ? columnRows(before, COLS - 1) : ROWS)
      : bayTop(b);
    // Pilaster at the bay's start, as tall as the wall there (none inside the gate opening, none
    // where a corner's quoins stand).
    const start = onBay(b, 0, WALL_T / 2, PLINTH);
    if (
      lod < 2 &&
      top >= 2 &&
      !(b.door && Math.abs(start[1]) < GATE_HALF + 0.01) &&
      !(quoined && atCorner(start))
    ) {
      const size: Vec3 = b.dir[0] !== 0 ? [0.42, 0.36, top * COURSE] : [0.36, 0.42, top * COURSE];
      // Bevelled at LOD0 only: at LOD1 the chamfers are below a pixel.
      trim.push(pebble(lod === 0 ? 0 : 2, size, start, BONE_DARK));
    }
    if (!glazed(b)) continue;
    const w = window(b, lod, lit, glass);
    panes.push(w.pane);
    if (lod < 2) {
      frames.push(w.frame);
      sills.push(w.sill);
    }
  }
  return {
    walls: ms.length ? merge(ms) : null,
    trim: trim.length ? merge(trim) : null,
    frames: frames.length ? merge(frames) : null,
    windows: lit && panes.length ? merge(panes) : null,
    dark: !lit && panes.length ? merge(panes) : null,
    sills,
  };
}

/** Hairline cracks running in from the broken corner: dark strips 3 mm proud of the slab top. */
function cracks(): Mesh {
  const x = HALF_X + PLINTH_OUT;
  const y = HALF_Y + PLINTH_OUT;
  const runs: [number, number][][] = [
    [
      [x - 1.3, -y + 0.9],
      [x - 2.6, -y + 2.1],
      [x - 3.1, -y + 3.9],
      [x - 4.6, -y + 4.6],
    ],
    [
      [x - 0.6, -y + 1.6],
      [x - 1.4, -y + 3.4],
      [x - 1.2, -y + 5.2],
    ],
  ];
  const out: Mesh[] = [];
  for (const run of runs)
    for (let i = 0; i + 1 < run.length; i++) {
      const a = run[i] ?? [0, 0];
      const c = run[i + 1] ?? [0, 0];
      const len = dmath.hypot(c[0] - a[0], c[1] - a[1]);
      const yaw = dmath.atan2(c[1] - a[1], c[0] - a[0]);
      out.push(
        placeYaw(
          box({ size: [len + 0.05, 0.05, 0.008], at: [0, 0, -0.005], color: SOOT }),
          [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, PLINTH],
          yaw,
        ),
      );
    }
  return merge(out);
}

/** The slate plinth the hall stands on (every stage); `broken` knocks its front corner off, `farSteps`
 *  keeps the steps at LOD2. */
export function plinth(lod: Lod, broken = false, farSteps = true): Mesh {
  const size: Vec3 = [(HALF_X + PLINTH_OUT) * 2, (HALF_Y + PLINTH_OUT) * 2, PLINTH];
  // The broken plinth: its prism fan ran 10 m triangles from the torn corner, so the stone
  // strip (squeezed onto one band) and the wear's vertex colour smeared into a stretched grey
  // along the bare rim. Split into ~1.4 m triangles (LOD0) and projected per face at true
  // scale, on the rough `cliff` strip, the rim reads as fractured stone with its own dust.
  const torn = prism({
    profile: BROKEN_PLINTH,
    depth: PLINTH,
    plane: 'xy',
    centred: false,
    color: SLATE,
    strip: 'cliff',
  });
  const slab = broken
    ? projectStripUV(
        lod === 0 ? tessellate(torn, 1.4) : torn,
        'cliff',
        DEFAULT_SHEET.strips.cliff?.scaleMetres ?? 1,
      )
    : box({
        size,
        at: [0, 0, 0],
        color: SLATE,
        strip: 'stone',
        bevel: lod === 2 ? 0 : 0.06,
        omit: ['bottom'],
      });
  if (lod === 2 && !farSteps) return slab;
  // Front steps up to the gate, each with a nosing lip that catches the light.
  const parts: Mesh[] = [slab];
  for (const i of [1, 2]) {
    const front = HALF_X + PLINTH_OUT + 0.4 * i;
    const h = PLINTH - i * 0.2;
    parts.push(
      box({
        size: [0.4, 4.6, h],
        at: [front - 0.2, 0, 0],
        color: SLATE,
        strip: 'stone',
        omit: lod === 2 ? ['bottom', 'back'] : [],
      }),
    );
    if (lod === 0)
      parts.push(
        box({
          size: [0.07, 4.7, 0.05],
          at: [front - 0.015, 0, h - 0.04],
          color: BONE_DARK,
          bevel: 0.01,
        }),
      );
  }
  if (broken && lod === 0) parts.push(cracks());
  return merge(parts);
}

const placeYaw = (m: Mesh, p: Vec3, yaw: number): Mesh => place(m, { at: p, yaw });

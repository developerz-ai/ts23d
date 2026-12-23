// Warden Hall upper works: the team-colour slate roof (a dark sarking deck, then courses of
// lapped slates, each its own value: sun-faded toward the ridge, a dark drip course at the eaves,
// odd replaced slates), a ridge roll, gable ends with an amber oculus, the pitched porch on oak
// posts, the recessed gate in its stone surround with a bracket lamp, and the rear drum towers
// (arrow slits, a door up two steps, team cones and beacons; a laid or broken block crown when
// they have no cone). Each piece takes the stage and damage it is built for.

import {
  applyAffine,
  box,
  cylinder,
  dmath,
  frame,
  type Lod,
  lathe,
  type Mesh,
  merge,
  place,
  prism,
  type Rng,
  translate,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import {
  BONE,
  BONE_DARK,
  BRASS,
  chevronPlan,
  GLOW,
  IRON,
  SEG,
  SOOT,
  TEAM,
  teamShade,
  tube,
} from '../_lib/rts/style.ts';
import { facePainted } from '../_lib/surface/face-paint.ts';
import { RIDGE_STRIP } from './blow.ts';
import { type Crown, crown } from './crown.ts';
import {
  COURSE,
  DOOR_ROWS,
  EAVES,
  GATE_HALF,
  HALF_X,
  HALF_Y,
  PLINTH,
  TOWER,
  WALL_T,
} from './plan.ts';
import { coneSlates, isMended, MEAN_TONE, mends, slateTones } from './slate-tone.ts';
import { bareCourse, wearOdds, windPatches } from './slate-wear.ts';
import { ashlar } from './stone.ts';

export const PITCH = (26 * Math.PI) / 180;
export const OVERHANG = 0.6;
/** A main slope from ridge to eaves, along the slates. */
export const SLOPE_W = (HALF_Y + OVERHANG) / dmath.cos(PITCH);
export const RIDGE = EAVES + HALF_Y * dmath.tan(PITCH);
/** Sarking deck under the slates; slate courses (exposed length, slate size, thickness). */
const DECK = 0.1;
const SLATE = { exposed: 0.42, length: 0.68, width: 0.5, t: 0.035 } as const;
/** Oak timber (rafters, gable frame, porch posts) and the gate's tarred planks. */
export const WOOD: Vec3 = [0.23, 0.14, 0.08];
export const TIMBER: Vec3 = [0.3, 0.19, 0.1];
export const DOOR: Vec3 = [0.12, 0.08, 0.05];
/** Lime plaster on the gables. */
export const PLASTER: Vec3 = [0.74, 0.69, 0.57];

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

/** A roof plane: `o` on the underside at the ridge, `u` along the ridge, `d` down the slope, `n`
 *  out of the roof; `ul` × `vl` metres. */
interface Plane {
  readonly o: Vec3;
  readonly u: Vec3;
  readonly d: Vec3;
  readonly n: Vec3;
  readonly ul: number;
  readonly vl: number;
}

/** A plane falling to side s (+1 = +Y) from a ridge at `o`, pitch `p`. */
const plane = (o: Vec3, s: 1 | -1, p: number, ul: number, vl: number): Plane => ({
  o,
  u: [1, 0, 0],
  d: [0, s * dmath.cos(p), -dmath.sin(p)],
  n: [0, s * dmath.sin(p), dmath.cos(p)],
  ul,
  vl,
});

/** A local box (`size`, centred on the origin) carried to (u, v, w) on plane `pl`, tilted `tilt`
 *  about the u axis (its down-slope end rises). */
function onPlane(pl: Plane, m: Mesh, u: number, v: number, w: number, tilt = 0): Mesh {
  const c = dmath.cos(tilt);
  const s = dmath.sin(tilt);
  const d = add(scale(pl.d, c), pl.n, s);
  const n = add(scale(pl.n, c), pl.d, -s);
  const at = add(add(add(pl.o, pl.u, u), pl.d, v), pl.n, w);
  return applyAffine(m, frame(pl.u, d, n, at));
}

/** LOD2 lays no slates: its deck is as thick as boards and lapped slates, or the wall tops show through. */
const FAR_DECK = DECK + 2.5 * SLATE.t;

/** The deck between u0..u1 (a slab `t` thick, its underside on the plane). */
const deck = (
  pl: Plane,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
  k: number,
  t = DECK,
  omit: readonly 'right'[] = [],
): Mesh =>
  onPlane(
    pl,
    box({ size: [u1 - u0, v1 - v0, t], at: [0, 0, 0], color: teamShade(k), strip: 'slate', omit }),
    (u0 + u1) / 2,
    (v0 + v1) / 2,
    0,
  );

/** Slate value: sun-faded toward the ridge, darker toward the eaves, each slate its own. */
function slateTone(rng: Rng, v: number, vl: number, eave: boolean): number {
  const fade = 0.96 - 0.16 * (v / vl);
  let k = fade * rng.range(0.9, 1.04);
  if (rng.next() < 0.06) k *= 0.78; // a replaced, still-dark slate
  if (eave) k *= 0.8; // the drip course: rain off the roof darkens the last slates
  return Math.min(1, k);
}

/** A slate's edges a step darker than its face (local frame, face up): each course's butt
 *  edge reads as the shadow line over the next. */
function shadowEdges(m: Mesh): Mesh {
  const colors = new Float32Array(m.colors);
  for (let i = 0; i < colors.length; i += 3)
    if ((m.normals[i + 2] ?? 0) < 0.5)
      for (let c = 0; c < 3; c++) colors[i + c] = (colors[i + c] ?? 0) * 0.4;
  return { ...m, colors };
}

/** The open stretch along the ridge at `v` metres down a slope, or null where the roof is whole. */
export type Gap = (v: number) => Vec2 | null;

/** Slates that let go together: bare from `from` to `to` down the slope at `u`, lying in a heap below. */
export interface Slip {
  readonly u: number;
  readonly from: number;
  readonly to: number;
}

interface SlateOptions {
  /** No deck and no slates here (the blow took them). */
  readonly gap?: Gap | null;
  readonly slips?: readonly Slip[];
  /** Fraction of slates gone (a raid stripped them). */
  readonly loss?: number;
  /** Where slates within 0.8 m of a hole's edge go: burnt black, no team paint left (LOD0). */
  readonly charred?: Mesh[];
  /** Collects (u, v) of every slate lost or aged to the weather (tests). */
  readonly fates?: [number, number][];
}

/** A slate of the course being laid; `lay` is told whether a firm neighbour stands each side. */
interface Laid {
  readonly a: number;
  readonly b: number;
  readonly firm: boolean;
  readonly lay: (before: boolean, after: boolean) => void;
}
type Face = 'bottom' | 'front' | 'back';

/** Share of slates the wind took (dark sarking shows) and of old weathered ones (LOD0). */
const LOST = 0.035;
const AGED = 0.05;

/** A slate burnt through by the fire round a shell hole. */
export const CHARRED_SLATE: Vec3 = [0.04, 0.037, 0.034];

/**
 * Slates in lapped courses over one plane. LOD0: every slate (staggered, tilted so each rides
 * on the course below, its tone jittered; slates along a hole's edge broken, skewed or hanging
 * over it). LOD1: one strip per course. LOD2: none (the deck carries a two-band value).
 */
function slates(lod: Lod, pl: Plane, rng: Rng, o: SlateOptions = {}): Mesh[] {
  const out: Mesh[] = [];
  // All three are asked of one course: the gap's edge steps from course to course.
  let holes: Vec2[] = [];
  const inHole = (u: number): boolean => holes.some(([a, b]) => u > a && u < b);
  const nearHole = (u0: number, u1: number): boolean =>
    holes.some(([a, b]) => (u1 > a - 0.15 && u0 < a + 0.25) || (u1 > b - 0.25 && u0 < b + 0.15));
  const burnt = (u0: number, u1: number): boolean =>
    holes.some(([a, b]) => (u1 > a - 0.8 && u0 < a) || (u1 > b && u0 < b + 0.8));
  const slipped = (u: number, v: number): boolean =>
    (o.slips ?? []).some((x) => v > x.from && v < x.to && Math.abs(u - x.u) < 0.42);
  const L = SLATE.length;
  const n = Math.ceil(pl.vl / SLATE.exposed);
  // A sound slate shows its face, butt edge and head (the head is what it rests on the course
  // above by). A side is dropped only against a firm neighbour 2 cm away: beside a lost, slipped
  // or broken slate, a hole or a verge it stays, so a gap never shows an open edge.
  const hidden = (loose: boolean, before: boolean, after: boolean): Face[] =>
    loose
      ? ['bottom']
      : ['bottom', ...(before ? (['back'] as const) : []), ...(after ? (['front'] as const) : [])];
  // Wind damage in patches along the exposed edges, not an even sprinkle (D593).
  const patches = windPatches(rng.fork('wind'), pl.ul, pl.vl);
  const colour = slateTones(rng.fork('tone'));
  let odd = 0;
  for (let k = 0; k < n; k++) {
    const v1 = pl.vl - k * SLATE.exposed;
    const v0 = Math.max(0, v1 - L);
    const len = v1 - v0;
    const tl = dmath.asin(Math.min(0.2, (SLATE.t + 0.006) / Math.max(len, 0.2)));
    const w = SLATE.t / 2 - 0.003 + DECK;
    const open = o.gap?.(v1 - SLATE.exposed / 2) ?? null;
    holes = open ? [open] : [];
    if (lod === 1) {
      // A course's mean, and how far its slates drift from it.
      const kk = slateTone(rng, v1, pl.vl, k === 0) * MEAN_TONE * rng.range(0.92, 1.16);
      // A course is cut by the hole at its butt too, and where it hangs from the ridge strip over the
      // hole it ends with the strip.
      const butt = open ?? o.gap?.(v1 - 1e-3) ?? null;
      if (butt) holes = [butt];
      const over: Vec2[] = butt && !open && RIDGE_STRIP - v0 > 0.1 ? [butt] : [];
      for (const [a, b, held] of [
        ...runsOf(butt, pl.ul).map(([p, q]) => [p, q, len] as const),
        ...over.map(([p, q]) => [p, q, RIDGE_STRIP - v0] as const),
      ])
        out.push(
          onPlane(
            pl,
            shadowEdges(
              box({
                size: [b - a, held, SLATE.t],
                at: [0, 0, -SLATE.t / 2],
                color: teamShade(kk),
                strip: 'slate',
                // The piece over the hole lies between two others: its ends are against theirs.
                omit: held < len ? ['bottom', 'front', 'back'] : ['bottom'],
              }),
            ),
            (a + b) / 2,
            v0 + held / 2,
            w,
            k === n - 1 ? 0 : tl,
          ),
        );
      // One in three of the mended and mossy slates of LOD0, their faces alone, on the same spots.
      for (let u0 = k % 2 === 0 ? 0 : -SLATE.width / 2; u0 < pl.ul; u0 += SLATE.width) {
        const [a, b] = [Math.max(0, u0), Math.min(pl.ul, u0 + SLATE.width)];
        const mid = (a + b) / 2;
        const own = colour(mid, v1, pl.vl, 0.85);
        if (b - a < 0.08 || inHole(mid) || nearHole(a, b) || !isMended(own)) continue;
        if (odd++ % 3 > 0) continue;
        out.push(
          onPlane(
            pl,
            box({
              size: [b - a - 0.02, len, SLATE.t + 0.012],
              at: [0, 0, -SLATE.t / 2],
              color: own,
              strip: 'slate',
              omit: ['bottom', 'front', 'back', 'left', 'right'],
            }),
            mid,
            (v0 + v1) / 2,
            w,
            k === n - 1 ? 0 : tl,
          ),
        );
      }
      continue;
    }
    if (lod === 2) continue;
    const shift = k % 2 === 0 ? 0 : SLATE.width / 2;
    // Laid after the whole course is decided: each slate's sides depend on its neighbours.
    const course: Laid[] = [];
    for (let u0 = -shift; u0 < pl.ul; u0 += SLATE.width) {
      const a = Math.max(0, u0);
      const b = Math.min(pl.ul, u0 + SLATE.width);
      if (b - a < 0.08) continue;
      const mid = (a + b) / 2;
      if (inHole(mid) || (o.loss && rng.next() < o.loss)) continue;
      const broken = nearHole(a, b);
      if (broken && rng.next() < 0.3) continue;
      const char = o.charred !== undefined && (broken || (burnt(a, b) && rng.next() < 0.8));
      // Weather is per slate, never per triangle: a slate lost to the wind shows the dark
      // sarking; an old one, salt-bleached or lichened, is a whole slate slipped on its nail.
      const fate = rng.next() / wearOdds(patches, mid, v1 - SLATE.exposed / 2, pl.vl);
      const sound = !char && !broken;
      if (sound && slipped(mid, v1 - SLATE.exposed / 2)) {
        for (const m of bareCourse(b - a, SLATE.exposed))
          out.push(onPlane(pl, m, mid, v1 - SLATE.exposed / 2, DECK));
        continue;
      }
      if (sound && k > 0 && fate < LOST) {
        // Gone: dark sarking and its batten show where it hung.
        for (const m of bareCourse(b - a, SLATE.exposed))
          out.push(onPlane(pl, m, mid, v1 - SLATE.exposed / 2, DECK));
        o.fates?.push([mid, v1 - SLATE.exposed / 2]);
        continue;
      }
      const aged = sound && fate < LOST + AGED;
      if (aged) o.fates?.push([mid, v1 - SLATE.exposed / 2]);
      const kk = slateTone(rng, v1, pl.vl, k === 0) * (broken ? 0.82 : 1);
      const tone: Vec3 = char
        ? [
            CHARRED_SLATE[0] * (0.7 + kk * 0.4),
            CHARRED_SLATE[1] * (0.7 + kk * 0.4),
            CHARRED_SLATE[2] * (0.7 + kk * 0.4),
          ]
        : colour(mid, v1, pl.vl, aged ? kk * rng.range(0.55, 0.7) : kk);
      // Broken edge slates: shorter, skewed on their nail, sliding toward the hole; an aged one
      // has slipped a few centimetres.
      const short = broken ? rng.range(0.55, 0.95) : aged ? rng.range(0.86, 0.94) : 1;
      const yaw = broken ? rng.range(-0.25, 0.25) : aged ? rng.range(-0.07, 0.07) : 0;
      const loose = broken || aged;
      course.push({
        a,
        b,
        firm: !loose,
        lay: (before, after) => {
          const slate = shadowEdges(
            box({
              size: [b - a - 0.02, len * short, SLATE.t],
              at: [0, 0, -SLATE.t / 2],
              color: tone,
              strip: 'slate',
              omit: hidden(loose, before, after),
            }),
          );
          (char && o.charred ? o.charred : out).push(
            onPlane(
              pl,
              loose ? place(slate, { yaw }) : slate,
              mid,
              v1 - (len * short) / 2,
              w,
              k === n - 1 ? 0 : tl * (short < 1 ? 1.4 : 1),
            ),
          );
        },
      });
    }
    const firmAt = (edge: 'a' | 'b', u: number): boolean =>
      course.some((x) => x.firm && Math.abs(x[edge] - u) < 1e-6);
    for (const x of course) x.lay(firmAt('b', x.a), firmAt('a', x.b));
  }
  if (lod === 0) for (const x of o.slips ?? []) out.push(...slid(pl, x, rng.fork(`slip_${x.u}`)));
  return out;
}

/** What is left of a course either side of the gap. */
const runsOf = (open: Vec2 | null, ul: number): Vec2[] =>
  open
    ? [
        [0, open[0]],
        [open[1], ul],
      ]
    : [[0, ul]];

/** The slates of a slip where they came to rest: thrown over one another at its foot, or, where it ran to
 *  the eaves, caught there with their tails out over the edge. */
function slid(pl: Plane, x: Slip, rng: Rng): Mesh[] {
  const eaves = x.to > pl.vl - 0.5;
  return Array.from({ length: 5 }, (_, i) => {
    const len = SLATE.length * rng.range(0.5, 1);
    const slate = box({
      size: [SLATE.width * rng.range(0.6, 0.95), len, SLATE.t],
      at: [0, 0, -SLATE.t / 2],
      color: teamShade(rng.range(0.5, 0.95)),
      strip: 'slate',
    });
    const v = eaves ? pl.vl + 0.12 - len * rng.range(0.25, 0.5) : x.to + rng.range(0, 0.55);
    // Its head is down on the course, its tail up on the ones that came down before it.
    const tilt = 0.05 + 0.05 * i;
    return onPlane(
      pl,
      place(shadowEdges(slate), { yaw: rng.range(-0.8, 0.8) }),
      x.u + rng.range(-0.45, 0.45),
      v,
      DECK + SLATE.t * 1.15 + (len / 2) * dmath.sin(tilt),
      tilt,
    );
  });
}

/**
 * Heights (m down the slope) between which the deck's boards broke off alike: two courses, or far a half.
 * Each band is cut by the gap at its middle, so one ends where the gap begins: the strip under the ridge
 * stays whole.
 */
const deckBands = (lod: Lod, gap: Gap | null): number[] => {
  if (lod === 2) return [0, ...(gap ? [RIDGE_STRIP] : []), SLOPE_W * 0.55, SLOPE_W];
  if (!gap) return [0, SLOPE_W];
  if (lod === 0) return Array.from({ length: 11 }, (_, i) => (SLOPE_W * i) / 10);
  const rest = SLOPE_W - RIDGE_STRIP;
  return [0, ...Array.from({ length: 5 }, (_, i) => RIDGE_STRIP + (rest * i) / 4)];
};

/** Roof slope (team) on side s (+1 = +Y), open where `gap` says. */
export function roofSlopes(
  lod: Lod,
  s: 1 | -1,
  gap: Gap | null,
  rng: Rng,
  /** Collects the burnt slates round a hole (not team-painted any more). */
  charred?: Mesh[],
  /** Collects (u, v) of the weathered slates (tests). */
  fates?: [number, number][],
  slips: readonly Slip[] = [],
): Mesh | null {
  const ul = (HALF_X + OVERHANG) * 2;
  const pl = plane([-HALF_X - OVERHANG, 0, RIDGE], s, PITCH, ul, SLOPE_W);
  const out: Mesh[] = [];
  const bands = deckBands(lod, gap);
  // The ridge roll covers the first band's upper end, and the band above each other one's.
  let above: readonly Vec2[] = [[0, ul]];
  for (let i = 0; i + 1 < bands.length; i++) {
    const [v0, v1] = [bands[i] ?? 0, bands[i + 1] ?? 0];
    const runs = runsOf(gap?.((v0 + v1) / 2) ?? null, ul);
    for (const [a, b] of runs) {
      const buried = gap && lod > 0 && above.some(([c, d]) => c <= a && d >= b);
      const omit = buried ? (['right'] as const) : [];
      out.push(
        lod === 2
          ? // The deck alone, in two value bands (faded upper, darker lower).
            deck(pl, a, b, v0, v1, (v1 < SLOPE_W ? 0.95 : 0.82) * MEAN_TONE, FAR_DECK, omit)
          : deck(pl, a, b, v0, v1, 0.45, DECK, omit),
      );
    }
    above = runs;
  }
  if (lod === 2)
    // Its mended places, each one patch: what the near roof's slates add up to.
    for (const m of mends(rng.fork('tone'), ul, SLOPE_W)) {
      const open = gap?.(m.v) ?? null;
      if (open && m.u + m.r * 1.2 > open[0] && m.u - m.r * 1.2 < open[1]) continue;
      out.push(
        onPlane(
          pl,
          box({
            size: [m.r * 2, m.r * 1.5, 0.02],
            at: [0, 0, 0],
            color: [m.color[0] * 0.8, m.color[1] * 0.8, m.color[2] * 0.8],
            strip: 'slate',
            omit: ['bottom', 'front', 'back', 'left', 'right'],
          }),
          m.u,
          m.v,
          FAR_DECK - 0.005,
        ),
      );
    }
  out.push(
    ...slates(lod, pl, rng, {
      gap,
      slips,
      ...(charred ? { charred } : {}),
      ...(fates ? { fates } : {}),
    }),
  );
  if (lod === 0 && gap)
    // Two or three slates hang off the hole's edge on their last nail.
    for (let i = 0; i < 3; i++) {
      const v = 1.2 + i * 2.1;
      const [a] = gap(v) ?? [];
      if (a === undefined) continue;
      out.push(
        onPlane(
          pl,
          box({
            size: [0.46, SLATE.length, SLATE.t],
            at: [0, 0, -SLATE.t / 2],
            color: teamShade(0.7),
            strip: 'slate',
          }),
          a - 0.1,
          v + 0.25,
          -0.05,
          -0.9 - i * 0.2,
        ),
      );
    }
  return out.length ? merge(out) : null;
}

/** The ridge roll capping both slopes (team, a shade darker). */
export function ridgeRoll(lod: Lod): Mesh {
  const x = HALF_X + OVERHANG + 0.05;
  const z = RIDGE + DECK / dmath.cos(PITCH) + 0.02;
  return tube(lod, [-x, 0, z], [x, 0, z], 0.15, 0.15, teamShade(0.66));
}

/** A torn timber end: long shards of raw wood, each a wedge running out to nothing (local: along +Y). */
function splinters(rng: Rng): Mesh {
  const raw: Vec3 = [WOOD[0] * 2, WOOD[1] * 1.9, WOOD[2] * 1.7];
  return merge(
    [-0.055, 0, 0.055].map((x) => {
      const [l, z] = [rng.range(0.25, 0.7), rng.range(-0.19, -0.06)];
      return translate(
        prism({
          profile: [
            [-0.05, z - 0.05],
            [l, z + rng.range(-0.05, 0.05)],
            [-0.05, z + 0.055],
          ],
          plane: 'yz',
          depth: 0.05,
          color: raw,
          strip: 'oak',
        }),
        [x, 0, 0],
      );
    }),
  );
}

/**
 * Rafters under the roof, every 1.1 m. On the −Y slope one that reaches the gap snapped a little way into
 * it, at its own length, its end torn to splinters; every other one has let go of its boards and hangs
 * down from the ridge.
 */
export function rafters(lod: Lod, gap: Gap | null, rng: Rng): Mesh | null {
  if (lod === 2) return null;
  const out: Mesh[] = [];
  const n = 9;
  let hung = 0;
  for (let i = 0; i < n; i++) {
    const x = -HALF_X + 0.6 + (i * (HALF_X * 2 - 1.2)) / (n - 1);
    for (const s of [1, -1] as const) {
      let len = SLOPE_W * 0.92;
      let pitch = PITCH;
      let snapped = false;
      if (s === -1 && gap)
        for (let v = 0.5; v < len; v += 0.1) {
          const open = gap(v);
          if (!open || x + HALF_X + OVERHANG < open[0] || x + HALF_X + OVERHANG > open[1]) continue;
          snapped = true;
          const early = v < 1.5;
          if (early && hung++ % 2 === 1) pitch += rng.range(0.45, 0.7);
          len = v + (early ? rng.range(1.1, 2.6) : rng.range(0.2, 0.7));
          break;
        }
      // Rafter top on the underside plane, from the ridge down.
      const pl = plane([x, 0, RIDGE], s, pitch, 0, SLOPE_W);
      out.push(
        onPlane(
          pl,
          box({ size: [0.16, len, 0.22], at: [0, 0, -0.22], color: WOOD }),
          0,
          len / 2 + 0.1,
          0,
        ),
      );
      // (From a stream of their own: the next rafter breaks at the same place on every LOD.)
      if (snapped && lod === 0)
        out.push(onPlane(pl, splinters(rng.fork(`splinters_${i}`)), 0, len + 0.1, 0));
    }
  }
  out.push(box({ size: [HALF_X * 2, 0.24, 0.3], at: [0, 0, RIDGE - 0.3], color: WOOD }));
  return merge(out);
}

/** Amber glass with the lamp low behind its middle, or the dark of an empty loft. */
const ROSE = { heart: GLOW, edge: [0.42, 0.17, 0.03], dark: [0.03, 0.035, 0.04] } as const;

/**
 * The oculus on the front gable: a rose of eight lights, its glass set back in a moulded stone ring,
 * iron tracery and a boss over it. `lit` false: a hall on fire has no lamp in the loft.
 */
function oculus(lod: Lod, lit: boolean): { ring: Mesh; glass: Mesh } {
  const x = HALF_X + WALL_T / 2;
  const at: Vec3 = [x, 0, EAVES + 1.25];
  const n = SEG(lod, 24, 12, 8);
  // Turned about +Z, then laid on the wall with its axis outward.
  const facing = (m: Mesh): Mesh => place(m, { at, pitch: Math.PI / 2 });
  const ring = facing(
    lathe({
      // From the outer edge in: the other way round every face looks into the stone.
      profile: [
        [0.84, 0],
        [0.84, 0.05],
        [0.78, 0.15],
        [0.66, 0.18],
        [0.6, 0.13],
        [0.6, 0],
      ],
      segments: n,
      color: BONE_DARK,
      strip: 'concrete',
    }),
  );
  const pane = facing(
    lathe({
      profile: [
        [0.62, 0.02],
        [0.3, 0.025],
        [0.001, 0.03],
      ],
      segments: n,
      color: GLOW,
    }),
  );
  const colors = new Float32Array(pane.colors);
  for (let i = 0; i < colors.length; i += 3) {
    const [dy, dz] = [pane.positions[i + 1] ?? 0, (pane.positions[i + 2] ?? 0) - at[2]];
    // The lamp hangs a hand under the middle: the lower lights are the brighter ones.
    const far = Math.min(1, dmath.hypot(dy, dz + 0.15) / 0.62);
    const k = (c: 0 | 1 | 2): number => ROSE.heart[c] + (ROSE.edge[c] - ROSE.heart[c]) * far;
    colors.set(lit ? [k(0), k(1), k(2)] : ROSE.dark, i);
  }
  const bars = Array.from({ length: 4 }, (_, i) =>
    place(box({ size: [0.045, 1.24, 0.045], at: [0, 0, -0.0225], color: IRON }), {
      at: [x + 0.055, 0, at[2]],
      roll: (i * Math.PI) / 4,
    }),
  );
  const boss = place(
    cylinder({ radius: 0.11, length: 0.07, segments: SEG(lod, 12, 8, 6), axis: 'x', color: BRASS }),
    { at: [x + 0.06, 0, at[2]] },
  );
  return { ring: merge([ring, ...bars, boss]), glass: { ...pane, colors } };
}

/** Gable end walls (front and back): lime plaster infill in an oak frame (tie beam, raked
 *  rafters, king post, two struts), the oculus on the front. */
export function gables(
  lod: Lod,
  lit = true,
): {
  walls: Mesh;
  frame: Mesh | null;
  oculus: { ring: Mesh; glass: Mesh } | null;
} {
  const tri: Vec2[] = [
    [-HALF_Y, EAVES],
    [HALF_Y, EAVES],
    [0, RIDGE],
  ];
  const g = prism({ profile: tri, depth: WALL_T, plane: 'yz', color: PLASTER });
  const walls = merge([place(g, { at: [HALF_X, 0, 0] }), place(g, { at: [-HALF_X, 0, 0] })]);
  let frm: Mesh | null = null;
  if (lod < 2) {
    const beams: Mesh[] = [];
    // Beams stand 6 cm proud of the plaster and sink 6 cm into it: face contact.
    const beam = (x: number, a: Vec3, b: Vec3): Mesh => {
      const len = dmath.hypot(b[1] - a[1], b[2] - a[2]);
      const roll = dmath.atan2(b[2] - a[2], b[1] - a[1]);
      const m = box({
        size: [0.12, len, 0.26],
        at: [0, 0, -0.13],
        color: TIMBER,
        bevel: lod === 0 ? 0.02 : 0,
      });
      return place(m, { at: [x, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], roll });
    };
    for (const sx of [1, -1]) {
      const x = sx * (HALF_X + WALL_T / 2);
      const h = RIDGE - EAVES;
      beams.push(
        beam(x, [0, -HALF_Y + 0.2, EAVES + 0.14], [0, HALF_Y - 0.2, EAVES + 0.14]),
        beam(x, [0, 0, EAVES + 0.14], [0, 0, RIDGE - 0.35]),
        beam(x, [0, -HALF_Y * 0.55, EAVES + 0.14], [0, -0.12, EAVES + h * 0.62]),
        beam(x, [0, HALF_Y * 0.55, EAVES + 0.14], [0, 0.12, EAVES + h * 0.62]),
      );
    }
    frm = merge(beams);
  }
  return { walls, frame: frm, oculus: lod < 2 ? oculus(lod, lit) : null };
}

/** An outward-facing feature on the drum at angle `a`: a local box (x out of the wall). */
const onDrum = (m: Mesh, at: Vec3, r: number, a: number, z: number): Mesh =>
  place(m, { at: [at[0] + dmath.cos(a) * r, at[1] + dmath.sin(a) * r, z], yaw: a });

/** Arrow slits and the door (up two steps) on a finished drum, facing outward. */
function drumDetail(lod: Lod, at: Vec3, s: 1 | -1, height: number): Mesh[] {
  const r = TOWER.r;
  const out: Mesh[] = [];
  const side = (s * Math.PI) / 2;
  // Slits: stone surround, a black slot set into it (rear, outer side, between them).
  for (const a of [Math.PI, side, (s * 3 * Math.PI) / 4])
    for (const z of [3.4, 5.4]) {
      if (z + 1 > height - 0.6) continue;
      out.push(
        onDrum(
          box({ size: [0.12, 0.38, 1.1], at: [0, 0, 0], color: BONE_DARK }),
          at,
          r - 0.04,
          a,
          z,
        ),
        onDrum(
          box({ size: [0.06, 0.12, 0.85], at: [0, 0, 0.12], color: SOOT }),
          at,
          r + 0.03,
          a,
          z,
        ),
      );
    }
  // Door on the outer side, up two steps from the ground.
  // Turned 20° toward the rear so its steps stay inside the cone's eaves line.
  const d = s * (Math.PI / 2 + 0.35);
  out.push(
    onDrum(box({ size: [0.14, 1.0, 2.1], at: [0, 0, 0], color: DOOR }), at, r - 0.04, d, 0.95),
    onDrum(
      box({ size: [0.16, 0.18, 2.3], at: [0, -0.59, 0], color: BONE_DARK }),
      at,
      r - 0.03,
      d,
      0.95,
    ),
    onDrum(
      box({ size: [0.16, 0.18, 2.3], at: [0, 0.59, 0], color: BONE_DARK }),
      at,
      r - 0.03,
      d,
      0.95,
    ),
    onDrum(
      box({ size: [0.18, 1.4, 0.26], at: [0, 0, 0], color: BONE_DARK }),
      at,
      r - 0.03,
      d,
      3.05,
    ),
    onDrum(box({ size: [0.4, 1.3, 0.9], at: [0, 0, 0], color: BONE_DARK }), at, r + 0.16, d, 0),
    onDrum(box({ size: [0.3, 1.3, 0.45], at: [0, 0, 0], color: BONE_DARK }), at, r + 0.5, d, 0),
  );
  if (lod === 0)
    for (const z of [1.4, 2.5])
      out.push(
        onDrum(box({ size: [0.04, 0.9, 0.08], at: [0, 0, 0], color: IRON }), at, r + 0.04, d, z),
      );
  return out;
}

/** Sides of a tower's drum. LOD2: an octagon; from there the drum and its cone are a few pixels across. */
const drumSides = (lod: Lod): number => SEG(lod, 22, 14, 8);

/**
 * Where something leaning on the stub of a tower, `height` high, touches it in direction `a` (radians):
 * the distance from the tower's axis and the height of its footing's shoulder (far: of its rim).
 */
export function shoulder(lod: Lod, height: number, a: number): Vec2 {
  const [r, z] = lod === 2 ? [TOWER.r, height] : [TOWER.r + 0.2, height - 0.1];
  const side = (2 * Math.PI) / drumSides(lod);
  // From the middle of the flat it meets; a lathe's first corner is at −90°.
  const from = a + Math.PI / 2;
  const off = from - Math.floor(from / side) * side - side / 2;
  return [(r * dmath.cos(side / 2)) / dmath.cos(off), z];
}

/** Every second course of a drum a shade darker, face by face. */
const banded = (m: Mesh): Mesh =>
  facePainted(m, (_t, corners) => {
    const zs = corners.map((v) => m.positions[v * 3 + 2] ?? 0);
    const [low, high] = [Math.min(...zs), Math.max(...zs)];
    if (high - low < 0.1 || low < 0.99) return undefined;
    const k = Math.round((low - 1) / 0.5) % 2 === 0 ? 1.03 : 0.86;
    return [BONE[0] * k, BONE[1] * k, BONE[2] * k];
  });

/**
 * A rear drum tower of `height` (m above ground) at side s; capped with a team cone if `cap`.
 * Without a cone its top is a hollow wall ring crowned per `crowned` (a course being laid, or
 * broken blocks) instead of a flat disc.
 */
export function tower(
  lod: Lod,
  s: 1 | -1,
  height: number,
  cap: boolean,
  crowned: Crown,
  rng: Rng,
): { drum: Mesh; cap: Mesh | null; beacon: Mesh | null } {
  const at: Vec3 = [TOWER.x, s * TOWER.y, 0];
  const segs = drumSides(lod);
  const r = TOWER.r;
  // Coursed masonry in the profile itself: every 0.5 m course is chamfered back 2.5 cm at its
  // bed joint (LOD0), so the drum reads as laid blocks under raking light, not a pipe. LOD1 is
  // seen from too far for a 2.5 cm chamfer.
  // LOD1 keeps the courses as bands of two shades: a plain drum beside the hall's stones was a pipe.
  const courses: Vec2[] = [];
  const top = cap ? height - 0.4 : height;
  if (lod === 0)
    // (The last joint is in the shadow of the eaves.)
    for (let z = 1.5; z < top - (cap ? 0.7 : 0.2); z += 0.5)
      courses.push([r, z - 0.03], [r - 0.025, z], [r, z + 0.02]);
  if (lod === 1) for (let z = 1.5; z < top - 0.3; z += 0.5) courses.push([r, z]);
  const head: Vec2[] =
    cap && lod === 2
      ? // Far, the cone sits on the bare drum: the collar under its eaves is in the dark.
        [[r, height]]
      : cap
        ? [
            [r, top],
            [r + 0.15, height - 0.35],
            [r + 0.15, height],
            // No top disc: the cone's own base closes the drum.
          ]
        : [
            [r, height],
            [r - 0.45, height],
            [r - 0.45, height - 0.45],
            [0.001, height - 0.45],
          ];
  // It stands on the ground: no underside. LOD2: the plinth ring as one taper.
  const profile: Vec2[] =
    lod === 2
      ? [[r + 0.2, 0], ...(height > 1.2 ? ([[r, 1.0]] as Vec2[]) : []), ...head]
      : [
          [r + 0.2, 0],
          [r + 0.2, Math.min(0.9, height - 0.1)],
          ...(height > 1.2 ? ([[r, 1.0]] as Vec2[]) : []),
          ...courses,
          ...head,
        ];
  const turned = lathe({ profile, segments: segs, at, color: BONE, strip: 'concrete' });
  const ring =
    lod === 0
      ? ashlar(turned, at, r, segs, rng.fork('ashlar'))
      : lod === 1
        ? banded(turned)
        : turned;
  const detail = cap && lod < 2 ? drumDetail(lod, at, s, height) : [];
  const drum = merge([ring, ...detail, ...(cap ? [] : crown(lod, at, r, height, crowned, rng))]);
  if (!cap) return { drum, cap: null, beacon: null };
  // Courses of slates up close; far, one cone in their mean tone.
  const eaves: Vec2 = [r + 0.35, 0.25];
  const rings: readonly Vec2[] =
    lod === 0
      ? [0, 0.17, 0.34, 0.5, 0.65, 0.8].map((t): Vec2 => [eaves[0] * (1 - t), 0.25 + 2.35 * t])
      : lod === 1
        ? [eaves]
        : [];
  // Let 2 cm down over the drum's edge, which closes it.
  const foot: Vec3 = [at[0], at[1], height - 0.02];
  const plain = lathe({
    profile: [[0, 0], [r + 0.45, 0], ...rings, [0, 2.6]],
    segments: segs,
    at: foot,
    color: teamShade(MEAN_TONE),
    strip: 'slate',
  });
  const cone =
    lod === 0
      ? coneSlates(plain, foot, segs, [0, ...rings.map(([, z]) => z), 2.6], rng.fork('cone'))
      : plain;
  const beacon =
    lod < 2
      ? merge([
          // Brass collar seated on the cone where its radius matches, then the beacon mast.
          cylinder({
            radius: 0.28,
            length: 0.1,
            segments: SEG(lod, 12, 6, 4),
            at: [at[0], at[1], height + 2.3],
            color: BRASS,
          }),
          cylinder({
            radius: 0.05,
            length: 1.0,
            segments: 6,
            at: [at[0], at[1], height + 2.85],
            color: IRON,
          }),
          lathe({
            profile: [
              [0.001, 0],
              [0.22, 0.12],
              [0.22, 0.4],
              [0.001, 0.55],
            ],
            segments: SEG(lod, 12, 6, 4),
            at: [at[0], at[1], height + 3.3],
            color: GLOW,
          }),
        ])
      : null;
  return { drum, cap: cone, beacon };
}

/** Porch: eaves on the posts, ridge along X, from the gable wall to its own front pediment. */
const PORCH = {
  back: HALF_X + WALL_T / 2,
  front: HALF_X + 3.4,
  post: 2.1,
  eave: PLINTH + DOOR_ROWS * COURSE,
  pitch: (30 * Math.PI) / 180,
} as const;
const PORCH_RIDGE = PORCH.eave + PORCH.post * dmath.tan(PORCH.pitch);

/** The porch's oak posts, tie beam and plastered pediment (complete stage). */
export function porch(lod: Lod): Mesh {
  const postH = PORCH.eave - 0.25;
  const x = HALF_X + 2.0;
  const parts: Mesh[] = [1, -1].map((s) =>
    lod === 2
      ? // Square far away, its foot buried in the ground; its head is deeper than the beam on it.
        box({
          size: [0.42, 0.42, postH],
          at: [x, s * PORCH.post, 0],
          color: TIMBER,
          omit: ['bottom'],
        })
      : cylinder({
          radius: 0.24,
          length: postH,
          segments: SEG(lod, 16, 8, 8),
          at: [x, s * PORCH.post, postH / 2],
          color: TIMBER,
        }),
  );
  // Tie beam across the post heads, under the roof.
  parts.push(
    box({
      size: [0.3, PORCH.post * 2 + 0.3, 0.25],
      at: [x, 0, postH],
      color: TIMBER,
      bevel: lod === 0 ? 0.02 : 0,
      // LOD2: its top is pressed against the porch roof.
      omit: lod === 2 ? ['top'] : [],
    }),
  );
  // Front pediment: plaster triangle under the roof's front edge, an oak king post.
  const fx = PORCH.front - 0.25;
  const tri: Vec2[] = [
    [-PORCH.post, PORCH.eave],
    [PORCH.post, PORCH.eave],
    [0, PORCH_RIDGE - 0.02],
  ];
  parts.push(
    place(prism({ profile: tri, depth: 0.2, plane: 'yz', color: PLASTER }), { at: [fx, 0, 0] }),
  );
  parts.push(
    box({
      size: [0.36, PORCH.post * 2 + 0.2, 0.22],
      at: [fx, 0, PORCH.eave - 0.22],
      color: TIMBER,
    }),
  );
  if (lod < 2)
    parts.push(
      box({
        size: [0.08, 0.18, PORCH_RIDGE - PORCH.eave - 0.1],
        at: [fx + 0.12, 0, PORCH.eave],
        color: TIMBER,
      }),
    );
  return merge(parts);
}

/** The porch roof (team): two slate slopes, a ridge roll, the chevron on the pediment. */
export function porchRoof(lod: Lod, damaged: boolean, rng: Rng): Mesh {
  const ul = PORCH.front - PORCH.back + 0.25;
  const vl = (PORCH.post + 0.45) / dmath.cos(PORCH.pitch);
  const out: Mesh[] = [];
  for (const s of [1, -1] as const) {
    const pl = plane([PORCH.back, 0, PORCH_RIDGE], s, PORCH.pitch, ul, vl);
    if (lod === 2) out.push(deck(pl, 0, ul, 0, vl, 0.86));
    else {
      out.push(deck(pl, 0, ul, 0, vl, 0.45));
      out.push(...slates(lod, pl, rng, { loss: damaged && s === 1 ? 0.3 : 0 }));
    }
  }
  const z = PORCH_RIDGE + DECK / dmath.cos(PORCH.pitch) + 0.02;
  out.push(tube(lod, [PORCH.back, 0, z], [PORCH.front + 0.25, 0, z], 0.1, 0.1, teamShade(0.66)));
  out.push(
    place(chevronPlan([0, 0, 0], 0.7, 1.2, 0.3, 0.04, TEAM), {
      at: [PORCH.front - 0.14, 0, PORCH.eave + 0.6],
      pitch: -Math.PI / 2,
    }),
  );
  return merge(out);
}

/** The double gate, recessed in the 4 m opening, and its stone surround with a keystone. */
export function gate(lod: Lod): { leaves: Mesh; surround: Mesh | null } {
  const h = DOOR_ROWS * COURSE;
  const x = HALF_X - 0.08;
  const leaves: Mesh[] = [1, -1].map((s) =>
    box({
      size: [0.14, GATE_HALF, h],
      at: [x, (s * GATE_HALF) / 2, PLINTH],
      color: DOOR,
      // Far: it stands in the wall on the plinth, so its foot and head are never seen.
      omit: lod === 2 ? ['bottom'] : [],
    }),
  );
  if (lod === 0)
    for (const s of [1, -1]) {
      for (const z of [0.6, 1.75, 2.9])
        leaves.push(
          box({
            size: [0.04, GATE_HALF - 0.2, 0.12],
            at: [x + 0.08, (s * GATE_HALF) / 2, PLINTH + z],
            color: IRON,
          }),
        );
      // Ring pull.
      leaves.push(
        place(
          lathe({
            profile: [
              [0.07, -0.015],
              [0.09, 0],
              [0.07, 0.015],
            ],
            segments: 10,
            color: BRASS,
          }),
          {
            at: [x + 0.1, s * 0.3, PLINTH + 1.7],
            pitch: Math.PI / 2,
          },
        ),
      );
    }
  const face = HALF_X + WALL_T / 2;
  const surround: Mesh[] = [
    ...[-1, 1].map((s) =>
      box({
        size: [0.16, 0.4, h],
        at: [face + 0.06, s * (GATE_HALF + 0.2), PLINTH],
        color: BONE_DARK,
        bevel: lod === 0 ? 0.03 : 0,
      }),
    ),
    box({
      size: [0.18, GATE_HALF * 2 + 0.9, 0.36],
      at: [face + 0.07, 0, PLINTH + h],
      color: BONE_DARK,
      bevel: lod === 0 ? 0.03 : 0,
    }),
  ];
  if (lod < 2)
    surround.push(
      box({
        size: [0.24, 0.5, 0.46],
        at: [face + 0.1, 0, PLINTH + h - 0.04],
        color: BONE_DARK,
        bevel: lod === 0 ? 0.03 : 0,
      }),
    );
  return { leaves: merge(leaves), surround: lod === 2 ? null : merge(surround) };
}

/** A bracket lamp on the wall beside the gate: iron arm, lantern frame, amber glass. */
export function lamp(lod: Lod): { iron: Mesh; glass: Mesh } | null {
  if (lod === 2) return null;
  const face = HALF_X + WALL_T / 2;
  const y = -(GATE_HALF + 0.75);
  const z = PLINTH + 2.7;
  const iron = merge([
    box({ size: [0.04, 0.16, 0.3], at: [face + 0.02, y, z], color: IRON }),
    box({ size: [0.42, 0.04, 0.04], at: [face + 0.21, y, z + 0.22], color: IRON }),
    box({ size: [0.24, 0.24, 0.05], at: [face + 0.4, y, z + 0.18], color: IRON }),
    box({ size: [0.22, 0.22, 0.04], at: [face + 0.4, y, z - 0.18], color: IRON }),
  ]);
  const glass = box({ size: [0.18, 0.18, 0.32], at: [face + 0.4, y, z - 0.14], color: GLOW });
  return { iron, glass };
}

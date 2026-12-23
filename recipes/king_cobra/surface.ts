// King cobra skin. LOD0 carries real scales: a lattice of low diamond plates over the back and flanks
// (15 rows at midbody, each with its own colour, so the bands are crisp at scale size) and ventral
// scutes across the belly and up the hood's front. LOD1 paints the same bands on the tube; LOD2 is
// too coarse for them, so it paints fewer and broader ones, a colour a face (`farPattern`).

import { dmath, hex, type Mesh, MeshBuilder, type Vec3 } from '@developerz.ai/ts23d';
import {
  add,
  cross,
  even,
  gauss,
  loft,
  mixRgb,
  noise,
  norm,
  scale,
  smooth,
  stations,
  sub,
} from '../_lib/body-plan-kit.ts';
import { facePainted } from '../_lib/surface/face-paint.ts';
import {
  curlAt,
  dustAt,
  dusted,
  marked,
  pinLoftUv,
  SCALE_STRIP,
  scaleUv,
  scarAt,
  scuffAt,
  shedAt,
  WOUND,
  WOUND_TINT,
  woundAt,
} from './material.ts';
import { frameAt, HEAD, halfW, hoodShare, SVL, surfacePoint, TOTAL } from './shape.ts';

export { SCALE_STRIP } from './material.ts';

type Lod = 0 | 1 | 2;

export const COLOUR = {
  olive: hex('#4b4730'),
  dark: hex('#1b1b16'),
  skin: hex('#14130f'),
  band: hex('#d9cf9c'),
  bandEdge: hex('#171612'),
  head: hex('#5c5230'),
  suture: hex('#17140c'),
  throat: hex('#fbf1cf'),
  belly: hex('#ece0b2'),
  bellyDark: hex('#2b2a22'),
  hoodSpot: hex('#15140f'),
  iris: hex('#7a4a22'),
  pupil: hex('#040404'),
  tongue: hex('#1d1a1e'),
  lip: hex('#b7a874'),
} as const;

/** Pale bands: about 40 between head and vent, chevrons pointing at the head (README). */
const BAND_PITCH = SVL / 40;

/** Band strength at (s, a): 1 in the pale band, -1 on its dark edge, 0 between. */
function bandAt(s: number, a: number): number {
  if (s < 0.14) return 0;
  // 0 on the dorsal ridge to 1 low on the flank: one straight arm of the chevron per side, its
  // point on the ridge toward the head, the band widening as it runs down the flank. The arm
  // sweeps back 0.45 of a pitch, so each band stays a crossband of its own; swept a whole
  // pitch the arms lined up with the next band into a viper's zigzag, and at 0.6 they ran so far
  // along the body that the near turn's bands smeared into its speckle (D480).
  const w = Math.min(1, sideOf(a) / 1.9);
  const k = (s - 0.45 * BAND_PITCH * w) / BAND_PITCH;
  const d = Math.abs(k - Math.round(k)) * BAND_PITCH;
  // Fading toward the tail, but the pile's lowest turn (the hero's near side) keeps its bands:
  // faded by 0.85 the near coil read as plain scales.
  const fade = 1 - smooth(TOTAL * 0.62, TOTAL * 0.8, s) * 0.55;
  // Narrow pale bands (one or two scale rows) on a wide olive ground, a thin dark rim only.
  const half = 0.009 + 0.007 * w;
  if (d < half) return fade;
  return d < half + 0.0035 ? -0.5 * fade : 0;
}

/** A scale's diamond fills half of its cell on the lattice (`scaleSheet`); in the other half the dark
 *  skin shows. A tube without scales wears the mean of the two. */
const SCALE_SHARE = 0.5;
const amongScales = (c: Vec3): Vec3 => mixRgb(COLOUR.skin, c, SCALE_SHARE);
/** Mean of a scute from its shaded front edge to its free rear one, against its own colour. */
const SCUTE_SHADE = 0.8;

/** The back between its bands: dark olive, darker toward the tail. */
const dorsalGround = (s: number): Vec3 =>
  mixRgb(COLOUR.olive, COLOUR.dark, 0.2 + 0.8 * smooth(TOTAL * 0.55, TOTAL * 0.8, s));

export function dorsalColour(s: number, a: number, seed: number): Vec3 {
  const base = dorsalGround(s);
  const tone = 0.82 + 0.36 * noise(seed * 0.73, seed * 0.11, 3);
  const b = bandAt(s, a);
  const c =
    b > 0
      ? mixRgb(base, COLOUR.band, b * (0.85 + 0.15 * noise(seed, 2.5, 5)))
      : b < 0
        ? mixRgb(base, COLOUR.bandEdge, -b)
        : base;
  return scale(c, tone);
}

/** The colour that has `mean` as its mean with `c`. */
const leftOver = (mean: Vec3, c: Vec3): Vec3 => [
  Math.max(0, 2 * mean[0] - c[0]),
  Math.max(0, 2 * mean[1] - c[1]),
  Math.max(0, 2 * mean[2] - c[2]),
];

/** Average of the dorsal pattern over a band pitch at s, in the colour of the scales. */
export function dorsalAverage(s: number, a: number): Vec3 {
  const n = 12;
  let c: Vec3 = [0, 0, 0];
  for (let i = 0; i < n; i++)
    c = add(c, dorsalColour(s + ((i + 0.5) / n - 0.5) * BAND_PITCH, a, 1));
  return scale(c, 1 / n / (0.82 + 0.36 * noise(0.73, 0.11, 3)));
}

const ventralAverage = (s: number): Vec3 => {
  let c: Vec3 = [0, 0, 0];
  for (let i = 0; i < 8; i++) c = add(c, ventralColour(s + ((i + 0.5) / 8 - 0.5) * 0.12));
  return scale(c, 1 / 8);
};

/** From and to, metres from the snout: the last of the raised neck, down to where it touches the pile. */
const TONGUE = [0.57, 0.88] as const;

/** Belly colour; `across` is -1..1 over a scute, for the dark net at the hood's edges. */
export function ventralColour(s: number, across = 0): Vec3 {
  const throat = 1 - smooth(0.42, 0.9, s);
  // The dark throat band low on the hood's front, as in front photos.
  const collar = Math.max(gauss(s - 0.47, 0.024), 0.7 * gauss(s - 0.58, 0.016));
  const c = mixRgb(
    // Cream under the raised front; greyed under the pile, where only its edge ever shows.
    mixRgb(COLOUR.belly, COLOUR.bellyDark, smooth(0.9, 1.25, s)),
    COLOUR.throat,
    throat,
  );
  const net = gauss(s - 0.22, 0.07) * smooth(0.52, 0.78, Math.abs(across));
  const plate = mixRgb(c, COLOUR.hoodSpot, Math.max(collar * 0.92, net));
  // Where the neck comes down to lie on the pile the cream narrows to a tongue under the flanks: as wide
  // as before to the end, it was cut off square on the turn it lies on.
  const under = smooth(TONGUE[0], TONGUE[1], s) * (1 - smooth(1.5, 1.7, s));
  const flank = smooth(1.02 - 1.15 * under, 1.3 - 1.15 * under, Math.abs(across));
  return under > 0 ? mixRgb(plate, scale(dorsalGround(s), 0.4), 0.95 * flank) : plate;
}

/** Half the angle the scutes cover at s, from the middle of the belly: wider on the spread hood. */
const scuteReach = (s: number): number => 0.86 + 0.5 * hoodShare(s);

/** Mean of what the near snake shows over one of the far belly's two sides, a sixth of the way
 *  round: the scutes, and past their edge the scales. */
function bellySide(s: number): Vec3 {
  const n = 12;
  const reach = scuteReach(s);
  let c: Vec3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const off = ((i + 0.5) / n) * (Math.PI / 3);
    c = add(
      c,
      off < reach
        ? scale(ventralColour(s, off / reach), SCUTE_SHADE)
        : amongScales(dorsalAverage(s, Math.PI - off)),
    );
  }
  return scale(c, 1 / n);
}

/** Stations of the hood ribs: even the farthest LOD keeps flesh on each of them. */
export const HOOD_RINGS: readonly number[] = [0.125, 0.17, 0.225, 0.3];

/** Quads round the far tube: two over the back a side, two on the belly. */
const FAR_SIDES = 6;
/** The far ring that ends the dark throat collar, which starts on a link's ring. */
const COLLAR_END = 0.49;
const farRings = (joints: readonly number[]): number[] => {
  const start = HEAD.length * 0.9;
  return stations(
    [start, ...HOOD_RINGS, COLLAR_END, ...joints.filter((s) => s > start), TOTAL - 0.004],
    0.01,
  );
};

/**
 * The far tube's pattern, one colour a face, painted on once it is skinned: pale crossbands over the
 * dark olive, and the dark collar across the cream throat. Its rings sit one link (11 cm) apart, too
 * coarse for the 7 cm pitch, so every second stretch between them is a band; as colours shared from
 * ring to ring they averaged the snake to a blank brown tube.
 */
export function farPattern(m: Mesh, joints: readonly number[]): Mesh {
  const us = farRings(joints);
  const ring = FAR_SIDES + 1;
  return facePainted(m, (_t, corners) => {
    if (corners.some((v) => v >= us.length * ring)) return undefined;
    const rows = corners.map((v) => Math.floor(v / ring));
    const cols = corners.map((v) => v % ring);
    const row = Math.min(...rows);
    const side = Math.min(...cols);
    const s = ((us[row] ?? 0) + (us[row + 1] ?? 0)) / 2;
    const a = ((side + 0.5) / FAR_SIDES) * 2 * Math.PI;
    if (sideOf(a) > 2)
      return s > COLLAR_END - 0.06 && s < COLLAR_END
        ? scale(ventralColour(0.47), SCUTE_SHADE)
        : undefined;
    const pale = s > 0.14 && row % 2 === 0;
    // A dark stretch is the pattern's ground and a pale one what its mean leaves over: the two
    // together have the colour of the near snake.
    const ground = dorsalGround(s);
    const c = pale ? leftOver(dorsalAverage(s, a), ground) : ground;
    // Of the story marks only the broad dust: a small one would paint a whole stretch.
    return amongScales(dusted(c, s, a));
  });
}

/** `m` with each quad split between its two darker corners: with rims and crowns in turn from corner to
 *  corner, the dark lines cross and are a net. (All split one way, they ran round the snake like a rope.) */
export function netted(m: Mesh): Mesh {
  const indices = new Uint32Array(m.indices);
  const light = (v: number): number => m.colors[v * 3 + 1] ?? 0;
  for (let t = 0; t + 5 < indices.length; t += 6) {
    const [a, b] = [[...indices.subarray(t, t + 3)], [...indices.subarray(t + 3, t + 6)]];
    const shared = a.filter((v) => b.includes(v));
    const [p] = a.filter((v) => !b.includes(v));
    const [q] = b.filter((v) => !a.includes(v));
    const [x, y] = shared;
    if (p === undefined || q === undefined || x === undefined || y === undefined) continue;
    if (light(p) + light(q) >= light(x) + light(y)) continue;
    // `a` runs p → u → w; the other way across the quad are p → u → q and p → q → w.
    const i = a.indexOf(p);
    const [u = x, w = y] = [a[(i + 1) % 3], a[(i + 2) % 3]];
    indices.set([p, u, q, p, q, w], t);
  }
  return { ...m, indices };
}

/** The tube under the scales: dark interscale skin at LOD0, painted bands at LOD1, averaged at LOD2. */
export function trunkMesh(lod: Lod, joints: readonly number[]): Mesh {
  const start = HEAD.length * 0.9;
  const us =
    lod === 2
      ? farRings(joints)
      : stations(
          [
            // LOD0's tube lies under the scales: rings only where the body curves.
            ...even(start, 0.8, lod === 0 ? 56 : 64),
            ...even(0.8, TOTAL - 0.004, lod === 0 ? 150 : 220),
          ],
          0.002,
        );
  const sides = lod === 0 ? 20 : lod === 1 ? 14 : FAR_SIDES;
  const row = new Map(us.map((s, i) => [s, i]));
  /** LOD1 has a corner where every second scale of LOD0 would be: rim dark and crown light in turn draw
   *  the net on the back, ring by ring the plates of the belly. (One colour, it was a smooth hose.) */
  const relief = (s: number, a: number): number => {
    const [i, j] = [row.get(s) ?? 0, Math.round((a / (2 * Math.PI)) * sides)];
    return sideOf(a) > 2.04 ? (i % 2 === 0 ? 1.2 : 0.8) : (i + j) % 2 === 0 ? 1.8 : 0.6;
  };
  const mesh = loft({
    us,
    sides,
    strip: SCALE_STRIP,
    // Sunk under the scales at LOD0, but never past the axis where the tail tip is thinner than that.
    // Six flats inside a round are a sixth too thin: the far coil's turns stood apart and showed daylight.
    point: (s, a) =>
      surfacePoint(
        s,
        a,
        lod === 0
          ? -Math.min(0.0006, 0.4 * halfW(s))
          : lod === 2
            ? 0.15 * halfW(s) * smooth(0.85, 1.05, s)
            : 0,
      ),
    color: (_p, _n, s, a) => {
      if (lod === 0) return COLOUR.skin;
      // The far back is painted face by face once it is skinned (`farPattern`); the belly shades from
      // its cream middle into the dark edge of the hood and neck.
      if (lod === 2) {
        if (sideOf(a) < 2) return amongScales(dusted(dorsalAverage(s, a), s, a));
        const cream = scale(ventralAverage(s), SCUTE_SHADE);
        // The corner at the edge takes what the middle leaves of the side's mean.
        const edge = leftOver(bellySide(s), cream);
        return dusted(sideOf(a) > 2.5 ? cream : edge, s, a);
      }
      if (sideOf(a) > 2.04) {
        const c = ventralColour(s, (Math.PI - sideOf(a)) / 1.1);
        return scale(dusted(c, s, a), SCUTE_SHADE * relief(s, a));
      }
      const c = dorsalColour(s, a, 1);
      return scale(
        amongScales(marked(scale(c, 1 / (0.82 + 0.36 * noise(0.73, 0.11, 3))), s, a)),
        relief(s, a),
      );
    },
  });
  // Interscale skin is matte; the far tube shows the scales' mean sheen.
  return pinLoftUv(lod === 1 ? netted(mesh) : mesh, us, sides, (s, a) =>
    lod === 0 ? [0, 0] : sideOf(a) > (lod === 2 ? 2.5 : 2.04) ? [0.55, 0] : [0.72, shedAt(s, a)],
  );
}

/** A low pyramid per scale, corners on the lattice so neighbours share positions. Each corner
 *  carries the pattern's colour at its own point, so band edges run clean across the scales. */
function diamond(
  b: MeshBuilder,
  q: readonly Vec3[],
  peak: Vec3,
  colors: readonly Vec3[],
  crownColor: Vec3,
  dull: number,
): void {
  const [rim, crown] = [scaleUv(0.06, dull), scaleUv(0.92, dull)];
  const n = q.length;
  for (let i = 0; i < n; i++) {
    const [p0, p1] = [q[i] as Vec3, q[(i + 1) % n] as Vec3];
    const [c0, c1] = [colors[i] as Vec3, colors[(i + 1) % n] as Vec3];
    const f = norm(cross(sub(p1, p0), sub(peak, p0)));
    const up = norm(
      sub(peak, scale(add(add(q[0] as Vec3, q[1] as Vec3), add(q[2] as Vec3, q[3] as Vec3)), 0.25)),
    );
    const flip = f[0] * up[0] + f[1] * up[1] + f[2] * up[2] < 0;
    const fn = flip ? scale(f, -1) : f;
    const shade = norm(add(scale(fn, 0.55), scale(up, 0.45)));
    const [a, c] = flip ? [p1, p0] : [p0, p1];
    const [ca, cc] = flip ? [c1, c0] : [c0, c1];
    const i0 = b.vertex({ p: a, n: shade, uv: rim, color: ca });
    const i1 = b.vertex({ p: c, n: shade, uv: rim, color: cc });
    const i2 = b.vertex({ p: peak, n: up, uv: crown, color: scale(crownColor, 1.14) });
    b.tri(i0, i1, i2);
  }
}

const ROW_LENGTH = 0.0165;
const DORSAL_ROWS = 15;
/** Half-angle of the section the dorsal scales cover; the scutes take the rest. */
const COVER = 2.28;

/** Back and flank scales: one connected diamond lattice from nape to tail tip. */
export function scaleSheet(): Mesh {
  const b = new MeshBuilder();
  const start = HEAD.length + 0.012;
  const rows = Math.floor((TOTAL - 0.05 - start) / (ROW_LENGTH / 2));
  const across = DORSAL_ROWS;
  const point = (i: number, j: number, lift: number): Vec3 => {
    const s = start + (i * ROW_LENGTH) / 2;
    return surfacePoint(s, (j / across) * COVER, lift);
  };
  for (let i = 0; i < rows; i++)
    for (let j = -across; j < across; j++) {
      if ((i + j) % 2 !== 0) continue;
      const s = start + ((i + 1) * ROW_LENGTH) / 2;
      const a = ((j + 0.5) / across) * COVER;
      const fade = 1 - smooth(TOTAL - 0.45, TOTAL - 0.05, s) * 0.55;
      // Scar tissue heals flat and slightly sunken; lifted pre-shed skin stands a hair proud.
      const scar = scarAt(s, a);
      const shed = shedAt(s, a);
      const dull = Math.max(shed, dustAt(s, a));
      const raise =
        0.0013 * fade * (1 - 0.85 * scar) + 0.0003 * shed + 0.0016 * curlAt(s, a) - 0.0006 * scar;
      const q = [
        point(i, j, -0.0003),
        point(i, j + 1, -0.0003),
        point(i + 2, j + 1, -0.0003),
        point(i + 2, j, -0.0003),
      ];
      // Diamond corners: mid-points of the lattice cell's edges, overlapping toward the tail.
      const mid = (u: Vec3, v: Vec3): Vec3 => scale(add(u, v), 0.5);
      const d = [
        mid(q[0] as Vec3, q[1] as Vec3),
        mid(q[1] as Vec3, q[2] as Vec3),
        mid(q[2] as Vec3, q[3] as Vec3),
        mid(q[3] as Vec3, q[0] as Vec3),
      ];
      // Corner (row, column) on the lattice, in half rows and columns from this cell's origin.
      const seed = i * 37 + j * 11;
      const at = (di: number, dj: number): Vec3 => {
        const [cs, ca] = [start + ((i + di) * ROW_LENGTH) / 2, ((j + dj) / across) * COVER];
        return marked(dorsalColour(cs, ca, seed), cs, ca);
      };
      diamond(
        b,
        d,
        surfacePoint(s + ROW_LENGTH * 0.12, a, raise),
        [at(0, 0.5), at(1, 1), at(2, 0.5), at(1, 0)],
        marked(dorsalColour(s, a, seed), s, a),
        dull,
      );
    }
  return b.build();
}

/** Scar tissue on a belly plate: pale and puckered in the middle, drawn in from a brown edge. */
const healed = (c: Vec3, off: number | null): Vec3 =>
  off === null ? c : mixRgb(WOUND_TINT[1], WOUND_TINT[0], smooth(0.95, 0.45, Math.abs(off)));

/** Ventral scutes: broad plates, one per ventral count, across the belly and the hood's front. */
export function scutes(): Mesh {
  const b = new MeshBuilder();
  const count = 241;
  const pitch = SVL / count;
  for (let i = 0; i < count + 62; i++) {
    const s0 = 0.062 + pitch * (Math.min(i, count) + Math.max(0, i - count) * 1.25);
    // The scar is a few millimetres wide: on an eighth of a plate it was a row of bricks.
    const segs = s0 > WOUND.from - 0.01 && s0 < WOUND.to ? 40 : 8;
    if (s0 > TOTAL - 0.06) break;
    const s1 = s0 + pitch * 1.08;
    const reach = scuteReach(s0);
    const tone = 0.93 + 0.1 * noise(i * 0.7, 3.1, 8);
    const at = (s: number, k: number, lift: number): Vec3 =>
      surfacePoint(s, Math.PI + (k / segs - 0.5) * 2 * reach, lift);
    for (let k = 0; k < segs; k++) {
      // Each plate rises toward its free rear edge, whose shadow line separates the scutes; where it
      // was torn the edge has grown back short.
      const across = (2 * (k + 0.5)) / segs - 1;
      // Corner by corner, at its own place on the snake: by the plate, the line went down in steps.
      const [left, right] = [(2 * k) / segs - 1, (2 * (k + 1)) / segs - 1];
      const offs = [woundAt(s0, left), woundAt(s0, right), woundAt(s1, right), woundAt(s1, left)];
      const lift = (v: number): number => {
        const off = offs[v] ?? null;
        return 0.0012 * (1 - 1.3 * (off === null ? 0 : 1 - off * off));
      };
      const q = [
        at(s0, k, -0.0002),
        at(s0, k + 1, -0.0002),
        at(s1, k + 1, lift(2)),
        at(s1, k, lift(3)),
      ];
      const n0 = norm(cross(sub(q[1] as Vec3, q[0] as Vec3), sub(q[3] as Vec3, q[0] as Vec3)));
      const f = frameAt(s0);
      const c = sub(q[0] as Vec3, f.p);
      const outward = dot3(n0, c) >= 0;
      const n = outward ? n0 : scale(n0, -1);
      // Tail scutes dragged over rock are scuffed matte and greyed at the free edge.
      const scuff = scuffAt(s0, k);
      const a = Math.PI + ((k + 0.5) / segs - 0.5) * 2 * reach;
      // Dust without the story marks: a mark would paint a whole plate.
      const plate = mixRgb(scale(ventralColour(s0, across), tone), [0.3, 0.29, 0.26], scuff * 0.5);
      const colors = offs.map((off) => dusted(healed(plate, off), s0, a));
      const ids = q.map((p, v) =>
        b.vertex({
          p,
          n,
          uv: scaleUv(v < 2 ? 0.2 : 0.62 - 0.5 * scuff),
          color: v < 2 ? scale(colors[v] ?? plate, 0.42) : (colors[v] ?? plate),
        }),
      );
      const [i0, i1, i2, i3] = [ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0, ids[3] ?? 0];
      if (outward) b.quad(i0, i1, i2, i3);
      else b.quad(i0, i3, i2, i1);
    }
  }
  return b.build();
}

const dot3 = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const sideOf = (a: number): number => Math.abs(dmath.atan2(dmath.sin(a), dmath.cos(a)));

// The white shark's big fins as true planforms: first dorsal, pectorals and the crescent caudal, one
// plate from tip to tip whose two lobes ride their own bone chains. Dimensions come from anatomy and README.md.

import { dmath, type Mesh, MeshBuilder, mappedOf, type Vec3 } from '@developerz.ai/ts23d';
import {
  add,
  cross,
  curve3,
  even,
  gauss,
  loft,
  mixRgb,
  plate,
  scale,
  smooth,
  sub,
} from '../_lib/body-plan-kit.ts';
import {
  axisZ,
  COLOUR,
  L,
  plainPoint,
  T_CAUDAL,
  T_DORSAL,
  T_PECTORAL,
  topZ,
  xOf,
} from './anatomy.ts';
import { SKIN } from './material.ts';

type Lod = 0 | 1 | 2;

const spanRings = (lod: Lod, links: number): number[] =>
  even(0, 0.992, lod === 0 ? 26 : lod === 1 ? 8 : links);
const chordSides: readonly [number, number, number] = [18, 8, 4];

export const DORSAL = { height: 0.478, length: 0.492, base: 0.39 } as const;
export const PECTORAL = { margin: 0.836 } as const;
export const CAUDAL = { upper: 0.994, lower: 0.9 } as const;

const dorsalRoot: Vec3 = [xOf(T_DORSAL), 0, topZ(T_DORSAL) - 0.02];
/** The apex stands the published height above the back directly under it. */
export const DORSAL_TIP: Vec3 = [dorsalRoot[0] - 0.3, 0, topZ(T_DORSAL + 0.3 / L) + DORSAL.height];

/** A torn notch in the first dorsal's trailing edge, 0..1 of the chord pulled back, at span u. */
export const dorsalNotch = (u: number): number =>
  0.42 * gauss((u - 0.56) / 0.035, 1) + 0.12 * gauss((u - 0.8) / 0.02, 1);

export function dorsalFin(lod: Lod): Mesh {
  const [r, tip] = [dorsalRoot, DORSAL_TIP];
  const rear: Vec3 = [r[0] - DORSAL.length, 0, topZ(T_DORSAL + DORSAL.length / 4.5) - 0.012];
  const lead = curve3([r, [r[0] - 0.115, 0, r[2] + 0.225], [r[0] - 0.225, 0, r[2] + 0.385], tip]);
  const back = curve3([
    rear,
    [r[0] - 0.385, 0, r[2] + 0.115],
    [r[0] - 0.335, 0, r[2] + 0.285],
    tip,
  ]);
  // Up close the trailing edge carries a bitten notch, healed dark round its rim.
  const notch = (u: number): number => (lod === 2 ? 0 : dorsalNotch(u));
  return plate({
    lead,
    trail: (u) => {
      const [a, b, k] = [lead(u), back(u), notch(u)];
      return [b[0] + (a[0] - b[0]) * k, b[1], b[2] + (a[2] - b[2]) * k];
    },
    thick: (u) => 0.036 * dmath.pow(1 - u, 0.8) + 0.0025,
    us: spanRings(lod, 2),
    sides: chordSides[lod],
    normal: [0, 1, 0],
    strip: SKIN,
    color: (_p, _n, u, c) =>
      mixRgb(
        mixRgb(COLOUR.back, COLOUR.backDark, 0.45 + 0.4 * u),
        COLOUR.tip,
        Math.max(0.85 * smooth(0.7, 1, c), 0.6 * smooth(0.04, 0.2, notch(u)) * smooth(0.6, 0.9, c)),
      ),
  });
}

/**
 * Parasitic copepods: small elongate brown bodies clinging in a cluster on the first dorsal's
 * trailing edge and on the pectorals' upper face, head into the flow. LOD0 only.
 */
export function copepods(lod: Lod, at: readonly Vec3[]): Mesh[] {
  if (lod !== 0) return [];
  return at.map((p, i) =>
    loft({
      us: even(0, 1, 5),
      sides: 6,
      strip: SKIN,
      point: (u, a) => {
        const len = 0.034 + 0.008 * dmath.sin(i * 2.3);
        const r = 0.0085 * dmath.pow(dmath.sin(Math.PI * (0.08 + 0.84 * u)), 0.7);
        return [p[0] - len * (u - 0.4), p[1] + r * dmath.cos(a), p[2] + 0.6 * r * dmath.sin(a)];
      },
      color: (_p, _n, u) => mixRgb(COLOUR.copepod, COLOUR.tip, 0.3 * u),
    }),
  );
}

/** Copepod seats on the dorsal fin: mid-plane points on its rear third, along the notch. */
export const dorsalCopepods = (): Vec3[] =>
  [0.26, 0.3, 0.34, 0.38, 0.43, 0.47, 0.66, 0.72].map((u, i) => {
    const r = dorsalRoot;
    const lead = curve3([
      r,
      [r[0] - 0.115, 0, r[2] + 0.225],
      [r[0] - 0.225, 0, r[2] + 0.385],
      DORSAL_TIP,
    ]);
    const rear: Vec3 = [r[0] - DORSAL.length, 0, topZ(T_DORSAL + DORSAL.length / 4.5) - 0.012];
    const back = curve3([
      rear,
      [r[0] - 0.385, 0, r[2] + 0.115],
      [r[0] - 0.335, 0, r[2] + 0.285],
      DORSAL_TIP,
    ]);
    const [a, b] = [lead(u), back(u)];
    const c = 0.72 + 0.06 * (i % 2);
    // Seated on the skin of one face: the plate's half-thickness there, most on the camera side.
    const face = 0.036 * dmath.pow(1 - u, 0.8) + 0.0025;
    const lens = Math.sqrt(1 - dmath.pow(2 * c - 1, 2)) * (1 - 0.65 * c);
    const side = i % 3 === 2 ? 1 : -1;
    return [a[0] + (b[0] - a[0]) * c, side * face * lens, a[2] + (b[2] - a[2]) * c];
  });

const pecRoot = (side: 1 | -1, t: number): Vec3 => {
  const p = plainPoint(t, 2.02);
  return [p[0], (p[1] - 0.05) * side, p[2] + 0.05];
};

export const pectoralTip = (side: 1 | -1): Vec3 => {
  const r = pecRoot(side, T_PECTORAL);
  return add(r, [-0.52, 0.56 * side, -0.33]);
};

/** A healed bite across a pectoral, 0..1 at (span u, chord c): an arc of tooth punctures, the
 *  bitten shark's jaw having closed over the fin's middle. */
export function biteAt(u: number, c: number): number {
  const d = dmath.hypot((u - 0.42) * 1.1, (c - 0.15) * 0.7);
  const arc = gauss((d - 0.2) / 0.014, 1) * smooth(0.25, 0.4, c);
  const teeth = dmath.pow(Math.max(0, dmath.cos(dmath.atan2(c - 0.15, u - 0.42) * 16)), 0.6);
  return Math.min(1, arc * teeth * 1.3);
}

/** One fin from two of the same form: its upward faces from `above`, the others from `below`. Few corners
 *  go round a far fin, and one shared at its edge would run each side's colour over half of the other. */
function twoSided(above: Mesh, below: Mesh): Mesh {
  const b = new MeshBuilder();
  const made = new Map<string, number>();
  const at = (a: ArrayLike<number>, v: number): Vec3 => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < above.indices.length; t += 3) {
    const v = [
      above.indices[t] ?? 0,
      above.indices[t + 1] ?? 0,
      above.indices[t + 2] ?? 0,
    ] as const;
    const [p, q, r] = [
      at(above.positions, v[0]),
      at(above.positions, v[1]),
      at(above.positions, v[2]),
    ];
    const up = cross(sub(q, p), sub(r, p))[2] > 0;
    const m = up ? above : below;
    const corner = (k: number): number => {
      const key = `${up}:${k}`;
      const id =
        made.get(key) ??
        b.vertex({
          p: at(m.positions, k),
          n: at(m.normals, k),
          uv: [m.uvs[k * 2] ?? 0, m.uvs[k * 2 + 1] ?? 0],
          color: at(m.colors, k),
        });
      made.set(key, id);
      return id;
    };
    b.tri(corner(v[0]), corner(v[1]), corner(v[2]));
  }
  return { ...b.build(), ...mappedOf(above, below) };
}

export function pectoralFin(side: 1 | -1, lod: Lod): Mesh {
  if (lod === 0) return pectoral(side, lod);
  return twoSided(pectoral(side, lod, 0), pectoral(side, lod, 1));
}

/** `face` holds the whole fin to the colour of one side: 0 the upper, 1 the under one. */
function pectoral(side: 1 | -1, lod: Lod, face?: 0 | 1): Mesh {
  const r = pecRoot(side, T_PECTORAL);
  const back = pecRoot(side, T_PECTORAL + 0.09);
  const tip = pectoralTip(side);
  const at = (p: Vec3, u: number, sweep: number, drop: number): Vec3 =>
    add(add(p, scale(add(tip, scale(p, -1)), u)), [sweep, 0, drop]);
  return plate({
    lead: curve3([r, at(r, 0.34, 0.05, 0.012), at(r, 0.7, 0.045, 0.012), tip]),
    trail: curve3([back, at(back, 0.32, -0.05, 0.02), at(back, 0.68, -0.03, 0.014), tip]),
    // A thick, muscular root tapering fast to a thin, flexible trailing edge and tip.
    thick: (u) => 0.08 * dmath.pow(1 - u, 1.5) + 0.004,
    us: spanRings(lod, 2),
    sides: chordSides[lod],
    strip: SKIN,
    // Grey above, white below with the black underside tip of the species; the upper face darkens
    // toward its tip and along its trailing edge too.
    color: (_p, n, u, c) => {
      const under = face ?? smooth(0.15, -0.25, n[2]);
      const edge = Math.max(smooth(0.72, 0.95, u), smooth(0.68, 0.95, c));
      const top = mixRgb(
        mixRgb(COLOUR.back, COLOUR.backDark, 0.35 + 0.4 * u),
        COLOUR.tip,
        0.9 * edge,
      );
      // A healed bite on the camera-side fin: a crescent of pale tooth scars across its middle.
      const bite = side < 0 ? biteAt(u, c) : 0;
      const low = mixRgb(COLOUR.belly, COLOUR.tip, smooth(0.8, 0.93, u));
      // Healed tooth scars are pale grey-white on the dark fin.
      return mixRgb(mixRgb(top, COLOUR.belly, 0.8 * bite), low, under);
    },
  });
}

export const CAUDAL_ROOT: Vec3 = [xOf(T_CAUDAL), 0, axisZ(T_CAUDAL)];
const R = CAUDAL_ROOT;
export const UPPER_TIP: Vec3 = [-2.25, 0, R[2] + 0.765];
export const LOWER_TIP: Vec3 = [R[0] - 0.5, 0, R[2] - 0.745];
export const FORK: Vec3 = [R[0] - 0.4, 0, R[2] - 0.03];
/** Front of the caudal fin's root, inside the peduncle: both lobes' leading edges start here. */
export const CAUDAL_FRONT: Vec3 = [R[0] + 0.14, 0, R[2] + 0.005];

const upperLead = curve3([
  CAUDAL_FRONT,
  [R[0] - 0.13, 0, R[2] + 0.215],
  [R[0] - 0.42, 0, R[2] + 0.5],
  UPPER_TIP,
]);
const upperTrail = curve3([
  FORK,
  [R[0] - 0.47, 0, R[2] + 0.2],
  [R[0] - 0.56, 0, R[2] + 0.48],
  UPPER_TIP,
]);
const lowerLead = curve3([
  CAUDAL_FRONT,
  [R[0] - 0.09, 0, R[2] - 0.22],
  [R[0] - 0.27, 0, R[2] - 0.47],
  LOWER_TIP,
]);
const lowerTrail = curve3([
  FORK,
  [R[0] - 0.44, 0, R[2] - 0.2],
  [R[0] - 0.455, 0, R[2] - 0.45],
  LOWER_TIP,
]);

/** Fin parameter w (0 upper tip, 0.5 root chord, 1 lower tip) → lobe span 0 root .. 1 tip. */
const lobeSpan = (w: number): number => Math.abs(2 * w - 1);

/**
 * The crescent tail as ONE plate swept from the upper lobe's tip, through the root chord (from
 * inside the peduncle back to the fork), to the lower lobe's tip: one surface, so nothing can
 * open between the lobes.
 */
export function caudalFin(lod: Lod): Mesh {
  const rings = spanRings(lod, 3);
  const us = [
    ...rings.map((r) => (1 - r) / 2).reverse(),
    ...rings.slice(1).map((r) => (1 + r) / 2),
  ];
  const edge =
    (up: (u: number) => Vec3, down: (u: number) => Vec3) =>
    (w: number): Vec3 =>
      w < 0.5 ? up(lobeSpan(w)) : down(lobeSpan(w));
  return plate({
    lead: edge(upperLead, lowerLead),
    trail: edge(upperTrail, lowerTrail),
    thick: (w) => (w < 0.5 ? 0.04 : 0.036) * dmath.pow(1 - lobeSpan(w), 1.1) + 0.0025,
    us,
    sides: chordSides[lod],
    normal: [0, 1, 0],
    strip: SKIN,
    color: (_p, _n, w, c) =>
      mixRgb(
        mixRgb(COLOUR.back, COLOUR.backDark, 0.35 + 0.45 * lobeSpan(w)),
        COLOUR.tip,
        0.85 * Math.max(smooth(0.68, 1, c), smooth(0.8, 1, lobeSpan(w))),
      ),
  });
}

export const pectoralRoot = pecRoot;

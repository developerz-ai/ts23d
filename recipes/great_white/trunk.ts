// The white shark's trunk: one loft from snout to precaudal pit carrying the gill slits, the caudal
// keels, the mouth pocket and the countershading with its ragged, sharp boundary; plus eyes, nostrils
// and the small median and pelvic fins, which ride the spine.

import { type BodyPlan, dmath, type Mesh, merge, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import {
  add,
  cross,
  curve3,
  even,
  gauss,
  loft,
  mixRgb,
  norm,
  plate,
  scale,
  stations,
  sub,
  TAU,
} from '../_lib/body-plan-kit.ts';
import {
  axisZ,
  COLOUR,
  GILLS,
  gillField,
  L,
  MOUTH,
  plainPoint,
  pocketMask,
  T_CAUDAL,
  T_EYE,
  tOf,
} from './anatomy.ts';
import { SKIN } from './material.ts';
import { keelAt, trunkColour, warpAngle } from './skin-colour.ts';
import { mouthLine, nostril, pores } from './skin-detail.ts';

type Lod = 0 | 1 | 2;

/** The finished trunk surface: grooves, keels and pocket applied to the plain section. */
function trunkPoint(t: number, raw: number, lod: Lod): Vec3 {
  const a = warpAngle(t, raw, SIDES[lod]);
  const p = plainPoint(t, a);
  const c = axisZ(t);
  let [y, z] = [p[1], p[2] - c];
  const r = dmath.hypot(y, z) || 1;
  let push = 0;
  if (lod < 2) {
    const g = gillField(t, a);
    push += -0.024 * g.slit + 0.009 * g.lip;
    push -= 0.012 * eyeDent(p);
  }
  y += (y / r) * push;
  z += (z / r) * push;
  // The caudal keel: a low horizontal blade along each side of the peduncle.
  const keel = keelAt(t);
  y += Math.sign(y) * 0.085 * keel * gauss(z, 0.026);
  const pocket = z < 0 ? MOUTH.pocket * pocketMask(p[0], y) : 0;
  return [p[0], y, c + z + pocket];
}

const EYE_ANGLE = 1.2;
export const eyeCentre = (side: 1 | -1): Vec3 => {
  const p = plainPoint(T_EYE, EYE_ANGLE);
  return [p[0], p[1] * side, p[2]];
};

function eyeDent(p: Vec3): number {
  const e = eyeCentre(p[1] >= 0 ? 1 : -1);
  return gauss(dmath.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]), 0.05);
}

// LOD1 keeps enough rings that fins, gills and the colour line survive the first switch; LOD2's
// eight sides are even so one column still bends onto the ragged colour line.
const RINGS: readonly [number, number, number] = [120, 96, 0];
const SIDES: readonly [number, number, number] = [88, 40, 8];

function trunkStations(plan: BodyPlan, lod: Lod): number[] {
  const end = T_CAUDAL + 0.042;
  const joints = (plan.chains[0]?.links ?? []).map((l) => tOf(l.bone.head[0]));
  if (lod === 2) return stations([0.004, 0.022, ...joints.filter((t) => t > 0.03), end]);
  const near = (c: number, half: number, n: number): number[] => even(c - half, c + half, n);
  const gills = GILLS.flatMap((g) => (lod === 0 ? near(g, 0.022, 20) : near(g, 0.012, 4)));
  const mouth = even(MOUTH.tFront - 0.012, 0.13, lod === 0 ? 26 : 8);
  const snout = even(0.0015, 0.05, lod === 0 ? 16 : 6);
  const eye = lod === 0 ? near(T_EYE, 0.018, 8) : [];
  return stations(
    [...even(0.05, end, RINGS[lod]), ...gills, ...mouth, ...snout, ...eye, ...joints, end],
    lod === 0 ? 4e-4 : 1.5e-3,
  );
}

export function trunkMesh(plan: BodyPlan, lod: Lod): Mesh {
  return loft({
    us: trunkStations(plan, lod),
    sides: SIDES[lod],
    strip: SKIN,
    metres: [L, 2.6],
    stripHeight: 3,
    point: (t, a) => trunkPoint(t, a, lod),
    color: (p, _n, t, a) => trunkColour(p, t, a, SIDES[lod]),
  });
}

/** Eye: a glossy black ball seated in its dent, an iris a shade off black round the pupil, and the
 *  eyelid's rim of darker skin (the white shark has no nictitating membrane). From any distance it
 *  is one black disc: a pale band round the pupil made it a button. */
export function eyeMesh(side: 1 | -1, lod: Lod): Mesh {
  const c = eyeCentre(side);
  // Square to the skin, which slopes in to the snout: aimed straight out from the axis, the ball
  // stood proud in front and drowned behind.
  const along = sub(plainPoint(T_EYE - 0.004, EYE_ANGLE), plainPoint(T_EYE + 0.004, EYE_ANGLE));
  const round = sub(plainPoint(T_EYE, EYE_ANGLE + 0.02), plainPoint(T_EYE, EYE_ANGLE - 0.02));
  const n = norm(cross(along, round));
  const outward = n[1] * plainPoint(T_EYE, EYE_ANGLE)[1] < 0 ? -1 : 1;
  const out: Vec3 = [n[0] * outward, Math.abs(n[1]) * side, n[2] * outward];
  // Sunk in its dent near; on the coarser trunks, which have none, it has to stand out of the skin.
  const centre = add(c, scale(out, lod === 0 ? -0.029 : -0.024));
  const R = 0.031;
  const [rings, sides] = lod === 0 ? [10, 18] : lod === 1 ? [4, 8] : [2, 4];
  // Ball poles along the outward axis, so the iris and pupil are rings about it.
  const u0 = norm(Math.abs(out[2]) > 0.9 ? [1, 0, 0] : cross(out, [0, 0, 1]));
  const v0 = cross(out, u0);
  const ball = loft({
    us: even(0.06, 0.94, rings),
    sides,
    strip: 'plastic',
    point: (u, a) => {
      const th = u * Math.PI;
      const ring = add(scale(u0, dmath.cos(a)), scale(v0, dmath.sin(a)));
      return add(centre, add(scale(out, R * dmath.cos(th)), scale(ring, R * dmath.sin(th))));
    },
    // Pupil, iris, then the dark sclera under the lid.
    color: (_p, _n, u) => (u > 0.18 && u < 0.34 ? COLOUR.iris : COLOUR.eye),
  });
  if (lod === 2) return ball;
  // The lid: a soft ring of skin hugging the visible rim of the ball.
  const lid = loft({
    us: even(0, 1, lod === 0 ? 28 : 10),
    sides: lod === 0 ? 8 : 5,
    strip: SKIN,
    point: (u, a) => {
      const th = u * TAU;
      const rim = add(scale(u0, dmath.cos(th)), scale(v0, dmath.sin(th)));
      const at = add(centre, add(scale(out, R * 0.62), scale(rim, R * 0.84)));
      const r = 0.0075;
      return add(at, add(scale(rim, r * dmath.cos(a)), scale(out, r * 0.5 * dmath.sin(a))));
    },
    color: () => COLOUR.lid,
  });
  return merge([ball, lid]);
}

interface SmallFin {
  readonly t: number;
  readonly base: number;
  readonly out: Vec3;
  readonly from: Vec3;
}

function smallFin(f: SmallFin, lod: Lod, pale: boolean): Mesh {
  const front = f.from;
  const rear: Vec3 = [front[0] - f.base, front[1], front[2]];
  const tip = add(add(front, f.out), [-f.base * 0.75, 0, 0]);
  const lead = curve3([front, add(add(front, scale(f.out, 0.6)), [-f.base * 0.2, 0, 0]), tip]);
  const trail = curve3([rear, add(add(rear, scale(f.out, 0.4)), [f.base * 0.12, 0, 0]), tip]);
  return plate({
    lead,
    trail,
    thick: (u) => 0.012 * (1 - u) + 0.002,
    us: even(0, 0.985, lod === 0 ? 6 : 2),
    sides: lod === 0 ? 10 : 4,
    strip: SKIN,
    color: (_p, n) =>
      mixRgb(pale ? COLOUR.belly : COLOUR.back, COLOUR.backDark, n[2] > 0 ? 0.5 : 0),
  });
}

/** Second dorsal, anal and pelvic fins: small, carried by the spine. */
export function smallFins(lod: Lod): Mesh[] {
  const at = (t: number, a: number, sink: number): Vec3 => {
    const p = plainPoint(t, a);
    return [p[0], p[1], p[2] + (a < 1 ? -sink : sink)];
  };
  const pelvic = (side: 1 | -1): Mesh => {
    const p = at(0.615, TAU * 0.36, 0.05);
    return smallFin(
      {
        t: 0.615,
        base: 0.2,
        from: [p[0], p[1] * side * 0.8, p[2]],
        out: [-0.02, 0.17 * side, -0.15],
      },
      lod,
      true,
    );
  };
  return [
    smallFin({ t: 0.79, base: 0.09, from: at(0.79, 0, 0.03), out: [0, 0, 0.1] }, lod, false),
    smallFin(
      { t: 0.805, base: 0.08, from: at(0.805, Math.PI, 0.03), out: [0, 0, -0.09] },
      lod,
      true,
    ),
    pelvic(1),
    pelvic(-1),
  ];
}

/** Everything on the head that stays rigid with it. */
export const faceDetail = (lod: Lod, rng: Rng): Mesh[] => [
  ...mouthLine(lod),
  ...(lod === 0 ? [...nostril(1), ...nostril(-1), ...pores(rng)] : []),
];

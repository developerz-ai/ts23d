// The bluefin's trunk and eyes as meshes: shape.ts gives the points, colour.ts the skin.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import {
  add,
  clamp,
  cross,
  even,
  eyeball,
  loft,
  norm,
  scale,
  stations,
  sub,
} from '../_lib/body-plan-kit.ts';
import { COLOUR, corseletAt, scaleLossAt, trunkColour } from './colour.ts';
import { SKIN, toBand } from './material.ts';
import {
  EYE_ANGLE,
  eyeCentre,
  FL,
  type Lod,
  plainPoint,
  share,
  T_EYE,
  trunkPoint,
} from './shape.ts';

export function eye(side: 1 | -1, lod: Lod): Mesh {
  const c = eyeCentre(side);
  // Square to the skin, which slopes in to the snout.
  const along = sub(plainPoint(T_EYE - 0.004, EYE_ANGLE), plainPoint(T_EYE + 0.004, EYE_ANGLE));
  const round = sub(plainPoint(T_EYE, EYE_ANGLE + 0.02), plainPoint(T_EYE, EYE_ANGLE - 0.02));
  const n = norm(cross(along, round));
  const outward = n[1] * plainPoint(T_EYE, EYE_ANGLE)[1] < 0 ? -1 : 1;
  const out: Vec3 = [n[0] * outward, Math.abs(n[1]) * side, n[2] * outward];
  const [rings, sides] = lod === 0 ? [18, 20] : lod === 1 ? [6, 10] : [2, 4];
  // A tuna's eye lies flush with its head: sunk in the socket, a shallow dome mostly pupil. The far
  // trunks have no socket, so there it stands out a little.
  const [sunk, pupil, iris] = lod === 0 ? [0.0265, 0.5, 0.66] : [0.0215, 0.72, 0.9];
  return eyeball(add(c, scale(out, -sunk)), 0.026, out, rings, sides, (th) =>
    th < pupil ? COLOUR.pupil : th < iris ? COLOUR.iris : COLOUR.groove,
  );
}

const SIDES: readonly [number, number, number] = [72, 40, 12];

export function trunk(joints: readonly number[], lod: Lod): Mesh {
  const end = 0.985;
  const us =
    lod === 2
      ? stations([0.006, 0.03, 0.07, 0.11, 0.15, ...joints.filter((t) => t > 0.04), 0.9, end])
      : stations(
          [
            ...even(0.004, 0.13, lod === 0 ? 36 : 20),
            ...even(0.13, 0.3, lod === 0 ? 44 : 20),
            ...even(0.3, end, lod === 0 ? 110 : 56),
          ],
          2e-3,
        );
  const sides = SIDES[lod];
  const mesh = loft({
    us,
    sides,
    strip: SKIN,
    metres: [FL, 1.4],
    stripHeight: 1,
    point: (t, a) => trunkPoint(t, a, lod),
    color: (p, _n, t, a) => trunkColour(p, clamp(t), a, lod),
  });
  // The corselet's thicker scales and the rubbed patches are duller than the polished flank.
  const ring = sides + 1;
  return toBand(mesh, (i) => {
    const r = Math.min(us.length - 1, Math.floor(i / ring));
    const t = clamp(us[r] ?? 0);
    const p = plainPoint(t, ((i % ring) / sides) * Math.PI * 2);
    const h = share(p, t);
    const dull = Math.max(corseletAt(t, h), lod < 2 ? scaleLossAt(t, h, Math.sign(p[1]) || 1) : 0);
    return ['flank', 'corselet', i >= us.length * ring ? 0 : dull];
  });
}

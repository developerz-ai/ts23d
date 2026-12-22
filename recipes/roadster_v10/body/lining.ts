// What closes the view into the shell: sheets a hand under the skin or across it, where a coarse
// panel is a single sheet and one would look at its back, which an engine does not draw. They cost
// a few triangles each where giving the whole panel an inside would cost hundreds.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import { merge, planar, weightedNormals } from '@developerz.ai/ts23d';
import { ARCH_F, X_COCKPIT_REAR, X_DOOR_FRONT, X_DOOR_REAR, X_FA, Z_FA } from '../dims.ts';
import { C } from '../lib/colors.ts';
import { backed, bothSides, mul, turned } from '../lib/geo.ts';
import { type ColorFn, normalAt, type Surface, skin } from '../lib/grid.ts';
import { inward } from './openings.ts';
import { X_HOOD_FRONT, X_HOOD_REAR, X_TAIL_SHUT, X_TRUNK_FRONT } from './panels.ts';
import { cockpitU, uAtZ } from './regions.ts';
import { sAtX, U } from './shape.ts';

const ORIGIN: Vec3 = [0, 0, 0];
/** Body station of the shut line between hood and nose. */
const NOSE_SEAM = sAtX(X_HOOD_FRONT, 0);

/** A coarse sheet inside the skin that faces inwards: at each station the surface parameters `us`,
 *  the first of them on the skin's own edge so nobody looks in behind it, the rest `under` deep. */
function sheet(
  S: Surface,
  stations: readonly number[],
  us: (s: number) => readonly number[],
  under: number,
  color: ColorFn,
): Mesh {
  const P = stations.map((s) => us(s).map((u, k) => inward(S, s, u, k === 0 ? 0.003 : under)));
  const N = stations.map((s) => us(s).map((u) => normalAt(S, s, u)));
  // Its first row is a ledge across the skin's normals: it takes its own.
  return turned(weightedNormals(skin(P, N, { color, strip: 'plastic', thickness: 0 })));
}

/** Inner wings: the fenders as one sees them across the open engine bay, down to the wheel drum,
 *  and before and behind it to the floor; deep enough to clear the gills' tubs. */
export function innerWings(S: Surface): Mesh {
  const drum = ARCH_F + 0.03;
  const stations = [
    ...[0.34, 0.66, X_FA - drum, X_FA - drum * 0.98, 0.93, 1.04, X_FA],
    ...[1.47, 1.58, X_FA + drum * 0.98, X_FA + drum, NOSE_SEAM - 0.004],
  ];
  const foot = (s: number): number => {
    const d = Math.abs(s - X_FA) / drum;
    return d >= 1 ? 9.7 : uAtZ(S, s, Z_FA + drum * Math.sqrt(1 - d * d));
  };
  const us = (s: number): number[] =>
    [0, 0.15, 0.6, 1].map((f) => U.shoulder + (foot(s) - U.shoulder) * f);
  // Ahead of the wheel a shelf covers the corner down there, from the drum to the nose.
  const rim = [X_FA + ARCH_F, NOSE_SEAM].map((x) => inward(S, x, uAtZ(S, x, 0.26), 0.003));
  const [a, b] = [rim[0] ?? ORIGIN, rim[1] ?? ORIGIN];
  const shelf = planar({
    points: [a, [a[0], 0.6, a[2]], [b[0], 0.6, b[2]], b],
    color: C.liner,
  });
  const wing = (at: readonly number[]): Mesh => sheet(S, at, us, 0.04, mul(C.paint, 0.5));
  // Ahead of the wheel it is seen from ahead as well, through the seam between fender and nose.
  return bothSides(merge([wing(stations), turned(wing(stations.slice(-4))), shelf]));
}

/** The far closed car's engine bay, for when its hood swings up: a dark pan the hood's outline
 *  round, a hand deep, over everything there that shows its back from above. */
export function bayPan(S: Surface): Mesh {
  const [rear, front] = [X_HOOD_REAR + 0.004, NOSE_SEAM - 0.004];
  const stations = [rear, rear + 0.05, 1.25, front - 0.05, front];
  const us = [0, U.valley, 4.4, U.shoulder];
  const P = stations.map((s, i) =>
    us.map((u, k) => {
      const rim = i === 0 || i === stations.length - 1 || k === us.length - 1;
      return inward(S, s, u, rim ? 0.003 : 0.06);
    }),
  );
  const N = stations.map((s) => us.map((u) => normalAt(S, s, u)));
  const half = skin(P, N, { color: C.liner, strip: 'plastic', thickness: 0 });
  return bothSides(weightedNormals(half));
}

/** Threshold plates from the cockpit's side walls out to the sills, under the open doors. */
export function thresholds(S: Surface): Mesh {
  const xs = [X_DOOR_FRONT, (X_DOOR_FRONT + X_DOOR_REAR) / 2, X_DOOR_REAR];
  return bothSides(
    merge(
      xs.slice(1).map((x1, i) => {
        const x0 = xs[i] ?? x1;
        return planar({
          points: [
            [x0, 0.73, 0.3],
            inward(S, x0, U.lower, 0.002),
            inward(S, x1, U.lower, 0.002),
            [x1, 0.73, 0.3],
          ],
          color: mul(C.paint, 0.8),
        });
      }),
    ),
  );
}

/** The deck's front edge turned down to the rear bulkhead's top: from ahead one looked under the
 *  deck through to the tail. */
export function deckLip(S: Surface): Mesh {
  const back = X_COCKPIT_REAR + 0.0005;
  const corner = cockpitU(S, back, back);
  const edge: Vec3[] = [0, 0.25, 0.5, 0.75, 1].map((f) => S.row(back)(corner * f));
  for (const s of [-0.888, -0.87, -0.84, -0.824, -0.781]) edge.push(S.row(s)(cockpitU(S, s, s)));
  return bothSides(
    merge(
      edge.slice(1).map((b, i) => {
        const a = edge[i] ?? b;
        return planar({ points: [[a[0], a[1], 0.86], [b[0], b[1], 0.86], b, a], color: C.black });
      }),
    ),
  );
}

/** A flange behind the seam from fender to nose. Their coarse edges bend at different heights, so the
 *  fender stands a finger proud of the nose there and from ahead one looked in behind it. */
export function noseFlange(S: Surface): Mesh {
  const us = [U.shoulder, 6.4, 7.4, 9.7];
  const strips = us.slice(1).map((u1, i) => {
    const u0 = us[i] ?? u1;
    const at = (u: number, d: number): Vec3 => inward(S, NOSE_SEAM + 0.004, u, d);
    return planar({
      points: [at(u0, 0.0005), at(u0, 0.06), at(u1, 0.06), at(u1, 0.0005)],
      color: C.black,
    });
  });
  return bothSides(merge(strips));
}

/** Behind the lamps and the mouth, as the open bay shows it from far away: a fan along the hood's
 *  front shut line, down to the floor. */
export function nosePlate(S: Surface): Mesh {
  const edge = [0, 1, 2, 3, 5, 6.5, 8, 9.7].map((u) => inward(S, NOSE_SEAM + 0.004, u, 0.002));
  const foot: Vec3 = [edge[0]?.[0] ?? 0, 0, 0.17];
  const half = edge
    .slice(1)
    .map((b, i) => planar({ points: [foot, edge[i] ?? b, b], color: C.black }));
  return bothSides(backed(merge(half)));
}

/** The far trunk: floor and four walls hung in the lid's shut line, its sides leaning in between
 *  the wheel drums. */
export function trunkWell(S: Surface): Mesh {
  const front = inward(S, X_TRUNK_FRONT, U.valley, 0.003);
  const rear = inward(S, sAtX(X_TAIL_SHUT, 0), U.valley, 0.003);
  const mirror = (p: Vec3): Vec3 => [p[0], -p[1], p[2]];
  const rim = [front, rear, mirror(rear), mirror(front)];
  const foot = (p: Vec3): Vec3 => [p[0], 0.42 * Math.sign(p[1]), 0.48];
  const walls = rim.map((a, i) => {
    const b = rim[(i + 1) % 4] ?? a;
    return planar({ points: [foot(b), foot(a), a, b], color: C.liner });
  });
  return merge([planar({ points: rim.map(foot), color: C.carpet }), ...walls]);
}

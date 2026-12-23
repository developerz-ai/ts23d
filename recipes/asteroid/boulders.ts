// Loose boulders on the asteroid: angular broken rock, settled in the crater floors and on level
// ground, each a slab broken its own way, lying on its foot, sunk a little in the dust. What gives a rubble pile
// its scale up close.

import {
  type BuildContext,
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type Rng,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import type { Body } from './body.ts';
import type { Crossing } from './crossing.ts';
import { REGOLITH } from './regolith.ts';
import { along, cross, dot, len, norm, type V } from './vec.ts';

const TONES = [hex('#7d7468'), hex('#665d54'), hex('#8c806f'), hex('#5c554f')] as const;

/** How deep a block has settled in the dust, m. */
const SETTLED = 0.035;

type Face = readonly V[];

/** What of a convex body lies behind the plane `n` · p = `d`, with the cut itself as a new face. */
function cut(faces: readonly Face[], n: V, d: number): Face[] {
  const rim: V[] = [];
  const kept = faces.flatMap((face) => {
    const poly = face.flatMap((p, i): V[] => {
      const q = face[(i + 1) % face.length] ?? p;
      const [a, b] = [dot(p, n) - d, dot(q, n) - d];
      const here = a <= 1e-9 ? [p] : [];
      if (a * b >= 0 || Math.abs(a) < 1e-9 || Math.abs(b) < 1e-9) return here;
      const at = along(p, along(q, p, -1), a / (a - b));
      rim.push(at);
      return [...here, at];
    });
    return poly.length >= 3 ? [poly] : [];
  });
  if (rim.length < 3) return kept;
  const middle = along(
    [0, 0, 0],
    rim.reduce<V>((s, p) => along(s, p, 1), [0, 0, 0]),
    1 / rim.length,
  );
  const east = norm(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const north = cross(n, east);
  const turn = (p: V): number =>
    dmath.atan2(dot(along(p, middle, -1), north), dot(along(p, middle, -1), east));
  const lid = rim
    .sort((a, b) => turn(a) - turn(b))
    .filter((p, i, all) => len(...along(p, all[(i + 1) % all.length] ?? p, -1)) > 1e-6);
  return lid.length >= 3 ? [...kept, lid] : kept;
}

/** The faces of one block of about radius `r`, m, at rest on z = 0: a slab of three unequal sides with `breaks`
 * pieces knocked off it, each along a plane of its own. All lean in from the foot: with a waist above the
 * ground a block hung out over it and stood on a tip. (Twenty even faces, however bent, were a ball.) */
export function block(draw: Rng, r: number, breaks: number): Face[] {
  const a = r * draw.range(0.85, 1.35);
  const b = a * draw.range(0.45, 0.85);
  const h = r * draw.range(0.55, 1.15);
  const at = (x: number, y: number, z: number): V => [x * a, y * b, z * h];
  const sides = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const;
  const foot = sides.map(([x, y]) => at(x, y, 0));
  // The top is a break too: level, it was masonry.
  const [tx, ty] = [draw.range(-0.45, 0.45), draw.range(-0.4, 0.4)];
  const top = sides.map(([x, y]) => at(x, y, 1));
  let faces: Face[] = [
    [...foot].reverse(),
    top,
    ...sides.map((_, i): Face => {
      const k = (i + 1) % 4;
      return [foot[i], foot[k], top[k], top[i]].map((p) => p ?? [0, 0, 0]);
    }),
  ];
  const lid = norm([tx, ty, 1]);
  faces = cut(faces, lid, dot(lid, at(0, 0, draw.range(0.7, 0.9))));
  const start = draw.range(0, 2 * Math.PI);
  for (let i = 0; i < breaks; i++) {
    const turn = start + ((i + draw.range(-0.3, 0.3)) / breaks) * 2 * Math.PI;
    const n = norm([dmath.cos(turn), dmath.sin(turn), draw.range(0.1, 0.9)]);
    const reach = Math.max(...faces.flat().map((p) => dot(p, n)));
    faces = cut(faces, n, reach * draw.range(0.55, 0.82));
  }
  return faces;
}

export function looseBoulders(ctx: BuildContext, body: Body, rock: Mesh, crossing: Crossing): Mesh {
  const rng = ctx.rng.fork('boulders');
  const strip = stripRect(REGOLITH);
  const b = new MeshBuilder();
  const count = ctx.pick([34, 7, 0]);
  let top = 0;
  for (let v = 2; v < rock.positions.length; v += 3) top = Math.max(top, rock.positions[v] ?? 0);
  const crown = 0.8 * top;
  for (let i = 0; i < count; i++) {
    const draw = rng.fork(`boulder-${i}`);
    // Two in three lie in or just outside a crater, where what it threw up fell back.
    const cr = body.craters[draw.int(0, 5)];
    const aim: V = [draw.range(-1, 1), draw.range(-1, 1), draw.range(-0.1, 1)];
    const near = cr && draw.next() < 0.66 ? along(cr.at, aim, cr.r * 0.8) : aim;
    const n0 = norm(near);
    const at = body.surface(n0);
    const n = body.gradient(at);
    // None on the crown, where it would stand on the skyline like a hat.
    if (n[2] > 0.8 || at[2] > crown) continue;
    const hit = crossing(at, n, 1.5);
    if (!hit) continue;
    const r = i < 5 ? draw.range(0.3, 0.46) : draw.range(0.1, 0.26);
    // None in a bunch of crystals, by its own size: one lay over the root of a crystal.
    const apart = 1.3 + 1.5 * r;
    if (body.pockets.some((p) => len(p.at[0] - at[0], p.at[1] - at[1], p.at[2] - at[2]) < apart))
      continue;
    // On the face it lies on, as that is drawn, not on the smooth ground it was cut from.
    const up = hit.n;
    const t = norm(cross(up, Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const s = cross(up, t);
    const foot = along(along(at, n, hit.d), up, -SETTLED);
    const faces = block(draw, r, ctx.lod === 0 ? 5 : 2).map((face) =>
      face.map((q): V => along(along(along(foot, t, q[0]), s, q[1]), up, q[2])),
    );
    const tone: Vec3 = TONES[i % TONES.length] ?? TONES[0];
    for (const face of faces) {
      const [p0, p1, p2] = face;
      if (!p0 || !p1 || !p2) continue;
      const nf = norm(cross(along(p1, p0, -1), along(p2, p0, -1)));
      // A fresh break is paler than a face the dust has lain on.
      const k = 0.8 + 0.45 * draw.next();
      const ids = face.map((p) =>
        b.vertex({
          p,
          n: nf,
          // Mapped with the rock it lies on (asteroid.ts).
          uv: [strip.u0, strip.v0],
          color: [tone[0] * k, tone[1] * k, tone[2] * k],
        }),
      );
      for (let v = 1; v + 1 < ids.length; v++) b.tri(ids[0] ?? 0, ids[v] ?? 0, ids[v + 1] ?? 0);
    }
  }
  return mappedOnto(b.build(), REGOLITH);
}

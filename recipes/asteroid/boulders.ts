// Loose boulders on the asteroid: angular broken rock, settled in the crater floors and on level
// ground, a third of each sunk in the dust. What gives a rubble pile its scale up close.

import {
  type BuildContext,
  hex,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { along, type Body, cross, dot, len, norm, type V } from './body.ts';
import { meshCrossing } from './crystals.ts';
import { REGOLITH } from './regolith.ts';

const TONES = [hex('#7d7468'), hex('#665d54'), hex('#8c806f'), hex('#5c554f')] as const;

/** The twelve corners and twenty faces of an icosahedron. */
const G = (1 + Math.sqrt(5)) / 2;
const CORNERS: readonly V[] = [
  [-1, G, 0],
  [1, G, 0],
  [-1, -G, 0],
  [1, -G, 0],
  [0, -1, G],
  [0, 1, G],
  [0, -1, -G],
  [0, 1, -G],
  [G, 0, -1],
  [G, 0, 1],
  [-G, 0, -1],
  [-G, 0, 1],
];
const FACES = [
  [0, 11, 5],
  [0, 5, 1],
  [0, 1, 7],
  [0, 7, 10],
  [0, 10, 11],
  [1, 5, 9],
  [5, 11, 4],
  [11, 10, 2],
  [10, 7, 6],
  [7, 1, 8],
  [3, 9, 4],
  [3, 4, 2],
  [3, 2, 6],
  [3, 6, 8],
  [3, 8, 9],
  [4, 9, 5],
  [2, 4, 11],
  [6, 2, 10],
  [8, 6, 7],
  [9, 8, 1],
] as const;

export function looseBoulders(ctx: BuildContext, body: Body, rock: Mesh): Mesh {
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
    if (body.pockets.some((p) => len(p.at[0] - at[0], p.at[1] - at[1], p.at[2] - at[2]) < 1.3))
      continue;
    const hit = meshCrossing(rock, at, n, 1.5);
    if (hit === undefined) continue;
    const r = i < 5 ? draw.range(0.3, 0.46) : draw.range(0.1, 0.26);
    const t = norm(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const s = cross(n, t);
    const [a, c, h] = [draw.range(0.95, 1.5), draw.range(0.7, 1.1), draw.range(0.55, 0.85)];
    const foot = along(along(at, n, hit), n, r * h * 0.35);
    const pts = CORNERS.map((q): V => {
      const k = (r / G) * draw.range(0.5, 1.12);
      return along(along(along(foot, t, q[0] * k * a), s, q[1] * k * c), n, q[2] * k * h);
    });
    const tone: Vec3 = TONES[i % TONES.length] ?? TONES[0];
    for (const f of FACES) {
      const [p0, p1, p2] = f.map((k) => pts[k] ?? foot);
      if (!p0 || !p1 || !p2) continue;
      // Faces wholly under the rock's skin are never seen.
      if ([p0, p1, p2].every((p) => dot(along(p, at, -1), n) < hit - 0.03)) continue;
      const nf = norm(cross(along(p1, p0, -1), along(p2, p0, -1)));
      const k = 0.85 + 0.3 * draw.next();
      const ids = [p0, p1, p2].map((p) =>
        b.vertex({
          p,
          n: nf,
          uv: [
            strip.u0 + ((dot(p, t) + i) / strip.metres) * (strip.u1 - strip.u0),
            strip.v0 +
              (strip.v1 - strip.v0) *
                (0.5 + 0.3 * Math.max(-1, Math.min(1, dot(along(p, foot, -1), s) / r))),
          ],
          color: [tone[0] * k, tone[1] * k, tone[2] * k],
        }),
      );
      b.tri(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0);
    }
  }
  return mappedOnto(b.build(), REGOLITH);
}

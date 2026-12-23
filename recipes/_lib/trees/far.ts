// The far crown: every leaf mass as a handful of big sprays, upright round its sides and one on top.
// It is drawn from the same masses as LOD0's leaves and with the same painted spray, so the outline,
// the gaps of sky and the light and dark sides stay put when the LOD switches.

import {
  add,
  dmath,
  type Mesh,
  MeshBuilder,
  type Rng,
  scale,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { leafCard, type SprayUv } from './cards.ts';
import { type CrownLight, lightAt, type Mass, outward } from './crown.ts';

export interface FarCrown {
  readonly uv: SprayUv;
  /** Sprays standing upright round each mass, two triangles each; one more closes its top. */
  readonly round: number;
  /** Spray size over the mass. */
  readonly grow: number;
  /** Sprays folded along their diagonal, share of their width, and rolled up to this many radians out of the
   * upright: a flat, upright one seen edge-on ruled a straight dark line through the crown. */
  readonly fold?: number;
  readonly roll?: number;
  /** Tint over the crown's own light, where LOD0 uses another cell. */
  readonly tint?: Vec3;
}

export function farCrown(
  masses: readonly Mass[],
  light: CrownLight,
  o: FarCrown,
  rng: Rng,
  origin: Vec3,
): Mesh {
  const mb = new MeshBuilder();
  masses.forEach((m, k) => {
    const r = rng.fork(`far_${k}`);
    const turn = r.next() * 2 * Math.PI;
    const lay = (centre: Vec3, dir: Vec3, side: Vec3, width: number): void => {
      const lit = lightAt(masses, light, centre);
      const [r0, g0, b0] = o.tint ?? [1, 1, 1];
      const high: Vec3 = [lit[0] * r0, lit[1] * g0, lit[2] * b0];
      leafCard(mb, {
        uv: o.uv,
        root: sub(sub(centre, scale(dir, 0.5 * o.grow)), origin),
        dir: scale(dir, o.grow),
        side,
        width: width * o.grow,
        facing: outward(masses, light, centre),
        low: scale(high, 0.75),
        high,
        flip: r.next() < 0.5,
        ...(o.fold ? { fold: o.fold } : {}),
      });
    };
    for (let j = 0; j < o.round; j++) {
      const a = turn + (j / o.round) * 2 * Math.PI;
      const out: Vec3 = [dmath.cos(a), dmath.sin(a), 0];
      const off: Vec3 = [out[0] * m.r[0] * 0.35, out[1] * m.r[1] * 0.35, 0];
      // Leaning in at the top, so the mass closes like a dome.
      const dir: Vec3 = [-0.35 * off[0], -0.35 * off[1], 1.95 * m.r[2]];
      const side: Vec3 = [-out[1], out[0], 0];
      const width = m.r[0] + m.r[1];
      if (!o.roll) {
        lay(add(m.c, off), dir, side, width);
        continue;
      }
      // Turned in its own plane: up and across change places by the roll.
      const a1 = r.range(-o.roll, o.roll);
      const [c, s, tall] = [dmath.cos(a1), dmath.sin(a1), dmath.norm(dir)];
      const up = scale(dir, 1 / tall);
      lay(
        add(m.c, off),
        scale(add(scale(up, c), scale(side, s)), tall),
        add(scale(side, c), scale(up, -s)),
        width,
      );
    }
    // The top one is tilted, or it would show as a level line from the side.
    const over: Vec3 = [2 * m.r[0] * dmath.cos(turn), 2 * m.r[0] * dmath.sin(turn), 0.9 * m.r[2]];
    const across: Vec3 = [-dmath.sin(turn), dmath.cos(turn), 0];
    lay(add(m.c, [0, 0, 0.3 * m.r[2]]), over, across, 2 * m.r[1]);
  });
  return mb.build();
}

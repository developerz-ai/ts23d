// Hangs leaf cards on the ends of a grown skeleton. Every twig tip carries a few sprays fanning out of
// the crown; its draws come from the tip's own random stream, so a lower LOD that keeps fewer, larger
// sprays keeps the very ones LOD0 had, in the same places and colours.

import {
  add,
  dot,
  type Mesh,
  MeshBuilder,
  normalize,
  type Rng,
  scale,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { facingSide, leafCard, type SprayUv } from './cards.ts';
import { type CrownLight, lightAt, type Mass, massOf, outward, squareTo } from './crown.ts';
import type { Skeleton } from './skeleton.ts';

export interface Leafage {
  readonly uv: SprayUv;
  /** Spray length and width, metres. */
  readonly size: readonly [number, number];
  /** Sprays per twig tip at LOD0. */
  readonly sprays: number;
  /** How far sprays fan off the twig's own line, 0 (along it) … 1 (any way). */
  readonly fan: number;
  /** Pull of the sprays towards the sky, −1..1 (pine shoots stand up, willow hangs). */
  readonly rise: number;
  /** Arch over the length. */
  readonly bend: number;
  /** ± relative brightness and hue per spray and per mass. */
  readonly vary: number;
  /** Limbs thinner than this carry sprays along them too, metres. */
  readonly along: number;
}

export interface LeafDetail {
  /** Sprays kept per twig tip. */
  readonly sprays: number;
  /** Size of those sprays over LOD0's. */
  readonly grow: number;
  readonly flat: boolean;
}

/** Lowest point any part of a spray may reach, metres above the ground (the crown sways). */
export const CLEAR = 0.6;

export function foliage(
  tree: Skeleton,
  masses: readonly Mass[],
  light: CrownLight,
  leaf: Leafage,
  detail: LeafDetail,
  rng: Rng,
  origin: Vec3,
): Mesh {
  const mb = new MeshBuilder();
  const hue = masses.map((_, k) => {
    const r = rng.fork(`mass_${k}`);
    const v = 1 + leaf.vary * r.range(-1, 1);
    const warm = leaf.vary * r.range(-0.5, 0.5);
    return [v * (1 + warm), v, v * (1 - warm)] as const;
  });
  tree.nodes.forEach((node, id) => {
    const tip = node.children.length === 0;
    if (!tip && !(node.r < leaf.along && node.parent > 0)) return;
    const r = rng.fork(`twig_${id}`);
    const way = tree.heading(id);
    const count = tip ? detail.sprays : Math.floor(detail.sprays / 2);
    for (let k = 0; k < count; k++) {
      const out = outward(masses, light, node.p);
      const side = squareTo(way, 2 * Math.PI * ((k + r.next()) / Math.max(1, leaf.sprays)));
      const dir = normalize(
        add(
          add(scale(way, 1 - 0.6 * leaf.fan), scale(side, leaf.fan * r.range(0.5, 1.1))),
          add(scale(out, 0.4), [0, 0, leaf.rise * r.range(0.6, 1.4)]),
        ),
      );
      const size = detail.grow * r.range(0.8, 1.2);
      const spare = squareTo(dir, 2 * Math.PI * r.next());
      const shade = r.range(1 - leaf.vary, 1);
      const flip = r.next() < 0.5;
      const long = leaf.size[0] * size;
      // Sprays near the ground are shortened, and left out where not even a third would fit: how far one
      // hangs below its own middle line is at most its half width and its arch.
      const arch = detail.flat ? 0 : leaf.bend * long;
      const level = Math.sqrt(Math.max(0, 1 - dir[2] * dir[2]));
      const room = node.p[2] - CLEAR - level * (0.5 * leaf.size[1] * size + arch);
      const fits = dir[2] < 0 ? Math.min(1, room / Math.max(1e-6, -dir[2] * long)) : 1;
      if (room < 0 || fits < 0.3) continue;
      const len = long * fits;
      const centre = add(node.p, scale(dir, len * 0.6));
      const facing = outward(masses, light, centre);
      const tint = hue[massOf(masses, centre).mass] ?? [1, 1, 1];
      const lit = lightAt(masses, light, centre);
      const high: Vec3 = [
        Math.min(1, lit[0] * tint[0] * shade),
        Math.min(1, lit[1] * tint[1] * shade),
        Math.min(1, lit[2] * tint[2] * shade),
      ];
      const across = facingSide(dir, facing, spare);
      leafCard(mb, {
        uv: leaf.uv,
        root: sub(node.p, origin),
        dir: scale(dir, len),
        side: dot(across, across) > 0 ? across : spare,
        width: leaf.size[1] * size,
        facing,
        low: scale(high, 0.72),
        high,
        flip,
        ...(detail.flat ? {} : { bend: leaf.bend }),
      });
    }
  });
  return mb.build();
}

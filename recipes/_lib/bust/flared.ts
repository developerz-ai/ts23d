// The foot of a far neck, brought into the clothes it stands in. Neck and shirt run down side by
// side: at a far cell the skin's cut end is rounded off and the cloth is a few flat panels, 5 to
// 17 mm apart, and however long the neck, they never met. Each vertex goes straight out to the cloth
// over it, so none comes out through the other side.

import type { Mesh } from '@developerz.ai/ts23d';
import { hit } from '../face/skin-ray.ts';
import type { V } from './kit.ts';

/** The widest gap closed, metres, and how short of the cloth's face the skin stops: they touch, to
 *  the eye and to the gate, and it never comes through a sheet that has no inside. */
const REACH = 0.02;
const SHORT = 0.0003;

/** `m` with every vertex `under` the clothes' edge (> 0) moved `out` of the body up to `clothes`, where
 *  they lie within reach. (Not along its own normal: the rounded end's look down, past them.) */
export function flared(m: Mesh, under: (p: V) => number, out: (p: V) => V, clothes: Mesh): Mesh {
  const cloth = Float64Array.from(clothes.positions);
  const T = clothes.indices;
  const positions = m.positions.slice();
  for (let i = 0; i < positions.length; i += 3) {
    const p: V = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
    if (under(p) <= 0) continue;
    const n = out(p);
    let near = Number.POSITIVE_INFINITY;
    for (let t = 0; t < T.length; t += 3) {
      const d = hit(p, n, cloth, T[t] ?? 0, T[t + 1] ?? 0, T[t + 2] ?? 0);
      if (d > 0 && d < near) near = d;
    }
    if (near > REACH || near <= SHORT) continue;
    p.forEach((x, k) => {
      positions[i + k] = x + (n[k] ?? 0) * (near - SHORT);
    });
  }
  return { ...m, positions };
}

// The turret as the foundry left it: sand-cast steel, painted. Its skin is coarse where the rolled hull
// is smooth, and a ridge of flash runs round it where the two halves of the mould met. Both turrets of
// the family are castings (README, Identity); the hull plates are rolled.

import {
  beam,
  defineMaterial,
  dmath,
  type Mesh,
  merge,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { rayHit } from '../_lib/finish/field.ts';

/** The hull's matte film over a sand casting: finger-wide lumps and a grain a brush cannot fill. */
export const CAST_PAINT = defineMaterial({
  id: 'armour_paint_cast',
  kind: 'noise',
  scaleMetres: 0.5,
  roughness: 0.72,
  albedo: '#e6e6e6',
  params: {
    tone: 0.94,
    mottle: 0.025,
    relief: 0.0012,
    size: 0.045,
    grain: 0.0007,
    grainSize: 0.014,
    cavity: 0.5,
    cavityRough: 0.2,
    cavityRadius: 0.006,
  },
  description: 'Matte armour paint on sand-cast steel (vertex colour = paint): lumps and grain.',
  sources: ['https://physicallybased.info (paint film roughness)'],
});

/** Metres between the points at which the flash is laid onto the wall. */
const STEP = 0.12;

/** The flash round a casting at height `z`: a low ridge on the wall itself, wherever a ray from outside
 *  toward the middle meets it. */
export function flash(armour: Mesh, plan: readonly Vec3[], z: number, color: Vec3): Mesh {
  const round: Vec2[] = [];
  for (let i = 0; i < plan.length; i++) {
    const [a = [0, 0, 0], b = [0, 0, 0]] = [plan[i], plan[(i + 1) % plan.length]];
    const n = Math.max(1, Math.round(dmath.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
    for (let k = 0; k < n; k++)
      round.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  const on = round.map(([x, y]): Vec3 | null => {
    const l = dmath.hypot(x, y) || 1;
    const back: Vec3 = [-x / l, -y / l, 0];
    return rayHit(armour, [x * 1.3, y * 1.3, z], back);
  });
  const parts: Mesh[] = [];
  on.forEach((from, i) => {
    const to = on[(i + 1) % on.length];
    if (!from || !to) return;
    parts.push(beam({ from, to, width: 0.014, segments: 4, color, caps: false }));
  });
  return merge(parts);
}

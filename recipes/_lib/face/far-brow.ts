// Brows from afar. The far skin has a vertex every 15 mm, so a brow painted on it is a smudge as tall as the
// eye. Here each is a band lying on the skin along the brow's own line (./brow-line.ts): full at its
// head, highest over the pupil, drawn out to a thin tail, sixteen triangles for the two.

import { type Mesh, MeshBuilder, type Vec3 } from '@developerz.ai/ts23d';
import { add, cross, mul, norm, type Surface, sub } from '../bust/kit.ts';

const STEPS = 4;
/** Half the band's height at each step, × the brow's own. */
const TALL = [0.62, 1, 0.92, 0.6, 0.12] as const;
/** How far it lies off the skin, × its half height: the far skin's facets stand that far off the curve. */
const OFF = 0.45;

export function farBrows(
  lines: readonly (readonly Vec3[])[],
  skin: Pick<Surface, 'on' | 'normal'>,
  half: number,
  color: Vec3,
): Mesh {
  const mb = new MeshBuilder();
  for (const line of lines) {
    const left = (line[0]?.[1] ?? 0) > 0;
    const at = (i: number): Vec3 => {
      const x = (Math.min(STEPS, Math.max(0, i)) / STEPS) * (line.length - 1);
      const k = Math.min(line.length - 2, Math.floor(x));
      const a: Vec3 = line[k] ?? [0, 0, 0];
      const b: Vec3 = line[k + 1] ?? a;
      return add(a, mul(sub(b, a), x - k));
    };
    const rows = TALL.map((tall, i) => {
      const p = skin.on(at(i));
      const n = norm(skin.normal(p));
      const way = norm(sub(at(i + 1), at(i - 1)));
      const across = norm(cross(way, n));
      // (Up, on either side of the face.)
      const up = across[2] < 0 ? mul(across, -1) : across;
      const lift = add(p, mul(n, OFF * half));
      return [-1, 1].map((k) =>
        mb.vertex({ p: add(lift, mul(up, k * tall * half)), n, uv: [0, 0], color }),
      );
    });
    for (let i = 0; i < STEPS; i++) {
      const [a = 0, b = 0] = rows[i] ?? [];
      const [d = 0, c = 0] = rows[i + 1] ?? [];
      if (left) mb.quad(a, d, c, b);
      else mb.quad(b, c, d, a);
    }
  }
  return mb.build();
}

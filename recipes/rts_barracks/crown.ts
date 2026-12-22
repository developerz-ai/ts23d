// The top of a capless drum tower: a course of stones being laid, or the stepped, knocked-about rim a
// collapse leaves. Every stone is a voussoir (its joints on the drum's radii), so a course closes
// into a ring instead of standing round it as loose cubes; broken ones have lost corners.

import { box, dmath, type Lod, type Mesh, place, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import { cut, facets, plane } from '../_lib/rts/facets.ts';
import { BONE, SEG } from '../_lib/rts/style.ts';
import { projectStripUV } from '../_lib/terrain/strip-inset.ts';
import { COURSE } from './plan.ts';

export type Crown = 'none' | 'laying' | 'broken';

/**
 * One voussoir of a drum's wall about its own centre: its joints lie on the drum's radii, so a course
 * closes into a ring. `broken`: fracture planes take its top corners.
 */
function crownStone(lod: Lod, mid: number, half: number, broken: Rng | null, k: number): Mesh {
  const axis: Vec3 = [-mid, 0, 0];
  const [c, s] = [dmath.cos(half), dmath.sin(half)];
  const planes = [plane([-s, c, 0], axis), plane([-s, -c, 0], axis)];
  if (broken)
    for (const side of [1, -1])
      planes.push(
        plane(
          [broken.range(-0.5, 0.5), side * broken.range(0.3, 0.9), broken.range(1, 1.7)],
          [0, side * mid * s * broken.range(0.1, 0.5), COURSE * broken.range(0.05, 0.4)],
        ),
      );
  const stone: Vec3 = [BONE[0] * k, BONE[1] * k, BONE[2] * k];
  return projectStripUV(
    facets(cut([0.22, mid * half * 1.4, COURSE / 2], planes), {
      // A fresh course is laid tight: only knocked stones show their arrises.
      rim: lod === 0 && broken ? 0.022 : 0,
      round: 0.6,
      strip: 'concrete',
      // Fresh stone inside, a knocked pale arris round every face.
      color: (_, n, onRim) => {
        const fresh = broken !== null && Math.abs(n[2]) > 0.3 && Math.abs(n[2]) < 0.98;
        const g = (fresh ? 1.12 : 1) * (onRim ? 1.12 : 1);
        return [stone[0] * g, stone[1] * g, stone[2] * g];
      },
    }),
    'concrete',
    1,
  );
}

/** A ring of blocks on a capless drum's wall top: a course being laid, or a broken stepped top. */
export function crown(
  lod: Lod,
  at: Vec3,
  r: number,
  height: number,
  kind: Crown,
  rng: Rng,
): Mesh[] {
  // A low footing breaks to one course at most; a standing stub keeps up to three.
  const maxRows = height < 1.5 ? 1 : 3;
  if (kind === 'none') return [];
  // LOD2: a ruin's standing stub (under 3 m) keeps a stepped crown of five plain blocks on its
  // high side (the far ruin's broken top); a low footing, a course being laid, none.
  if (lod === 2)
    return kind === 'broken' && height >= 1.5 && height < 3 ? farCrown(at, r, height, rng) : [];
  // Course-sized blocks on a standing stub (22 round, ~0.42 m); a low footing keeps 16.
  const n = SEG(lod, maxRows > 1 ? 22 : 16, 12, 0);
  const mid = r - 0.22;
  const phase = rng.range(0, Math.PI * 2);
  const out: Mesh[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    // Broken: sheared on a slant, tallest on one side and stepping down to nothing on the other,
    // a block or two missing from each step; laying: one course part-way round.
    const slant = 0.5 + 0.5 * dmath.cos(a - phase);
    const rows =
      kind === 'laying'
        ? i < n * 0.6
          ? 1
          : 0
        : Math.min(
            maxRows,
            Math.max(0, Math.floor(slant * (maxRows + 0.9) + rng.range(-0.6, 0.5))),
          );
    for (let k = 0; k < rows; k++) {
      const top = k === rows - 1;
      if (kind === 'broken' && top && k > 0 && rng.next() < 0.3) continue;
      const loose = kind === 'broken' && top;
      const k2 = rng.range(0.82, 1.02);
      // Running bond round the drum: odd courses offset half a block; a loose top block sits
      // square on the block of its own column below it, not across a joint.
      const bond = (row: number): number => (row % 2 === 1 ? Math.PI / n : 0);
      const ak = a + (loose && k > 0 ? bond(k - 1) : bond(k));
      out.push(
        place(
          // Side by side with no daylight between them: their own tones tell them apart.
          crownStone(lod, mid, (Math.PI / n) * 0.999, loose ? rng.fork(`s${i}_${k}`) : null, k2),
          {
            at: [
              at[0] + dmath.cos(ak) * mid,
              at[1] + dmath.sin(ak) * mid,
              height + (k + 0.5) * COURSE - 0.01,
            ],
            // A knocked block has shifted on its bed; it still lies on the one below.
            yaw: ak + (loose ? rng.range(-0.07, 0.07) : 0),
          },
        ),
      );
    }
  }
  return out;
}

/** The far crown: five blocks round the high side, stepping 3-2-2-1-1 courses down. */
function farCrown(at: Vec3, r: number, height: number, rng: Rng): Mesh[] {
  const mid = r - 0.22;
  const phase = rng.range(0, Math.PI * 2);
  return [3, 2, 2, 1, 1].map((rows, i) => {
    const a = phase + (i - 2) * 0.55;
    return place(
      box({
        size: [0.44, 0.8, COURSE * rows],
        at: [0, 0, 0],
        color: BONE,
        strip: 'concrete',
        omit: ['bottom'],
      }),
      { at: [at[0] + dmath.cos(a) * mid, at[1] + dmath.sin(a) * mid, height - 0.01], yaw: a },
    );
  });
}

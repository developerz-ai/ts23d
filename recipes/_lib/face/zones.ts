// Stage 5 of a skull-stage head, the skin: tone zones as paint edits on the warped base, placed
// from its landmarks — the lips' vermilion; blood-warm redness on the nose, the cheeks and the
// ears; a blue-grey beard shadow over the jaw, chin and upper lip (shaven adult male skin); the
// eyebrows as a darker streak along the ridge; cool, darker eye sockets. The bust's skin painter
// (../bust/skin.ts) adds cavity darkening, warm tops and the mottle on top of these colours.

import type { SculptEdit, Vec3 } from '@developerz.ai/ts23d';
import { dmath } from '@developerz.ai/ts23d';
import { skullBrow } from './brow-line.ts';
import type { SkullLandmarks } from './skull.ts';

export interface Zones {
  readonly lips: Vec3;
  /** Blood-warm redness (nose tip, cheeks, ears). */
  readonly flush: Vec3;
  /** Eye socket shade. */
  readonly socket: Vec3;
  /** Beard shadow colour, or omit for none (women, elves, beardless races). */
  readonly shadow?: Vec3;
  /** Eyebrow colour, or omit for none. */
  readonly brows?: Vec3;
  /** The bust grows brow hairs on the ridge's edge (brow-line.ts): a breath of the brow's colour
   *  there, in place of a band on the ridge. */
  readonly ridge?: boolean;
  /** The forehead's yellower, paler zone (thin skin over bone), or omit. */
  readonly forehead?: Vec3;
  /** Lash line: a dark margin along the upper lid where the lashes root, or omit. */
  readonly lashes?: Vec3;
}

const paint = (at: Vec3, size: Vec3, color: Vec3, blend: number): SculptEdit => ({
  shape: 'ellipsoid',
  at,
  size,
  op: 'paint',
  color,
  blend,
});

/** A broad tone zone: a gradient, not a disc. Its fade (2.5 × its smallest semi-axis) puts 90 %
 *  of the colour at the centre and runs out past its edge (D512: blends of a quarter of the
 *  radius painted the sockets as mauve goggles and the cheeks as rouge circles). */
const zone = (at: Vec3, size: Vec3, color: Vec3): SculptEdit =>
  paint(at, size, color, 2.5 * Math.min(...size));

/** One lip's vermilion, from the line between the lips to its border (`k.labraleSup` or
 *  `labraleInf`), thin at the corners. It follows the line back to them: an ellipsoid at the stomion
 *  ended a centimetre in front of the corners, and the lips faded into the skin on both sides. */
function lip(k: SkullLandmarks, H: number, color: Vec3, border: Vec3): SculptEdit {
  const [s, c] = [k.stomion, k.cheilion];
  const cy = Math.abs(c[1]) * 0.96;
  const way = Math.sign(border[2] - s[2]);
  const full = Math.abs(border[2] - s[2]);
  return {
    field: (p) => {
      const t = Math.min(1, Math.abs(p[1]) / cy);
      const x = s[0] + (c[0] - s[0]) * t * t;
      const up = (p[2] - s[2]) * way;
      const high = 0.004 * H + full * dmath.pow(1 - t * t, 0.7);
      return Math.max(
        up - high,
        -up - 0.004 * H,
        Math.abs(p[1]) - cy,
        Math.abs(p[0] - x) - 0.035 * H,
      );
    },
    bounds: [
      [Math.min(s[0], c[0]) - 0.05 * H, -cy - 0.02 * H, s[2] - 0.08 * H],
      [Math.max(s[0], c[0]) + 0.05 * H, cy + 0.02 * H, s[2] + 0.08 * H],
    ],
    op: 'paint',
    color,
    blend: 0.007 * H,
  };
}

/** Paint edits for the tone zones (left side; the sculpt mirrors). `H` = head height, metres. */
export function zoneEdits(k: SkullLandmarks, H: number, z: Zones): SculptEdit[] {
  const out: SculptEdit[] = [];
  const s = k.stomion;
  const cy = Math.abs(k.cheilion[1]);
  // Shaven beard shadow first: the redness and the lips paint over its edges.
  if (z.shadow) {
    out.push(
      zone([s[0] - 0.03 * H, cy * 0.9, s[2] - 0.05 * H], [0.06 * H, cy * 1.5, 0.07 * H], z.shadow),
      zone(
        [k.gonion[0] + 0.06 * H, k.gonion[1] * 0.85, k.gonion[2] - 0.005 * H],
        [0.09 * H, 0.04 * H, 0.05 * H],
        z.shadow,
      ),
      zone([s[0] - 0.004 * H, 0, s[2] + 0.03 * H], [0.02 * H, cy * 1.05, 0.016 * H], z.shadow),
    );
  }
  if (z.forehead)
    out.push(
      zone(add(k.glabella, -0.012 * H, 0, 0.11 * H), [0.05 * H, 0.22 * H, 0.08 * H], z.forehead),
    );
  out.push(
    // Eye socket: a shade cooler and darker round the lids, fading out over the cheek's top.
    zone(
      add(k.eye, k.eyeR * 0.8, 0, -k.eyeR * 0.2),
      [k.eyeR, k.eyeR * 1.5, k.eyeR * 1.2],
      z.socket,
    ),
    // Redness: nose tip and wings, the cheek apples, the ears (centred behind the tragus, so
    // the ear's red does not spill onto the cheek in front of it).
    zone(add(k.pronasale, -0.012 * H, 0, -0.004 * H), [0.03 * H, 0.032 * H, 0.03 * H], z.flush),
    zone(add(k.cheek, 0.004 * H, 0.004 * H, 0), [0.05 * H, 0.045 * H, 0.04 * H], z.flush),
    zone(add(k.tragion, -0.045 * H, 0.035 * H, 0.02 * H), [0.03 * H, 0.035 * H, 0.07 * H], z.flush),
    // Lips: the upper vermilion between the white roll and the stomion, the fuller lower lip.
    lip(k, H, z.lips, k.labraleSup),
    lip(k, H, z.lips, k.labraleInf),
  );
  if (z.lashes) {
    // Lash line: overlapping dabs on an arc over the front of the ball, inner → outer corner,
    // thick enough to read as a dark margin at portrait distance.
    const R = k.eyeR * 1.1;
    for (let i = 0; i <= 8; i++) {
      const a = (-0.55 + (1.1 * i) / 8) * 1.2;
      const at: Vec3 = add(
        k.eye,
        R * dmath.cos(a) * 0.86,
        R * dmath.sin(a),
        R * 0.48 * dmath.cos(a),
      );
      out.push(paint(at, [k.eyeR * 0.14, k.eyeR * 0.24, k.eyeR * 0.12], z.lashes, k.eyeR * 0.06));
    }
  }
  if (z.brows && z.ridge) {
    // (No band under the hairs: filled in from below they were one dark patch with an edge.)
    const line = skullBrow(k, H).slice(1, -2);
    for (const at of line) out.push(paint(at, [0.05 * H, 0.012 * H, 0.008 * H], z.brows, 0.05 * H));
  } else if (z.brows) {
    // Eyebrow: a band along the ridge, thick at the head, tapering to the tail.
    const head = add(k.brow, 0.006 * H, -0.05 * H, -0.004 * H);
    const tail = add(k.browOuter, -0.006 * H, 0.008 * H, -0.004 * H);
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const at: Vec3 = [
        head[0] + (tail[0] - head[0]) * t,
        head[1] + (tail[1] - head[1]) * t,
        head[2] + (tail[2] - head[2]) * t + dmath.sin(t * Math.PI * 0.8) * 0.012 * H,
      ];
      out.push(paint(at, [0.05 * H, 0.016 * H, (0.014 - 0.007 * t) * H], z.brows, 0.01 * H));
    }
  }
  return out;
}

const add = (a: Vec3, x: number, y: number, z: number): Vec3 => [a[0] + x, a[1] + y, a[2] + z];

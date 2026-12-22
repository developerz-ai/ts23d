// The far head (LOD2) of a measured head, straight off its sections: rings from the nose back over the
// muzzle, the skull and the nape into the neck. A sculpt at the far cell (a ninth of the head) has two
// cells across a muzzle: it wore the end of it down to a point, and closed the skull off behind as a
// ball standing on the neck. The rings hold the near head's sections. Head-local: +X to the
// nose, origin at the atlas, left = +Y.

import { dmath, type Mesh, merge, place, type Vec3 } from '../core/index.ts';
import type { StripId } from '../material/index.ts';
import { type Field, loft } from '../primitives/index.ts';
import type { Bones } from './creature-bones.ts';
import { smoothstep, v3 } from './creature-curve.ts';
import { apertureNormal, type HeadLayout } from './creature-head.ts';
import { headStations, jawStations } from './creature-head-block.ts';
import { sectionAt } from './creature-head-loft.ts';
import type { HeadProfile } from './creature-head-profiles.ts';
import { nosePad } from './creature-nose.ts';
import type { CreatureSpec } from './creature-spec.ts';

/** Corners of a ring. */
const SIDES = 16;
/** Rings: along the skull ÷ its length (behind these comes the nape), then along the muzzle ÷ its
 *  length to the rounded end. */
const SKULL = [0.05, 0.25, 0.42, 0.57, 0.7, 0.8, 0.88, 0.95, 1] as const;
const MUZZLE = [0.25, 0.5, 0.75] as const;
/** The rounded end: how far behind the nose ÷ the tip radius, and the section's size there. */
const END = [
  [0.85, 1],
  [0.5, 0.9],
  [0.28, 0.62],
] as const;
/** The far eye, a dark knob in the orbit where the near head seats a ball. */
const EYE: Vec3 = [0.03, 0.025, 0.02];

const TURN = Array.from({ length: SIDES }, (_, k) => {
  const a = (k / SIDES) * Math.PI * 2;
  return [dmath.cos(a), dmath.sin(a)] as const;
});

/** The head's section at x, the lower jaw in it: its corners, `size` drawn in towards the middle. */
function sections(l: HeadLayout, q: HeadProfile): (x: number, size?: number) => Vec3[] {
  const upper = sectionAt(headStations(l, q));
  const jaw = sectionAt(jawStations(l, q));
  return (x, size = 1) => {
    const [zc, high, wide, square, taper] = upper(x);
    const [jc, jh, jw] = jaw(x);
    // The jaw hangs under the muzzle and runs out under the cheeks.
    const low = Math.min(zc - high, x > 0.5 * l.lc ? jc - jh : Infinity);
    return TURN.map(([c, s]): Vec3 => {
      const [c2, s2] = [c * c, s * s];
      const r = 1 / (1 + (Math.sqrt(Math.sqrt(c2 * c2 + s2 * s2)) - 1) * square);
      const [u, v] = [c * r, s * r];
      const chin = smoothstep(-0.25, -0.8, v) * smoothstep(0.5 * l.lc, l.lc, x);
      const y = u * wide * (1 - taper * v) * (1 + (Math.min(1, jw / wide) - 1) * chin);
      const z = v * (v > 0 ? high : zc - low);
      return [x, y * size, zc + z * size];
    });
  };
}

/** The nape: one ring a neck's radius behind the atlas, square to the neck and cast onto the inside of
 *  its own skin, so the skull runs down into the neck with no edge to it. */
function nape(b: Bones, neck: Field): Vec3[] | null {
  const prev = b.neck[b.neck.length - 2];
  const last = b.neck[b.neck.length - 1];
  if (!prev || !last) return null;
  const { atlas, pitch } = b.head;
  const along = v3.sub(prev.at, last.at);
  const t = Math.min(1, (1.2 * last.r) / (v3.len(along) || 1));
  const at = v3.lerp(last.at, prev.at, t);
  const back = v3.norm(along);
  const up: Vec3 = [-back[2], 0, back[0]];
  const side = up[2] < 0 ? -1 : 1;
  const [cs, sn] = [dmath.cos(pitch), dmath.sin(pitch)];
  return TURN.map(([y, z]): Vec3 => {
    const dir: Vec3 = [up[0] * z * side, y, up[2] * z * side];
    // Out to the skin (the field counts up to 0 there), then back under it, below the flats of the far
    // mesh, which cut the curve short.
    let r = 0;
    for (let i = 0; i < 60 && r < 4 * last.r; i++) {
      const d = neck(v3.add(at, v3.mul(dir, r)));
      if (d > -1e-4) break;
      r += Math.max(-d * 0.6, 5e-4);
    }
    const p = v3.sub(v3.add(at, v3.mul(dir, r * 0.9)), atlas);
    // World → head-local: the skull's pitch undone.
    return [cs * p[0] - sn * p[2], p[1], sn * p[0] + cs * p[2]];
  });
}

/** A knob standing out along `n` (level): half-sizes `size` [along, across, up] about `at`. */
function knob(at: Vec3, n: Vec3, size: Vec3, color: Vec3, strip: StripId | undefined): Mesh {
  const across: Vec3 = [-n[1], n[0], 0];
  const ring = (out: number, k: number): Vec3[] =>
    TURN.filter((_, i) => i % 2 === 0).map(([c, z]) =>
      v3.add(
        v3.add(at, v3.mul(n, out * size[0])),
        v3.add(v3.mul(across, c * k * size[1]), [0, 0, z * k * size[2]]),
      ),
    );
  return loft({
    rings: [ring(-0.6, 1), ring(0.45, 0.95), ring(1, 0.5)],
    color,
    capStart: true,
    capEnd: true,
    ...(strip ? { strip } : {}),
  });
}

/** The whole far head of a measured layout, jaw and eyes in it, or null for a head with no
 *  measured profile. `neck`: the body's field it grows out of; `paint`: the coat at a head-local
 *  point. */
export function farHead(
  b: Bones,
  s: CreatureSpec,
  l: HeadLayout,
  neck: Field,
  paint: (p: Vec3) => Vec3,
  nose: Vec3,
  strip?: StripId,
): Mesh | null {
  const { profile, L, lc, rt } = l;
  if (!profile) return null;
  const at = sections(l, profile);
  // The chin sits back under the nose: the front leans out at the top.
  const lean = (ring: readonly Vec3[], by: number): Vec3[] =>
    ring.map(([x, y, z]): Vec3 => [x + by * ((z - l.zm) / rt - 0.6), y, z]);
  const back = nape(b, neck);
  const rings = [
    ...(back ? [back] : [at(-0.1 * lc, 0.6)]),
    ...SKULL.map((t) => at(t * lc)),
    ...MUZZLE.map((t) => at(lc + t * (L - 0.85 * rt - lc))),
    ...END.map(([behind, size]) => lean(at(L - behind * rt, size), 0.25 * (1 - behind) * rt)),
  ];
  const head = loft({
    rings,
    color: (_ring, _i, p) => paint(p),
    capStart: true,
    capEnd: true,
    ...(strip ? { strip } : {}),
  });
  const pad = nosePad(l);
  const { centre, r } = l.eye;
  const eye = knob(centre, apertureNormal(s), [r * 0.82, r, r * 0.72], EYE, strip);
  return merge([
    head,
    knob(pad.at, [1, 0, 0], [pad.size[0], pad.size[1] * 1.1, pad.size[2]], nose, strip),
    eye,
    place(eye, { scale: [1, -1, 1] }),
  ]);
}

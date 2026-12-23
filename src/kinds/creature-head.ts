// The head sculpt, head-local (origin at the atlas, +X along the skull, Z up, left = +Y), in stages:
//   blockOut  the masses (creature-head-block.ts): a family's measured loft with its cheekbones, or
//             the generic wedge with its skull forms (zygomatic arch, masseter, temporalis, occiput);
//             the top of the neck (oval, its front inside the skull behind the jaw angle) so the
//             head grows out of the neck
//   jaw       the lower jaw + chin as its own part, pivoting at the hinge (`jawHinge`)
//   features  the nose pad (creature-nose.ts) or a beak, the brow ridge, the eye socket (seated by
//             probing the block-out), opening toward the family's orbit angle (Heesy 2004: cat 65°,
//             dog 50°, horse 24° convergence), the mouth line
//   teeth     upper canines rooted above the lip, crowns outside the lower lip (`face.fangs`)
// The ears and lids are meshes of their own (creature-ears.ts, creature-lids.ts). Sizes are ratios of head length/width/height,
// so one recipe line moves a wolf to a big cat.

import type { Mesh, Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import type { SculptEdit } from '../primitives/index.ts';
import type { Bones } from './creature-bones.ts';
import { eyeRadius } from './creature-bones.ts';
import { palette } from './creature-coat.ts';
import { mixRgb, v3 } from './creature-curve.ts';
import type { EyeColours, EyeSpec } from './creature-eye.ts';
import { orbitOf } from './creature-family.ts';
import { type Block, blockOut, eyeGuess, seatEye } from './creature-head-block.ts';
import { earHeight, fangs } from './creature-head-parts.ts';
import { HEAD_PROFILES } from './creature-head-profiles.ts';
import { noseEdits, nosePad } from './creature-nose.ts';
import { skin } from './creature-skin.ts';
import { jawEdits, neckStub, skullForms } from './creature-skull.ts';
import { type CreatureSpec, faceOf } from './creature-spec.ts';

/** The eye's colours as a recipe's `head` callback reads them. */
export interface LayoutEyeColours extends EyeColours {
  /** @deprecated The bare rim of the lids is `rim`. */
  readonly wet: Vec3;
  /** @deprecated The tear corner is the darkest part of the lids' `rim`. */
  readonly caruncle: Vec3;
}

export interface HeadLayout extends Block {
  /** The mouth corner. */
  readonly corner: Vec3;
  /** Centre of the nose leather. */
  readonly nose: Vec3;
  readonly eye: EyeSpec & { readonly colours: LayoutEyeColours };
  /** Ear root on the crown (left), or null without ears; ear height, metres (0 without). */
  readonly ear: Vec3 | null;
  readonly earHeight: number;
}

/** Unit normal of the left lid opening: (90° − orbit convergence) off +X toward +Y (Heesy 2004). */
export function apertureNormal(s: CreatureSpec): Vec3 {
  const a = ((90 - orbitOf(s)) * Math.PI) / 180;
  return [dmath.cos(a), dmath.sin(a), 0];
}

export function headLayout(b: Bones, s: CreatureSpec): HeadLayout {
  const { length: L, width: W, height: H } = b.head;
  const face = faceOf(s);
  const m = face.muzzle;
  const lc = (1 - m) * L;
  const rt = b.head.beak
    ? H * 0.1
    : face.tip !== null
      ? face.tip * L
      : H * Math.max(0.08, 0.32 - 0.38 * m);
  const zt = -0.1 * H;
  const zm = zt - rt * 0.55;
  const conv = orbitOf(s);
  const n = apertureNormal(s);
  const fwd = s.face?.forward ?? conv / 90;
  const preset = s.face?.preset;
  const c = palette(s.colours);
  const profile = face.preset && !b.head.beak ? HEAD_PROFILES[face.preset] : null;
  const r = Math.min(eyeRadius(s.mass) * (profile?.ball ?? 1), 0.16 * W);
  const block: Block = {
    ...{ L, W, H, lc, rt, zt, zm, profile },
    stop: face.stop,
    cheek: face.cheek,
  };
  const base = {
    ...block,
    corner: [0.88 * lc, 0.26 * W, zm + 0.04 * H] as Vec3,
    nose: nosePad(block).at,
    ear: faceOf(s).ears === 'none' ? null : ([0.32 * lc, 0.3 * W, 0.34 * H] as Vec3),
    earHeight: earHeight(s) * L,
  };
  const guess: Vec3 = profile
    ? eyeGuess(block, profile, fwd - orbitOf({ ...s, face: preset ? { preset } : {} }) / 90)
    : [0, W * (0.4 - 0.14 * fwd), 0.14 * H];
  const centre = seatEye(block, guess, r, n);
  const eye: HeadLayout['eye'] = {
    centre,
    r,
    iris: r * 0.82,
    upper: 0.2,
    lower: 0.16,
    lid: Math.max(0.001, r * 0.12),
    tilt: profile ? 14 : 10,
    // Rest gaze along the orbit, the iris centred in the lid opening; a measured head looks where
    // it faces (halfway in from the orbit's axis), or from the front the animal is wall-eyed.
    gaze: v3.add(
      centre,
      profile ? [2, 2 * dmath.tan(((90 - conv) * Math.PI) / 360), 0] : v3.mul(n, 2),
    ),
    aperture: 90 - conv,
    pupil: s.face?.pupil ?? 'round',
    colours: {
      sclera: mixRgb(c.iris, [0.08, 0.06, 0.05], 0.75),
      iris: c.iris,
      pupil: [0.01, 0.01, 0.01],
      rim: c.nose,
      wet: c.nose,
      caruncle: c.nose,
    },
  };
  return { ...base, eye };
}

function features(
  l: HeadLayout,
  s: CreatureSpec,
  b: Bones,
  res: number,
  lod: number,
): SculptEdit[] {
  const fine = lod === 0;
  const c = palette(s.colours);
  const { L, H, rt, zt } = l;
  const { centre: e, r } = l.eye;
  const groove = Math.max(0.012 * H, res * 0.6);
  const out: SculptEdit[] = [];
  if (b.skeleton === 'bird')
    // Beak: a keratin cone over the muzzle, hooked a little at the tip.
    out.push(
      skin(
        [
          { at: [l.lc, 0, zt], r: rt * 1.6 },
          { at: [L - rt * 0.4, 0, zt - rt * 0.4], r: rt * 0.35 },
        ],
        { blend: rt * 0.3, color: c.keratin },
      ),
    );
  else if (!b.head.beak) out.push(...noseEdits(l, c.nose, res, fine));
  // Mouth line: the lip groove from the front to the mouth corner (a declared crease). A measured
  // head's lip is the edge of its upper muzzle over the lower jaw: nothing to carve.
  if (!l.profile)
    out.push({
      shape: 'capsule',
      at: [L - rt * 0.5, 0, l.zm],
      to: l.corner,
      size: groove,
      op: fine ? 'subtract' : 'paint',
      blend: groove,
      color: c.nose,
    });
  out.push(
    // Brow ridge: the supraorbital shelf shading the eye. The loft has a brow of its own, so on a
    // measured head only the lid's fold stands over the ball.
    skin(
      l.profile
        ? [
            { at: v3.add(e, [r * 0.3, -r * 0.95, r * 1.25]), r: r * 0.24 },
            { at: v3.add(e, [-r * 0.35, r * 0.35, r * 1.35]), r: r * 0.3 },
          ]
        : [
            // Close-set, the two shelves meet: one form across the midline, or they fold there.
            ...(e[1] < r * 3.2 ? [{ at: [e[0] + r, 0, e[2] + r * 1.6] as Vec3, r: r * 0.7 }] : []),
            { at: v3.add(e, [r * 0.8, -r * 1.3, r * 1.6]), r: r * 0.7 },
            { at: v3.add(e, [-r * 0.6, r * 0.2, r * 1.5]), r: r * 0.85 },
          ],
      { blend: r * 1.2 },
    ),
    // The socket, open where the lids part.
    {
      shape: 'sphere',
      at: v3.add(e, v3.mul(apertureNormal(s), r * 0.32)),
      size: r * 1.02,
      op: 'subtract',
      blend: r * 0.2,
    },
  );
  return out;
}

/** Every head edit at this cell size, the lower jaw's edits and the teeth mesh (head-local). */
export function headEdits(
  b: Bones,
  s: CreatureSpec,
  lod: number,
  res: number,
  extra?: (l: HeadLayout) => readonly SculptEdit[],
): { layout: HeadLayout; edits: SculptEdit[]; jaw: SculptEdit[]; teeth: Mesh | null } {
  const l = headLayout(b, s);
  const coarse = lod === 2;
  return {
    layout: l,
    edits: [
      ...blockOut(l, coarse),
      ...(coarse || b.head.beak || l.profile ? [] : skullForms(l)),
      ...(b.neck.length > 1 ? neckStub(b, l) : []),
      ...(extra?.(l) ?? []),
      ...features(l, s, b, res, lod),
    ],
    jaw: jawEdits(l),
    teeth: lod < 2 ? fangs(l, s, lod) : null,
  };
}

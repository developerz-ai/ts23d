// Head fur as strand cards, in the head part's own frame (+X to the nose, origin at the occiput):
// short on skull and muzzle (12–20 mm), a cheek ruff behind the jaw flaring back and out (to
// ~65 mm), none on the nose leather, lips or eye rims. Same two layers and strip as the body coat
// (creature-fur.ts); its own `head_fur` part so it turns with the head. (The coat used to stop at
// the ear roots' height to spare the sculpted ears: every crown and forehead was bald.)

import type { Mesh, Vec3 } from '../core/index.ts';
import { CREATURE_MATERIALS, defineMaterial } from '../material/index.ts';
import { type CardZone, hairCards, hairFlow } from '../passes/index.ts';
import { v3 } from './creature-curve.ts';
import { type FurOptions, layers, smooth } from './creature-fur.ts';
import { covering } from './creature-fur-cover.ts';
import type { HeadLayout } from './creature-head.ts';
import { EAR_UP, earFrame } from './creature-head-parts.ts';
import { nosePad } from './creature-nose.ts';
import { type CreatureSpec, faceOf } from './creature-spec.ts';

/** Where the head stays bare (nose leather, lips, eyes, the ears' shells), in the head's own frame. */
export interface HeadBare {
  readonly nose: Vec3;
  readonly noseR: number;
  readonly eye: Vec3;
  readonly eyeR: number;
  /** Lip line height and the x where the muzzle starts. */
  readonly lips: number;
  readonly muzzle: number;
  /** The left ear: its axis root → tip, its half-width and the way its cup opens. */
  readonly ear?: {
    readonly root: Vec3;
    readonly tip: Vec3;
    readonly half: number;
    readonly face: Vec3;
  };
}

/** The bare map of a head layout. */
export function headBare(l: HeadLayout, s: CreatureSpec): HeadBare {
  return {
    nose: l.nose,
    // The leather itself: a ball round the pad's centre reaching its corners.
    noseR: l.profile ? nosePad(l).size[1] * 0.95 : l.rt,
    eye: l.eye.centre,
    eyeR: l.eye.r,
    lips: l.zm,
    muzzle: l.lc,
    ...(l.ear
      ? {
          ear: {
            root: l.ear,
            tip: v3.add(l.ear, v3.mul(EAR_UP, l.earHeight)),
            half: 0.32 * l.earHeight * (s.face?.earWidth ?? 1),
            face: earFrame().face,
          },
        }
      : {}),
  };
}

const flat = (p: Vec3): Vec3 => [p[0], Math.abs(p[1]), p[2]];

/** 0 off the ears … 1 on them: how much of a head point is an ear shell (either side). The shell's
 *  root sits in the skull, so its lowest fifth is still crown and wears the crown's fur. */
export function onEar(b: HeadBare, at: Vec3): number {
  if (!b.ear) return 0;
  const { root, tip, half } = b.ear;
  const p = flat(at);
  const ab = v3.sub(tip, root);
  const t = v3.dot(v3.sub(p, root), ab) / (v3.dot(ab, ab) || 1);
  if (t < 0.2 || t > 1.1) return 0;
  const d = v3.len(v3.sub(p, v3.lerp(root, tip, t)));
  return smooth(half * 1.8, half * 1.4, d) * smooth(0.2, 0.32, t);
}

/** Whether a point with normal `n` lies in the ear's cup: thin skin there, no coat. */
export function inCup(b: HeadBare, at: Vec3, n: Vec3): boolean {
  if (!b.ear || onEar(b, at) < 0.5) return false;
  const f = b.ear.face;
  return n[0] * f[0] + n[1] * Math.sign(at[1] || 1) * f[1] + n[2] * f[2] > 0.1;
}

/** The hair's lie at a head point: `skull` off the ears, root → tip along them. */
export function headComb(b: HeadBare, at: Vec3, skull: Vec3): Vec3 {
  if (!b.ear || onEar(b, at) < 0.5) return skull;
  const up = v3.norm(v3.sub(b.ear.tip, b.ear.root));
  return [up[0], up[1] * Math.sign(at[1] || 1), up[2]];
}

/** Whether a head point carries no fur: nose leather, eye rims, lips. The ear shells are not here:
 *  a groom that means to spare them asks `onEar`. */
export function isBareSkin(b: HeadBare, at: Vec3): boolean {
  const p = flat(at);
  return (
    v3.len(v3.sub(p, b.nose)) < b.noseR * 1.25 ||
    v3.len(v3.sub(p, b.eye)) < b.eyeR * 1.45 ||
    (p[0] > b.muzzle && Math.abs(p[2] - b.lips) < b.noseR * 0.35)
  );
}

/** The ears' own coat: a nap a sixth of the ear long on the back, rooted in a wall too thin for the
 *  head's cards (they came through into the cup). */
function earNap(b: HeadBare, base: readonly CardZone[], lod: 0 | 1 | 2): CardZone[] {
  const like = base[0];
  if (!b.ear || !like) return [];
  const length = v3.len(v3.sub(b.ear.tip, b.ear.root)) / 6;
  const width = length * (lod === 0 ? 0.24 : 0.4);
  const density = (lod === 0 ? 1.7 : 0.5) / (length * width);
  return [
    {
      ...like,
      ...{ name: 'ear-nap', width, length: () => length, sink: 0.0004, hug: 0 },
      density: (p, n) => (onEar(b, p) > 0.5 && !inCup(b, p, n) ? density : 0),
    },
  ];
}

/** Fur cards over the head mesh in its own frame (+X to the nose), or null at LOD2. */
export function creatureHeadFur(
  head: Mesh,
  spec: CreatureSpec,
  bare: HeadBare,
  o: FurOptions,
): Mesh | null {
  if (o.lod === 2 || (spec.surface ?? 'fur') !== 'fur') return null;
  defineMaterial(CREATURE_MATERIALS.fur_clumps);
  const cover = covering(o, head, 'head');
  const scale = Math.max(0.3, (spec.coat ?? 0.02) / 0.03) * cover.larger;
  const off = (p: Vec3): boolean => isBareSkin(bare, p);
  // Short on muzzle and skull, the cheek ruff behind the jaw longest.
  const ruff = (p: Vec3): number =>
    smooth(bare.muzzle, bare.muzzle * 0.2, p[0]) * smooth(bare.eye[2], bare.lips, p[2]);
  const len = (p: Vec3): number => 0.012 + 0.012 * smooth(bare.muzzle, 0, p[0]) + 0.045 * ruff(p);
  const base = layers({ ...o, ...cover.cards }, scale, len, (p) =>
    off(p) ? 0 : 0.4 + 2 * ruff(p),
  ).map((z) => ({
    ...z,
    density: (p: Vec3, n: Vec3) => (off(p) || onEar(bare, p) > 0.5 ? 0 : z.density(p, n) * 1.6),
    width: z.width * 0.6,
  }));
  // A full cheek ruff (face.cheek ≥ 0.15: winter wolf) stands off the face and frames it in a front
  // view: its own guard locks, lifted. Shorter-coated heads (fox, preset canid) keep it flat.
  const guard = faceOf(spec).cheek >= 0.15 ? base[base.length - 1] : undefined;
  const zones = guard
    ? [
        ...base,
        ...earNap(bare, base, o.lod),
        {
          ...guard,
          name: 'ruff',
          density: (p: Vec3, n: Vec3) =>
            off(p) || ruff(p) < 0.25 || onEar(bare, p) > 0 ? 0 : guard.density(p, n) * 0.5,
          length: (p: Vec3) => scale * (0.025 + 0.055 * ruff(p)),
          width: guard.width * 1.4,
          lift: 0.4,
        },
      ]
    : [...base, ...earNap(bare, base, o.lod)];
  // Lies back from the nose and flares out and down over the cheeks.
  const comb = (p: Vec3): Vec3 =>
    headComb(bare, p, [-1, Math.sign(p[1]) * (0.2 + 0.6 * ruff(p)), -0.2 * ruff(p)]);
  const out = hairCards({
    surface: head,
    flow: hairFlow(head, comb),
    zones,
    rng: o.rng.fork('head-fur'),
    segments: o.lod === 0 ? 3 : 2,
    ...(o.field ? { field: o.field } : {}),
  });
  return out.roots.length > 0 ? out.mesh : null;
}

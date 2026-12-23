// The creature spec: what a recipe says about an animal (skeleton type, stance, a few sourced
// proportions, coat), the anatomy defaults per skeleton type (from the dragon and tiger work), and what a
// spec comes to with them filled in. What it may not say is in creature-check.ts.

import type { Vec3 } from '../core/index.ts';
import type { CreatureBuild } from './creature-build.ts';
import { FAMILIES, type Family, type Hoof } from './creature-family.ts';

export type Skeleton = 'quadruped' | 'biped' | 'bird' | 'fish' | 'serpent' | 'winged';
export type Stance = 'digitigrade' | 'plantigrade' | 'unguligrade';
export const EARS = ['erect', 'round', 'none'] as const;
export type EarShape = (typeof EARS)[number];
export const SURFACES = ['fur', 'scales', 'feathers', 'skin'] as const;
export type Surface = (typeof SURFACES)[number];
export const PUPILS = ['round', 'slit'] as const;
export const TAILS = ['hang', 'level', 'up'] as const;
export const PATTERNS = ['stripes', 'spots', 'rosettes', 'patches', 'agouti'] as const;
export type PatternKind = (typeof PATTERNS)[number];
/** Head proportions by family: fills muzzle, width, nose size, stop and cheek fur defaults. */
export type HeadPreset = 'canid' | 'felid' | 'ursid' | 'ungulate';

export const SKELETONS: readonly Skeleton[] = [
  'quadruped',
  'biped',
  'bird',
  'fish',
  'serpent',
  'winged',
];

export interface CreatureColours {
  /** Flank colour: the coat's main value. */
  readonly coat: Vec3;
  /** Dorsal saddle / cape (default: coat × 0.7). */
  readonly back?: Vec3;
  /** Countershaded belly, throat, inner legs (default: coat lightened). */
  readonly belly?: Vec3;
  /** Lower legs and feet (default: belly). */
  readonly legs?: Vec3;
  /** Muzzle, cheeks and brow marks (default: belly). */
  readonly muzzle?: Vec3;
  /** Tail tip, ear backs/rims (default: back × 0.6). */
  readonly tip?: Vec3;
  /** Tail tip only, when it differs from the ear backs (red fox: white tip, black ears;
   *  default: `tip`). */
  readonly tailTip?: Vec3;
  readonly nose: Vec3;
  readonly iris: Vec3;
  /** Claws, hooves, beak, talons. */
  readonly keratin: Vec3;
  /** Pattern marks (stripes, spots…): default near-black. */
  readonly mark?: Vec3;
  /** Dark line down the front of the forelegs, elbow → wrist (grey wolf, many canids). */
  readonly foreline?: Vec3;
  /** Facial mask: round the eyes and over the bridge of the muzzle (default none). */
  readonly mask?: Vec3;
  /** Top of the muzzle, stop → nose (grey wolf: tawny; default none, the head's own zones). */
  readonly bridge?: Vec3;
}

export interface CreaturePattern {
  readonly kind: PatternKind;
  /** Mark spacing, metres (stripe pitch, spot spacing, patch size). */
  readonly scale: number;
  /** Share of the coat the marks cover, 0..1 (default 0.35). */
  readonly coverage?: number;
  readonly seed?: number;
}

export interface CreatureSpec {
  readonly skeleton: Skeleton;
  /** Animal family: sourced defaults for orbit angle, digits, hoof, tail and fore share
   *  (creature-family.ts). A head preset naming a family (`canid`, `felid`, `ursid`) implies it. */
  readonly family?: Family;
  /** Legged types only; default per skeleton (quadruped digitigrade, biped plantigrade…). */
  readonly stance?: Stance;
  /** Live mass, kg (the mass gate and allometry read it). */
  readonly mass: number;
  /** Head + body, nose tip → tail root, metres (fish: snout → tail fork; serpent: total). */
  readonly length: number;
  /** Withers (shoulder) height for legged types; body depth for fish; body diameter for serpent. */
  readonly height: number;
  /** Head length, nose → occiput (default per type × length). */
  readonly head?: number;
  readonly neck?: number;
  /** Tail length, metres (default: the family's tail ÷ head-body, else 0.37 × length). */
  readonly tail?: number;
  /** Digits per paw, dewclaws included (default per family; else digitigrade 5 fore / 4 hind,
   *  plantigrade 5 / 5). Digitigrade digits past four are dewclaws, high on the inside. */
  readonly digits?: { readonly fore?: number; readonly hind?: number };
  /** Unguligrade feet: one hoof (horse) or cloven, two hoofed digits + two dewclaws (cattle,
   *  deer, pig). Default per family, else single. */
  readonly hoof?: Hoof;
  /** Allowed share of standing weight on the forelegs (quadrupeds; QA `fore share`). Default per
   *  family, else 0.55–0.66 (dog 0.604, horse 0.57–0.60). */
  readonly foreShare?: readonly [number, number];
  /** Body build: chest, limbs, stance knobs, the topline (creature-build.ts). */
  readonly build?: CreatureBuild;
  readonly face?: {
    /** Head family; its numbers are defaults the fields below override (default: `family`'s). */
    readonly preset?: HeadPreset;
    /** Muzzle share of the head length (cat ≈ 0.3, dog/wolf ≈ 0.48, horse ≈ 0.6). */
    readonly muzzle?: number;
    /** Head width ÷ head length (default from the muzzle). */
    readonly width?: number;
    /** Preset overrides: nose-tip radius ÷ L, forehead rise ÷ H, cheek fur past the zygomata ÷ W. */
    readonly tip?: number;
    readonly stop?: number;
    readonly cheek?: number;
    readonly ears?: EarShape;
    /** Ear height ÷ head length (default 0.38 erect, 0.2 round). */
    readonly earLength?: number;
    /** Ear blade width × the shape's default (default 1; a wolf's short broad-based ear ≈ 1.3). */
    readonly earWidth?: number;
    /** Orbit convergence, degrees from the midline (cat 65.4, dog 50.4, horse 24.4: Heesy 2004).
     *  The lid aperture and the resting gaze face 90° − this off +X. Default per family. */
    readonly orbit?: number;
    /** How far the eyes sit toward the front of the skull, 0..1 (default orbit ÷ 90). */
    readonly forward?: number;
    readonly pupil?: (typeof PUPILS)[number];
    /** Upper canines showing below the lip. */
    readonly fangs?: boolean;
  };
  readonly surface?: Surface;
  /** Effective coat thickness over the skin, metres (mass gate; default fur 0.02, else 0). */
  readonly coat?: number;
  /** Strand cards over a fur coat (creature-fur.ts; default true). false = the sculpted shell only. */
  readonly cards?: boolean;
  /** Card counts of the kind's fur per m² at LOD0: `density` the undercoat (default 1740),
   *  `guard` the guard hairs (default 520); past a wolf's size the defaults thin out, so that the
   *  coat keeps its number of cards. A small dense coat raises them. Species numbers: `familyMember` does not hand them to another family. */
  readonly fur?: { readonly density?: number; readonly guard?: number };
  readonly colours: CreatureColours;
  readonly pattern?: CreaturePattern;
  readonly pose?: {
    /** Head carriage, degrees nose-down from level (default 15). */
    readonly head?: number;
    /** Neck angle above level, degrees (default 40). */
    readonly neck?: number;
    readonly tail?: (typeof TAILS)[number];
  };
  /** Wingspan for `winged` / `bird`, metres (default per type). */
  readonly wingspan?: number;
  /** Declares it flies: the wing-loading check then fails a too-small wing. */
  readonly flies?: boolean;
}

/** Defaults per skeleton type: ratios of `length` unless named otherwise. */
export const ANATOMY: Readonly<
  Record<
    Skeleton,
    { stance: Stance; head: number; neck: number; tail: number; muzzle: number; ears: EarShape }
  >
> = {
  // Quadruped tail: the grey wolf's 0.37 of head-body (animal-species-sheets); a family wins.
  quadruped: {
    stance: 'digitigrade',
    head: 0.22,
    neck: 0.2,
    tail: 0.37,
    muzzle: 0.45,
    ears: 'erect',
  },
  winged: { stance: 'digitigrade', head: 0.2, neck: 0.3, tail: 0.7, muzzle: 0.5, ears: 'none' },
  biped: { stance: 'plantigrade', head: 0.24, neck: 0.08, tail: 0, muzzle: 0.3, ears: 'round' },
  bird: { stance: 'digitigrade', head: 0.2, neck: 0.3, tail: 0.35, muzzle: 0.45, ears: 'none' },
  fish: { stance: 'plantigrade', head: 0.24, neck: 0, tail: 0.2, muzzle: 0.3, ears: 'none' },
  serpent: { stance: 'plantigrade', head: 0.035, neck: 0, tail: 0.15, muzzle: 0.45, ears: 'none' },
};

/** Head family numbers (furred heads, ratios of head length L unless named):
 *  muzzle share of L, width ÷ L, nose-tip radius ÷ L, stop (forehead rise over the bridge) ÷ head
 *  height, cheek fur flaring past the cheekbones ÷ width. Canid: grey wolf skull 230–280 × 130–150
 *  mm (Wikipedia: Wolf), nose pad ≈ 4 cm; felid: short round muzzle, broad zygomata; ungulate:
 *  the long equid/bovid face (orbit → muzzle ≈ 0.6–0.7 of the skull). Feet, eyes and tail come
 *  from `family` (creature-family.ts), not from these head numbers. */
export const HEAD_PRESETS: Readonly<
  Record<
    HeadPreset,
    { muzzle: number; width: number; tip: number; stop: number; cheek: number; ears: EarShape }
  >
> = {
  canid: { muzzle: 0.48, width: 0.56, tip: 0.11, stop: 0.16, cheek: 0.12, ears: 'erect' },
  felid: { muzzle: 0.3, width: 0.85, tip: 0.1, stop: 0.08, cheek: 0.22, ears: 'round' },
  ursid: { muzzle: 0.42, width: 0.72, tip: 0.11, stop: 0.12, cheek: 0.15, ears: 'round' },
  ungulate: { muzzle: 0.6, width: 0.42, tip: 0.1, stop: 0.04, cheek: 0, ears: 'erect' },
};

/** How it stands: as the spec says, else on its family's hooves unless it counts toes (`digits`), else as
 *  its skeleton type does. */
export const stanceOf = (s: CreatureSpec): Stance =>
  s.stance ?? (hooved(s) ? 'unguligrade' : ANATOMY[s.skeleton].stance);
const hooved = (s: CreatureSpec): boolean =>
  (s.skeleton === 'quadruped' || s.skeleton === 'winged') &&
  !!s.family &&
  ((s.digits?.fore ?? s.digits?.hind) === undefined || s.hoof !== undefined) &&
  !!FAMILIES[s.family]?.hoof;

/** Coat thickness, metres (default 2 cm of fur, none on other skins). */
export const coatOf = (s: CreatureSpec): number =>
  s.coat ?? ((s.surface ?? 'fur') === 'fur' ? 0.02 : 0);

/** The face numbers after preset and skeleton defaults: explicit fields win, then the preset. */
export function faceOf(s: CreatureSpec) {
  const name = s.face?.preset ?? (s.family ? FAMILIES[s.family]?.head : undefined);
  const [p, a] = [name ? HEAD_PRESETS[name] : null, ANATOMY[s.skeleton]];
  const muzzle = s.face?.muzzle ?? p?.muzzle ?? a.muzzle;
  return {
    /** The head family these numbers belong to (its measured profile), or null. */
    preset: name ?? null,
    muzzle,
    width: s.face?.width ?? p?.width ?? 0.78 - 0.5 * muzzle,
    ears: s.face?.ears ?? p?.ears ?? a.ears,
    /** Nose-tip radius ÷ head length, or null for the generic rule. */
    tip: s.face?.tip ?? p?.tip ?? null,
    stop: s.face?.stop ?? p?.stop ?? 0,
    cheek: s.face?.cheek ?? p?.cheek ?? 0,
  };
}

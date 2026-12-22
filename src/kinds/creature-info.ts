// What a recipe passes to and gets back from `creature(ctx, spec, options)`: the options (part
// prefix, strip, hero tier, sculpt cell multipliers) and the info record (skeleton, head layout,
// biology, part names, and the rig and bare-skin map a recipe needs to groom its own cards with
// the kind's skinning and the kind's head fur).

import type { Lod } from '../core/index.ts';
import type { StripId } from '../material/index.ts';
import type { SculptEdit } from '../primitives/index.ts';
import type { Biology } from './creature-biology.ts';
import type { Bones } from './creature-bones.ts';
import type { HeadLayout } from './creature-head.ts';
import type { HeadBare } from './creature-head-fur.ts';
import type { CreatureCellOptions } from './creature-lod.ts';
import type { CreatureRig } from './creature-rig.ts';

export interface CreatureOptions {
  /** Part-name prefix (`wolf_` → `wolf_body`, `wolf_head` …). Default none. */
  readonly prefix?: string;
  /** Trim-sheet strip of the skin/coat (e.g. a neutral fur strip registered by the recipe). */
  readonly strip?: StripId;
  /** Hero tier (ADR 012): lighter LOD0 tagged with its fine field (creature-hero.ts). */
  readonly hero?: boolean;
  /** Sculpt cell multipliers for the body and the head (creature-lod.ts): density set directly. */
  readonly cells?: CreatureCellOptions;
  /**
   * A recipe's own forms on the head, head-local (+X to the nose, origin at the atlas, left = +Y;
   * the sculpt mirrors them): a domed forehead, fuller ears, brow and cheek planes over the kind's
   * block-out. Laid before the features, so the eye sockets, lids and mouth line still cut
   * through them. Default none.
   */
  readonly head?: (l: HeadLayout) => readonly SculptEdit[];
  /**
   * A recipe's own forms on the body, in the asset frame, left side (the sculpt mirrors them):
   * bony landmarks and hollows at the stifle, hock, carpus and elbow point, split toes. Laid over
   * the kind's masses, muscles and separations, before the soles are cut flat. Called per LOD: at
   * LOD2 the lower legs are tubes outside the sculpt, so edits on them would float; return none
   * there. Default none.
   */
  readonly body?: (b: Bones, lod: Lod) => readonly SculptEdit[];
  /**
   * `false`: the sculpt alone in the coat's flat colour, no pattern and no painted tone, at about
   * half the build time. Nose, claws and, near, eyeballs and hooves keep their own colour; at LOD2
   * the eyes do only on a head with a measured profile (elsewhere they are paint, and go with it).
   * For sweeps and tuning that read only the shape. Default true.
   */
  readonly paint?: boolean;
}

export interface CreatureInfo {
  readonly bones: Bones;
  readonly head: HeadLayout;
  readonly biology: Biology;
  readonly parts: {
    body: string;
    head: string;
    jaw: string;
    eyeL: string;
    eyeR: string;
    claws: string | null;
  };
  /** The kind's skinning: `rig.pieces(cards, 'body' | 'head', partOffset)` binds a recipe's own
   *  cards, whiskers or scutes rigidly per piece at their roots, as the kind binds its fur. */
  readonly rig: CreatureRig;
  /** Where the head stays bare (nose leather, lips, eye rims, above the ear roots), head-local:
   *  the map `creatureHeadFur(head, spec, info.bare, …)` grows the kind's head fur with. */
  readonly bare: HeadBare;
}

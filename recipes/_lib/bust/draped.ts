// A sculpted bust (bust.ts) dressed on its form (drape/form.ts): the skin is built without the body
// the clothes hide, the clothes are grids of cloth and trims cut on the form, one `clothes` part
// under the `face` node, so they breathe with the chest. The form is the bust's own torso where it
// shows its shape and a carver's cut below it, down to the socle.

import {
  type BuildContext,
  bakeAo,
  cachedField,
  type Field,
  faceMorphs,
  type Mesh,
  merge,
  type SculptEdit,
} from '@developerz.ai/ts23d';
import { browHairs } from '../face/brow-hairs.ts';
import { browPath } from '../face/brows.ts';
import { onFineStrip } from '../face/skin-strip.ts';
import { type SkullLandmarks, skullLandmarks, skullOf } from '../face/skull.ts';
import { type BustRecipe, buildBust, bustEdits } from './bust.ts';
import { drapeForm, type Form } from './drape/form.ts';
import { type Outfit, sewn } from './drape/tailor.ts';
import { farInk } from './face-forms.ts';
import { faceRigOf } from './face-rig.ts';
import { inked } from './far-ink.ts';
import type { Surface, V } from './kit.ts';
import { baseZ } from './torso.ts';

/** Skin left under an outfit's edge, metres. */
const UNDER = 0.012;

/** The form of a bust's torso: `skin` is its whole anatomy (≤ 0 inside). */
export function bustForm(b: Pick<BustRecipe, 'l' | 'torso'>, skin: Field): Form {
  const { l, torso: t } = b;
  const H = l.H;
  const cx = l.back + 0.38 * H;
  const throat = l.back + 0.58 * H;
  return drapeForm({
    body: skin,
    centre: [cx, 0, l.mz - 0.62 * H],
    // The neck's root: under the chin in front, a hand's breadth higher at the nape.
    neck: (p) =>
      p[2] - (l.mz - 0.2 * H) - 0.34 * (throat - p[0]) - 0.9 * Math.max(0, Math.abs(p[1]) - t.neck),
    halfWidth: t.shoulders * 0.92,
    shoulderZ: l.mz - 0.32 * H,
    front: l.gx - cx + 0.02 * H,
    back: cx - l.back + 0.05 * H,
    base: { z: baseZ(t), r: 0.31 * H },
  });
}

export interface Draped {
  readonly outfit: Outfit;
  /** The torso's masses; with `keep` (≤ 0 = kept) only what can show. */
  readonly body: (keep?: Field) => SculptEdit[];
  /** What the built skin changes in the recipe (a far LOD's own hair or face edits). */
  readonly built?: Partial<BustRecipe>;
  /** How much further down under the clothes the far LOD's neck runs, metres: a coarse cell rounds
   *  its cut edge back, out of a loose collar's reach. */
  readonly farNeck?: number;
  /** The far LOD's ears, joined to its head: a leaf its cell cannot hold (./far-ear.ts). */
  readonly farEars?: () => Mesh;
}

/** Builds the bust and its clothes; returns the whole anatomy and the form, for hair to fall round. */
export function buildDraped(
  ctx: BuildContext,
  b: BustRecipe,
  d: Draped,
): { skin: Surface; form: Form } {
  const lod = ctx.lod;
  const skin = bustEdits(b, 2, lod).skin;
  const form = bustForm(b, skin.field);
  const far = lod === 2 ? (d.farNeck ?? 0) : 0;
  const hidden = cachedField((p: V) => {
    const q = form.locate(p);
    return (d.outfit.shows(q.a) - q.t) * form.length(q.a) + UNDER + far;
  }, 14);
  // The far head's mouth and brows, drawn on its mesh (D615), for a bust with far forms. (The lips
  // 0.7 of the way from the skin to their zone's colour: flat, the full colour was brighter than
  // LOD0's shaded lips.)
  const lips = b.zones?.lips ?? b.spec.lips;
  const toward = (from: V, to: V, k: number): V => [
    from[0] + (to[0] - from[0]) * k,
    from[1] + (to[1] - from[1]) * k,
    from[2] + (to[2] - from[2]) * k,
  ];
  const ink =
    b.skull && b.far
      ? farInk(skullLandmarks(skullOf(b.skull, b.spec)), b.spec.H, {
          lips: toward(b.spec.skin, lips, 0.7),
          dark: b.tone.cavity,
          ...(b.zones?.brows ? { brows: b.zones.brows } : {}),
        })
      : undefined;
  buildBust(
    ctx,
    { ...b, ...d.built, body: () => d.body((p) => -hidden(p)), outfit: () => [] },
    {
      skin,
      hidden,
      // (On the form and below the neckline: bare skin lies on the form too.)
      covered: (p) => Math.max(form.field(p) - 0.004, hidden(p) - 2 * UNDER),
      farHead: (m) => {
        const head = ink ? inked(m, ink) : m;
        return d.farEars ? merge([head, d.farEars()]) : head;
      },
    },
  );
  const clothes = sewn(
    d.outfit.pieces({
      form,
      lod,
      s: b.spec.H / 0.23,
      rng: ctx.rng.fork('outfit'),
      pick: (v) => ctx.pick([...v]),
    }),
  );
  const lit = bakeAo(clothes, {
    samples: ctx.pick([12, 8, 16]),
    radius: 0.05,
    strength: ctx.pick([0.55, 0.5, 0.3]),
  });
  ctx.part('clothes', faceMorphs(lit, faceRigOf(b)), { parent: 'face' });
  return { skin, form };
}

/** The brows as hairs (../face/brow-hairs.ts) on the near LODs' skin; the far LOD inks them. */
export function browPart(
  ctx: BuildContext,
  b: BustRecipe,
  k: SkullLandmarks,
  skin: Surface,
  color: V,
  look: { readonly thick?: number; readonly long?: number; readonly count?: number } = {},
): void {
  if (ctx.lod === 2) return;
  const H = b.spec.H;
  const s = H / 0.23;
  const hairs = browHairs({
    path: browPath(k, H),
    skin,
    thick: (look.thick ?? 0.0036) * s,
    color,
    count: Math.round((look.count ?? 170) * ctx.pick([1, 0.35, 0])),
    long: (look.long ?? 0.0095) * s,
    wide: ctx.pick([0.0009, 0.0021, 0]) * s,
    rng: ctx.rng.fork('brows'),
  });
  ctx.part('brows', faceMorphs(onFineStrip(hairs, 'plain', 1), faceRigOf(b)), { parent: 'face' });
}

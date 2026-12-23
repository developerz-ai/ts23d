// Creature kind: `creature(ctx, spec)` sculpts a whole animal from a skeleton type, a stance and a
// few sourced proportions, and emits the engine contract: `body` (trunk, neck, legs, tail, wings,
// fins: one blended sculpt), `head` (pivot at the atlas), `eye_l` / `eye_r` (pivots at the ball
// centres, in lidded sockets), `claws` (grown from the toes). `defineCreature` wraps defineAsset
// with the creases, biology checks (balance, quadruped fore share) and densities the gates need. LOD policy: sculpt cell ≈ 13% of
// the upper-limb radius at LOD0, ×2.2 at LOD1, ×6.5 at LOD2 where the legs become tubes, relief
// drops and the eyes become painted spots (the coarse orbit would swallow a ball).

import {
  type Asset,
  type AssetDefinition,
  type Budget,
  type BuildContext,
  defineAsset,
  merge,
  type Vec3,
} from '../core/index.ts';
import { balanced, foreShareCheck } from './creature-biology.ts';
import { bodyEdits } from './creature-body.ts';
import { creatureArmature, creatureClips } from './creature-clips.ts';
import { bodyPaint, palette } from './creature-coat.ts';
import { creatureCreases } from './creature-creases.ts';
import { mixRgb, v3 } from './creature-curve.ts';
import { detailBoxes } from './creature-detail.ts';
import { farLegs } from './creature-far-legs.ts';
import { clawMesh, holdsClaws } from './creature-feet.ts';
import { creatureFur, furLie, HAIR_PHYSICS } from './creature-fur.ts';
import { headEdits } from './creature-head.ts';
import { emitEyes, emitHead, type HeadParts } from './creature-head-emit.ts';
import type { CreatureInfo, CreatureOptions } from './creature-info.ts';
import { type CreaturePlan, creaturePlan } from './creature-plan.ts';

export { bodyRes } from './creature-lod.ts';

import { bodyRelief, creatureCells, heroField, heroTag } from './creature-lod.ts';
import { type PieceOptions, sculptPiece } from './creature-mesh.ts';
import { creatureRig } from './creature-rig.ts';
import { type CreatureSpec, coatOf } from './creature-spec.ts';
import type { ToneOptions } from './creature-tone.ts';
import { lazyList } from './lazy-list.ts';

export type { CreatureInfo, CreatureOptions } from './creature-info.ts';
export { creaturePlan } from './creature-plan.ts';

export const creature = (
  ctx: BuildContext,
  spec: CreatureSpec,
  o: CreatureOptions = {},
): CreatureInfo => planned(ctx, spec, o, creaturePlan(spec));

/** The creature from a plan already made (one per asset: the skeleton is the same at every LOD). */
function planned(
  ctx: BuildContext,
  spec: CreatureSpec,
  o: CreatureOptions,
  { bones: b, biology: bio }: CreaturePlan,
): CreatureInfo {
  const lod = ctx.lod;
  const p = o.prefix ?? '';
  const c = palette(spec.colours);
  const hero = o.hero === true && lod === 0;
  const { res0, res, hres } = creatureCells(b, lod, hero, o.cells);
  const surface = spec.surface ?? 'fur';
  // Head layout first: the armature's jaw bone and the skin's blink read it (creature-rig.ts).
  const he = headEdits(b, spec, lod, hres, o.head);
  const l = he.layout;
  const arm = creatureArmature(b, spec, p).bones;
  const rig = creatureRig(b, arm, p, l.eye, coatOf(spec));
  const paint = bodyPaint(b, spec, Math.min(res * 0.6, (spec.pattern?.scale ?? 1) * 0.12));
  const rel = bodyRelief(b, surface, lod, { res, res0 });
  // Strand streaks in the painted tone only on fur, along the coat's lie (D60; scales carry none).
  const [strands, lie] = [surface === 'fur' ? {} : { strands: 0 }, furLie(b, spec.family).dir];
  const look = (tone: ToneOptions, coat: (q: Vec3, c: Vec3) => Vec3): Partial<PieceOptions> =>
    o.paint === false
      ? {}
      : { tone: { strength: 0.75, edge: 0.15, ...strands, ...tone }, paint: coat };
  const piece = sculptPiece({
    edits: bodyEdits(b, spec, lod, res, c.keratin, mixRgb(c.back, c.tip, 0.3), o.body?.(b, lod)),
    res,
    color: spec.colours.coat,
    mirror: b.mirror,
    ...look({ reach: res * 5, ground: b.height * 0.35, lie }, paint),
    detail: lod === 0 ? detailBoxes(b, res) : [],
    ...(rel && !hero ? { relief: rel } : {}),
    ...(o.strip ? { strip: o.strip } : {}),
  });
  const body = piece.mesh;
  // LOD2 legs carry no baked cavity tone: darken them to the shaded value of the sculpted legs.
  const { coat } = spec.colours;
  const legs = (q: Vec3): Vec3 => (o.paint === false ? coat : v3.mul(paint(q, coat), 0.82));
  // (Grown out of the trunk; a biped's far sculpt is its own thigh there, and pinched the shin to a
  // point at the knee. Under open wings the cell is so coarse that the mesh lies inside its field, and
  // the legs hung on points below the chest.)
  const inside = b.wings.some((w) => !w.folded) ? res * 0.1 : 0;
  const hold = b.skeleton === 'biped' ? undefined : (q: Vec3) => piece.field(q) + inside;
  const tubes = lod === 2 ? farLegs(b, legs, hold, o.paint === false) : null;
  const names = {
    body: `${p}body`,
    head: `${p}head`,
    headFur: `${p}head_fur`,
    jaw: `${p}jaw`,
    eyeL: `${p}eye_l`,
    eyeR: `${p}eye_r`,
  };
  const bodyMesh = rig.body(tubes ? merge([body, tubes]) : body);
  const bodySrc = { field: heroField(piece.field, rel, surface, res0), color: piece.color };
  ctx.part(names.body, heroTag(bodyMesh, hero, bodySrc), { density: bio.density });
  // Strand cards over the sculpted coat (creature-fur.ts; LOD0/1, fur only; `cards: false` = off).
  if (spec.cards !== false) {
    const fur = creatureFur(body, b, spec, {
      lod,
      rng: ctx.rng.fork('fur'),
      field: piece.field,
      ...spec.fur,
    });
    if (fur)
      ctx.part(`${p}fur`, rig.pieces(fur.mesh, 'body', [0, 0, 0]), {
        surface: 'cutout',
        ...HAIR_PHYSICS,
      });
  }

  const trunk = o.head ? null : piece.field;
  const headParts: HeadParts = {
    ...{ b, spec, he, hres, hero, trunk, names, rig, look, painted: o.paint !== false },
    density: bio.density,
  };
  const bare = emitHead(ctx, headParts, o.strip);
  for (const bone of arm) ctx.bone(bone.name, bone);

  if (lod < 2) emitEyes(ctx, headParts);
  const horn: readonly [Vec3, Vec3, Vec3] = [
    mixRgb(c.keratin, [0.1, 0.08, 0.07], 0.3),
    c.keratin,
    mixRgb(c.keratin, [0.85, 0.82, 0.75], 0.35),
  ];
  // The paws mesh at half the body's cell (creature-detail.ts), at LOD0; at LOD1 claws go with toes
  // too thin for the cell.
  const claws = lod === 1 && !holdsClaws(b, res) ? null : clawMesh(b, lod, horn, lod ? 0 : res / 2);
  const clawName = claws ? `${p}claws` : null;
  if (claws && clawName)
    ctx.part(clawName, rig.pieces(claws, 'body', [0, 0, 0]), {
      connect: { as: 'grown', to: names.body },
      density: 1300,
    });
  const { headFur: _, ...parts } = names;
  return { bones: b, head: l, biology: bio, parts: { ...parts, claws: clawName }, rig, bare };
}

/** A creature asset: defineAsset + kind, creases, biology checks and art defaults filled in. */
export interface CreatureDefinition extends Omit<AssetDefinition, 'kind' | 'build' | 'budget'> {
  readonly spec: CreatureSpec;
  readonly options?: CreatureOptions;
  readonly budget?: Budget;
  /** Extra parts after the creature (props, saddles, sockets). */
  readonly extra?: (ctx: BuildContext, info: CreatureInfo) => void;
}

export function defineCreature(d: CreatureDefinition): Asset {
  const { spec: given, options, extra, ...rest } = d;
  // A copy: the plan made here and every later build describe the same animal.
  const spec = structuredClone(given);
  const plan = creaturePlan(spec);
  const { bones } = plan;
  // A fish hangs in the water: on the ground's rules a big one is a floating part.
  const swims = spec.skeleton === 'fish' && d.medium !== 'ground';
  return defineAsset({
    ...rest,
    kind: 'creature',
    budget: d.budget ?? { triangles: [150000, 40000, 4000] },
    // (Made when it compiles: a recipe's import only names the animal.)
    creases: lazyList(() => [...creatureCreases(spec, options?.prefix), ...(d.creases ?? [])]),
    checks: [balanced, ...foreShareCheck(spec, bones), ...(d.checks ?? [])],
    ...(swims && !d.medium ? { medium: 'water' as const } : {}),
    art: d.art ?? { focal: `${options?.prefix ?? ''}head`, grounded: !swims },
    clips: lazyList(() => [
      ...creatureClips(bones, spec, options?.prefix ?? ''),
      ...(d.clips ?? []),
    ]),
    build(ctx) {
      const hero = d.budget?.heroTextures !== undefined;
      const info = planned(ctx, spec, hero ? { ...options, hero } : (options ?? {}), plan);
      extra?.(ctx, info);
    },
  });
}

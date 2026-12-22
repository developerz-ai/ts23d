// The head's parts out of its sculpt: `head` (the sculpt with the ear shells and teeth, pivoting at
// the atlas), `head_fur` in the head's own frame so it turns with it, the lower `jaw` on its hinge,
// and the eyeballs in their sockets. Returned: where the head stays bare, for a recipe's own cards.

import { type BuildContext, dmath, type Mesh, merge, place, type Vec3 } from '../core/index.ts';
import type { StripId } from '../material/index.ts';
import type { Field } from '../primitives/index.ts';
import { type Bones, headToWorld } from './creature-bones.ts';
import { headPaint, palette } from './creature-coat.ts';
import { mixRgb, smoothstep, v3 } from './creature-curve.ts';
import { headDetail } from './creature-detail.ts';
import { earMesh } from './creature-ears.ts';
import { eyeball } from './creature-eye.ts';
import { farHead } from './creature-far-head.ts';
import { HAIR_PHYSICS, headLie } from './creature-fur.ts';
import type { headEdits } from './creature-head.ts';
import { creatureHeadFur, type HeadBare, headBare } from './creature-head-fur.ts';
import { lidMesh } from './creature-lids.ts';
import { heroTag, pitchedSource } from './creature-lod.ts';
import { type PieceOptions, sculptPiece } from './creature-mesh.ts';
import type { CreatureRig } from './creature-rig.ts';
import { jawHinge } from './creature-skull.ts';
import type { CreatureSpec } from './creature-spec.ts';
import type { ToneOptions } from './creature-tone.ts';

export interface HeadParts {
  readonly b: Bones;
  readonly spec: CreatureSpec;
  readonly he: ReturnType<typeof headEdits>;
  /** Head sculpt cell, metres; hero tier on. */
  readonly hres: number;
  readonly hero: boolean;
  /** The body's field, whose neck a measured far head grows out of; null where a recipe sculpts forms
   *  of its own on the head (`options.head`): only the sculpt carries those. */
  readonly trunk: Field | null;
  readonly names: {
    readonly head: string;
    readonly headFur: string;
    readonly jaw: string;
    readonly eyeL: string;
    readonly eyeR: string;
  };
  readonly rig: CreatureRig;
  readonly density: number;
  /** False: the shape alone, in the coat's flat colour (`CreatureOptions.paint`). */
  readonly painted: boolean;
  /** Tone and paint of a sculpted piece (none when the creature is built for its shape only). */
  readonly look: (tone: ToneOptions, coat: (q: Vec3, c: Vec3) => Vec3) => Partial<PieceOptions>;
}

/** The painted eye of the far head, where LOD0/1 seat a ball. */
const EYE_SPOT: Vec3 = [0.03, 0.025, 0.02];

/** Head, head fur and jaw as parts; where the head stays bare (nose, lips, eyes, ears). */
export function emitHead(ctx: BuildContext, q: HeadParts, strip?: StripId): HeadBare {
  const { b, spec, he, hres, hero, names, rig, density, look, painted } = q;
  const lod = ctx.lod;
  const h = b.head;
  const l = he.layout;
  const c = palette(spec.colours);
  const base = {
    res: hres,
    color: spec.colours.coat,
    mirror: true,
    ...(strip ? { strip } : {}),
  };
  const tone = { reach: hres * 5, lie: headLie };
  const hp = headPaint(b, spec);
  const bare = headBare(l, spec);
  const { centre, r } = l.eye;
  // LOD2: no eyeballs; a dark painted eye where the orbit is.
  const spotted = (p: Vec3, col: Vec3): Vec3 =>
    mixRgb(
      hp(p, col),
      EYE_SPOT,
      smoothstep(r * 1.6, r * 0.9, v3.len(v3.sub([p[0], Math.abs(p[1]), p[2]], centre))),
    );
  // (What is not sculpted, the far loft and the ears, asks this one directly: `look` never sees it.)
  const unpainted = (_p: Vec3, col: Vec3): Vec3 => col;
  const colour = !painted ? unpainted : lod === 2 ? spotted : hp;
  const flat =
    lod === 2 && q.trunk
      ? farHead(b, spec, l, q.trunk, (p) => colour(p, spec.colours.coat), c.nose, strip)
      : null;
  const piece = flat
    ? null
    : sculptPiece({
        ...base,
        edits: lod === 2 ? [...he.edits, ...he.jaw] : he.edits,
        ...look(tone, colour),
        detail: lod === 0 ? headDetail(l, hres) : [],
      });
  // (One of the two is always there.)
  const skin = flat ?? piece?.mesh;
  if (!skin) return bare;
  // The cup is pale fur at its rim and dark skin in its pit; the back carries the head's paint.
  const cup = mixRgb(c.belly, [0, 0, 0], 0.15);
  const ears = earMesh(
    l,
    spec,
    lod,
    painted
      ? {
          // The crown's coat at the root, the ear's own colour above it.
          back: (p, t) =>
            mixRgb(colour(p, spec.colours.coat), c.tip, 0.9 * smoothstep(0.2, 0.55, t)),
          inside: (_p, deep) => mixRgb(cup, v3.mul(c.tip, 0.6), 0.6 * deep),
        }
      : { back: () => spec.colours.coat, inside: () => spec.colours.coat },
    strip,
  );
  // Fur grows on the skin and the ears, not on the lids or the teeth.
  const furred = ears ? merge([skin, ears]) : skin;
  const lids =
    piece && lod < 2 ? lidMesh(l.eye, lod === 0 ? 0 : 1, piece.field, piece.color, strip) : null;
  const bareParts = [lids, he.teeth].filter((m): m is Mesh => m !== null);
  const local = bareParts.length > 0 ? merge([furred, ...bareParts]) : furred;
  const mesh = rig.head(place(local, { pitch: h.pitch }), lod);
  const tagged = piece ? heroTag(mesh, hero, pitchedSource(piece, h.pitch, [0, 0, 0], skin)) : mesh;
  ctx.part(names.head, tagged, { at: h.atlas, density });
  if (spec.cards !== false) {
    const fur = creatureHeadFur(furred, spec, bare, {
      lod,
      rng: ctx.rng.fork('head-fur'),
      ...(piece ? { field: piece.field } : {}),
      ...spec.fur,
    });
    if (fur)
      ctx.part(names.headFur, rig.pieces(place(fur, { pitch: h.pitch }), 'head', h.atlas), {
        parent: names.head,
        surface: 'cutout',
        ...HAIR_PHYSICS,
      });
  }
  // Lower jaw: its own part under the head, pivoting at the hinge (mouth-open clips rotate it).
  // LOD2: the coarse cell cannot hold a separate thin jaw; it stays in the head.
  if (lod < 2) {
    const jaw = sculptPiece({ ...base, edits: he.jaw, ...look(tone, colour) });
    const [hx, , hz] = jawHinge(l);
    const pivot = v3.sub(headToWorld(h, [hx, 0, hz]), h.atlas);
    const back = v3.mul(pivot, -1);
    const at = place(place(jaw.mesh, { pitch: h.pitch }), { at: back });
    ctx.part(names.jaw, heroTag(rig.rigid(at, 'jaw'), hero, pitchedSource(jaw, h.pitch, back)), {
      at: pivot,
      parent: names.head,
      density,
      connect: { as: 'hinge', to: names.head },
    });
  }
  return bare;
}

/** The eyeballs (LOD0/1), each gazing its own way: the layout's gaze is the left eye's. */
export function emitEyes(ctx: BuildContext, q: HeadParts): void {
  const { b, he, names, rig } = q;
  const { eye } = he.layout;
  const { centre } = eye;
  const ball = eyeball(eye, ctx.lod === 0 ? 0 : 1);
  const g = eye.gaze ?? [centre[0] + 2, 0, centre[2]];
  for (const [name, side] of [
    [names.eyeL, 1],
    [names.eyeR, -1],
  ] as const) {
    const at: Vec3 = [centre[0], centre[1] * side, centre[2]];
    const yaw = dmath.atan2(g[1] * side - at[1], g[0] - at[0]);
    ctx.part(name, rig.rigid(place(place(ball, { yaw }), { pitch: b.head.pitch }), 'head'), {
      at: headToWorld(b.head, at),
      density: 1000,
    });
  }
}

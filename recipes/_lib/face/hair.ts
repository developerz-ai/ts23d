// Hair and beard for the face busts, sculpted against the warped scalp: the head is turned into a
// distance field (mesh-field.ts), a hair mass grows out of it inside a hairline that eases to zero
// thickness (no cap edge), and locks flow over it along hair-lines.ts — overlapping clumps on the
// scalp, a curtain mass under a long fall, beard locks and a moustache. One `hair` part.

import {
  type Field,
  type Mesh,
  merge,
  type SculptEdit,
  sculpt,
  sculptField,
  type Vec3,
} from '@developerz.ai/ts23d';
import { hairMass } from '../bust/hair.ts';
import { clipCap } from './clip.ts';
import { farLocks } from './far-locks.ts';
import { beardBody, farBeardLocks } from './hair-beard.ts';
import { hairCap } from './hair-cap.ts';
import type { HairStyle } from './hair-lines.ts';
import { capLineOf } from './hairline.ts';
import type { FaceHead } from './head.ts';
import { MIDLINE } from './landmarks.ts';
import { keepLarge } from './lod2.ts';
import { meshField } from './mesh-field.ts';
import { quadToMesh, stripUv } from './quad.ts';

export type { HairStyle } from './hair-lines.ts';

interface Scalp {
  readonly field: Field;
  /** The field's largest jump, metres (`MeshField.jump`). */
  readonly jump: number;
  /** Frozen: later builds of the head are handed the same one. */
  readonly box: readonly [Vec3, Vec3];
}

/** The last head measured (its points copied) and what came of it: every LOD of a face warps the
 *  same base to the same bits. */
let last: {
  readonly head: FaceHead;
  readonly neckZ: number;
  readonly p: Float64Array;
  readonly scalp: Scalp;
} | null = null;

/** The head and neck (not the shoulders) as a distance field, and its box. */
export function scalpOf(head: FaceHead): Scalp {
  const { p, q } = head.mesh;
  const neckZ = head.map(MIDLINE.menton)[2] - 0.09 * head.scale;
  const same =
    last !== null &&
    last.head.scale === head.scale &&
    last.neckZ === neckZ &&
    last.head.mesh.q === q &&
    last.p.length === p.length &&
    last.p.every((v, i) => v === p[i]);
  if (!last || !same) last = { head, neckZ, p: p.slice(), scalp: measureScalp(head, neckZ) };
  return last.scalp;
}

/** The scalp of the part of the head above `neckZ`. */
function measureScalp(head: FaceHead, neckZ: number): Scalp {
  const s = head.scale;
  // Cut below the jaw and closed there. Left open, the outside flooded in through the neck: the
  // head was a shell 2 cm thick, up to a third of the hair rooted on its inner face, and long locks
  // of it came out through the throat.
  const skin = clipCap(
    quadToMesh(head.mesh, () => [0.5, 0.5, 0.5], stripUv('plain')),
    [{ at: [0, 0, neckZ], normal: [0, 0, -1] }],
    [0.5, 0.5, 0.5],
  );
  const f = meshField(skin, 0.0045 * s, 4);
  const [lo, hi] = f.bounds;
  return {
    field: f.field,
    jump: f.jump,
    box: Object.freeze([
      Object.freeze([lo[0] - 0.03, lo[1] - 0.03, lo[2]] as const),
      Object.freeze([hi[0] + 0.03, hi[1] + 0.03, hi[2] + 0.03] as const),
    ] as const),
  };
}

/** Scalp lock lines either side of a parting (degrees about the front–back axis; the gap past
 *  +8° is the parting) and each lock's width against the mean: no two neighbours alike. */
const LOCKS: readonly (readonly [number, number])[] = [
  [-72, 1.1],
  [-61, 0.8],
  [-52, 1.05],
  [-41, 0.75],
  [-32, 1.2],
  [-20, 0.9],
  [-10, 1.05],
  [0, 0.8],
  [17, 0.95],
  [27, 1.2],
  [38, 0.8],
  [49, 1.1],
  [58, 0.78],
  [69, 1.05],
];

/** The lock lines' angles (the hair's intended creases follow the same lines). */
export const LOCK_DEGS: readonly number[] = LOCKS.map(([deg]) => deg);

/** Long hair's fall as a solid mass (a curtain down the back, widening over the shoulders): the
 *  volume under the strand cards, and at the far LOD under far-fall.ts, which holds the length: there it ends
 *  at the collar, for below it is inside the clothes. */
function fallMass(head: FaceHead, root: Vec3, lod: number): SculptEdit[] {
  const s = head.scale;
  const occ = head.map(MIDLINE.occiput);
  const nape = head.map(MIDLINE.nape);
  // One broad curtain behind the neck, flat front to back, down to the shoulder line.
  return [
    {
      shape: 'ellipsoid',
      at: [occ[0] + 0.014 * s, 0, nape[2] - (lod < 2 ? 0.045 : 0.01) * s],
      size: [0.026 * s, 0.085 * s, (lod < 2 ? 0.12 : 0.085) * s],
      blend: 0.02 * s,
      color: root,
    },
  ];
}

/** The sculpted mass's tone against the hair's mid colour: close to the cards' own, so the hair
 *  reads as one mass with locks over it (at 0.62 of the root the gaps between cards were dark
 *  holes, and the cards read as chopped straw on a dark cap). */
const SHADE = 0.62;
/** The mass's tone against the hair's root colour under the lock-style cards (LOD0/1). */
const DEEP = 0.55;

/** Metres inside the hairline over which the hair rises to its full thickness. */
const FEATHER = 0.03;
/** How far inside the hairline the meshed cap starts: out to the line itself the scalp is painted
 *  (paint.ts) and the edge locks grow, so no mesh edge is the hairline. */
const CAP_IN = 0.008;

/** Over the top of the head, from `CROWN` metres under the crown up, the locks are straight steps
 *  over a round skull and stand off the cap: it rises `FILL` metres to meet them. Through the slits
 *  between them one looked into a hollow no light reaches, black whatever its colour. */
const CROWN = 0.042;
const FILL = 0.002;

/** The mass's height `d` metres inside the hairline (`hairMass`'s own rise). */
const riseOver = (d: number, thick: number, fade: number): number => {
  const t = Math.min(1, Math.max(0, d / fade));
  return thick * t * t * (3 - 2 * t);
};

/** The locks' own colour (hair-strands.ts gives it to the cards), root to tip averaged. */
export const lockColour = ({ root, tip }: HairStyle): Vec3 => [
  root[0] + (tip[0] - root[0]) * 0.35,
  root[1] + (tip[1] - root[1]) * 0.35,
  root[2] + (tip[2] - root[2]) * 0.35,
];

/** The scalp's paint where it shows for hair (at the hairline, in front of the ears): the locks'
 *  colour in their mean shade, at the far LOD the cap's own tone. (In the root colour, redder than
 *  either, it was an orange patch beside blond and copper hair.) */
export function scalpTone(st: HairStyle, lod: number): Vec3 {
  const [r, g, b] = lockColour(st);
  const k = lod === 2 ? SHADE : LOCKS_SHADE;
  return [r * k, g * k, b * k];
}
const LOCKS_SHADE = 0.72;

export interface HairSculpt {
  readonly mesh: Mesh;
  /** The head with its hair mass (negative inside): what strand cards root on. */
  readonly field: Field;
  readonly box: readonly [Vec3, Vec3];
  /** What the field's jumps add up to, metres: the scalp's own, and the wall the mass ends in at an ear. */
  readonly jump: number;
}

/** The sculpted hair (the cap under the strand cards, the far LOD's whole hair) and its field. */
export function hairSculpt(head: FaceHead, st: HairStyle, lod: number): HairSculpt | null {
  const beard = st.beard === 'full';
  if (st.cut === 'none' && !beard) return null;
  const s = head.scale;
  const { field: scalp, box: head0, jump } = scalpOf(head);
  // Long hair falls past the neck: the box reaches the shoulders.
  const box: readonly [Vec3, Vec3] =
    st.cut === 'long'
      ? [[head0[0][0] - 0.03 * s, head0[0][1] - 0.02 * s, head0[0][2] - 0.1 * s], head0[1]]
      : head0;
  const { tip } = st;
  // The mass is hair in the shade of the locks over it: a gap between cards reads as depth, not
  // as a flat patch of the root colour.
  const mid = lockColour(st);
  const far: Vec3 = [mid[0] * SHADE, mid[1] * SHADE, mid[2] * SHADE];
  // Under the lock-style cards (LOD0/1) the mass is the root colour in shadow: the gaps between
  // locks read as depth. At 0.8 of the mid tone it showed through them as pale flat chips, and
  // its lock relief (toned toward the tip) as light patches. The far LOD keeps the mid tone.
  const root: Vec3 = lod < 2 ? [st.root[0] * DEEP, st.root[1] * DEEP, st.root[2] * DEEP] : far;
  // What the cap (hair-cap.ts) does not cover: the fall and the beard, meshed from a field.
  const loose: SculptEdit[] = [];
  const edits: SculptEdit[] = [];
  // Thicker over the crown than a cap: the volume a head of hair has.
  const thick = (st.cut === 'crest' ? 0.022 : st.cut === 'long' ? 0.012 : 0.011) * s;
  if (st.cut !== 'none') {
    const top: [Vec3, Vec3] = [
      [head.map(MIDLINE.occiput)[0] - 0.05 * s, box[0][1], head.map(MIDLINE.nape)[2]],
      [head.map(MIDLINE.forehead)[0] + 0.03 * s, box[1][1], box[1][2]],
    ];
    edits.push(hairMass(scalp, thick, capLineOf(head, st.cut), top, root, FEATHER * s));
    if (st.cut === 'long') loose.push(...fallMass(head, root, lod));
  }
  if (beard) {
    // (No mass on the cheeks and the jaw: a slab of it showed between the cards there. The skin
    // under the beard is painted hair-dark instead (bust.ts), and the cards root on it.)
    loose.push(...beardBody(head, root, lod < 2 ? tip : mid, lod));
  }
  edits.push(...loose);
  const massField = sculptField([...edits, { field: scalp, bounds: box }], { color: root }).field;
  const fall =
    loose.length === 0
      ? undefined
      : // Drop crumbs (a sliver cut off by the clearance round an ear tip).
        keepLarge(
          sculpt({
            edits: loose,
            // The strand cards carry the strand read at every LOD, so the mass under them is
            // coarse: it only has to hold the volume the cards lie on.
            resolution: [0.0075, beard ? 0.019 : 0.0165, 0.017][lod] ?? 0.017,
            color: root,
            strip: 'plain',
          }),
          0.02,
        );
  const line = capLineOf(head, st.cut);
  const top = head.map(MIDLINE.crown)[2] - CROWN * s;
  const crown = (p: Vec3): number => (lod < 2 ? riseOver(p[2] - top, FILL * s, FEATHER * s) : 0);
  const cap =
    st.cut === 'none'
      ? undefined
      : hairCap(
          head,
          (p) => riseOver(-line(p), thick + crown(p), FEATHER * s),
          (p) => line(p) + CAP_IN * s,
          root,
          lod === 0 ? 1 : 0,
        );
  // (The far beard's points: its coarse cell cannot hold them.)
  const locks = beard && lod === 2 ? farLocks(farBeardLocks(head), root, tip) : undefined;
  const parts = [cap, fall, locks].filter((m): m is Mesh => m !== undefined);
  const mesh = parts.length === 1 && parts[0] ? parts[0] : merge(parts);
  return { mesh, field: massField, box, jump: jump + thick };
}

export function hairMesh(head: FaceHead, st: HairStyle, lod: number): Mesh | null {
  return hairSculpt(head, st, lod)?.mesh ?? null;
}

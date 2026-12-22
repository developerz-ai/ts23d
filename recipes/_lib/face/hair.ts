// Hair and beard for the face busts, sculpted against the warped scalp: the head is turned into a
// distance field (mesh-field.ts), a hair mass grows out of it inside a hairline that eases to zero
// thickness (no cap edge), and locks flow over it along hair-lines.ts — overlapping clumps on the
// scalp, a curtain mass under a long fall, beard locks and a moustache. One `hair` part.

import {
  dmath,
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
import { beardBody } from './hair-beard.ts';
import { hairCap } from './hair-cap.ts';
import type { HairStyle } from './hair-lines.ts';
import type { FaceHead } from './head.ts';
import { LEFT, MIDLINE } from './landmarks.ts';
import { keepLarge } from './lod2.ts';
import { meshField } from './mesh-field.ts';
import { quadToMesh, stripUv } from './quad.ts';
import { segDist } from './relief.ts';

export type { HairStyle } from './hair-lines.ts';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * Math.min(1, Math.max(0, t));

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

/** Hairline (≤ 0 inside): above a line from the forehead to the nape, above the ears at the
 *  sides; a crest keeps a narrow strip. */
export function hairlineOf(head: FaceHead, cut: HairStyle['cut']): Field {
  const s = head.scale;
  const fh = head.map(MIDLINE.forehead);
  const nape = head.map(MIDLINE.nape);
  const occ = head.map(MIDLINE.occiput);
  const earTop = head.map(LEFT.earTop);
  const earBack = head.map(LEFT.earBack);
  const tragion = head.map(LEFT.tragion);
  const euryon = head.map(LEFT.euryon);
  return (p) => {
    const t = (fh[0] - p[0]) / (fh[0] - occ[0]);
    // Not a ruled line: the temples recede (an M), and the edge wanders a few millimetres.
    const out = Math.min(1, Math.abs(p[1]) / (Math.abs(earTop[1]) || 1));
    const temple = 0.014 * s * out * out * Math.max(0, 1 - t * 2.5) * (cut === 'crest' ? 0 : 1);
    const wander = (dmath.sin(p[1] * 140 + 1.3) + dmath.sin(p[1] * 310)) * 0.0022 * s;
    // (The front line a brow's height above the brows: 4 cm lower it sat ON them, the fringe
    // hid the forehead and the eyebrows, and the face read as a mask under a bowl.)
    const line = lerp(fh[2] - 0.01 * s, nape[2] + 0.03 * s, t * t) + temple + wander;
    // Above the ear only behind its front edge: the temples follow the front line.
    const side =
      Math.abs(p[1]) > Math.abs(earTop[1]) * 0.78 &&
      p[0] > earBack[0] - 0.012 * s &&
      p[0] < tragion[0] + 0.004 * s;
    const ears = side ? earTop[2] + 0.006 * s - p[2] : -1;
    const strip = cut === 'crest' ? Math.abs(p[1]) - 0.03 * s : -1;
    // Keep 1.5 cm clear of each ear from its root to its (deformed) tip.
    const tr = p[1] >= 0 ? tragion : [tragion[0], -tragion[1], tragion[2]];
    const tp = head.earTips[p[1] >= 0 ? 0 : 1];
    const ear = 0.015 * s - segDist(p, tr as Vec3, tp);
    // Never outside the skull's own width: the back of a long ear's blade is further than that
    // from the root → tip line, and a lock rooted on it hangs in the air beside the head.
    const wide = Math.abs(p[1]) - Math.abs(euryon[1]) - 0.006 * s;
    return Math.max(line - p[2], ears, strip, ear, wide);
  };
}

/** Beard region (≤ 0 inside): below the cheek line, in front of the ears, round the mouth. */
export function beardlineOf(head: FaceHead): Field {
  const s = head.scale;
  const mouth = head.map(MIDLINE.stomionSup);
  const menton = head.map(MIDLINE.menton);
  const cheek = head.map(LEFT.cheek);
  const tragion = head.map(LEFT.tragion);
  const sub = head.map(MIDLINE.subnasale);
  return (p) => {
    const cheekZ = cheek[2] - 0.006 * s - (p[0] - cheek[0]) * 0.25;
    const hole = dmath.hypot((p[0] - mouth[0]) * 1.3, p[1], (p[2] - mouth[2]) * 2) - 0.022 * s;
    const front = tragion[0] - 0.006 * s - p[0];
    const throat = menton[2] - 0.035 * s - p[2];
    // Never inside the mouth cavity (the skin's field is positive in there too). (Down to the
    // lower lip's base only: reaching the menton it also took the chin, which sits behind the
    // lips' front, and left a bare pale patch between the lip and the beard.)
    const cavity = Math.min(
      mouth[0] - 0.006 * s - p[0],
      0.032 * s - Math.abs(p[1]),
      p[2] - (mouth[2] - 0.011 * s),
      sub[2] - p[2],
    );
    return Math.max(p[2] - cheekZ, front, -hole, throat, cavity);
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
 *  volume under the strand cards, and all that is left of the length at the far LOD. */
function fallMass(head: FaceHead, root: Vec3): SculptEdit[] {
  const s = head.scale;
  const occ = head.map(MIDLINE.occiput);
  const nape = head.map(MIDLINE.nape);
  // One broad curtain behind the neck, flat front to back, down to the shoulder line.
  return [
    {
      shape: 'ellipsoid',
      at: [occ[0] + 0.014 * s, 0, nape[2] - 0.045 * s],
      size: [0.026 * s, 0.085 * s, 0.12 * s],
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

/** The mass's height `d` metres inside the hairline (`hairMass`'s own rise). */
const riseOver = (d: number, thick: number, fade: number): number => {
  const t = Math.min(1, Math.max(0, d / fade));
  return thick * t * t * (3 - 2 * t);
};

export interface HairSculpt {
  readonly mesh: Mesh;
  /** The head with its hair mass (negative inside): what strand cards root on. */
  readonly field: Field;
  readonly box: readonly [Vec3, Vec3];
  /** The field's largest jump, metres: the scalp's own, and the wall the mass ends in at an ear. */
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
  const mid: Vec3 = [
    st.root[0] + (tip[0] - st.root[0]) * 0.35,
    st.root[1] + (tip[1] - st.root[1]) * 0.35,
    st.root[2] + (tip[2] - st.root[2]) * 0.35,
  ];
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
    edits.push(hairMass(scalp, thick, hairlineOf(head, st.cut), top, root, FEATHER * s));
    if (st.cut === 'long') loose.push(...fallMass(head, root));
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
            resolution: [0.0075, 0.0135, 0.017][lod] ?? 0.017,
            color: root,
            strip: 'plain',
          }),
          0.02,
        );
  const line = hairlineOf(head, st.cut);
  const cap =
    st.cut === 'none'
      ? undefined
      : hairCap(
          head,
          (p) => riseOver(-line(p), thick, FEATHER * s),
          (p) => line(p) + CAP_IN * s,
          root,
          lod === 0 ? 1 : 0,
        );
  const parts = [cap, fall].filter((m): m is Mesh => m !== undefined);
  const mesh = parts.length === 1 && parts[0] ? parts[0] : merge(parts);
  return { mesh, field: massField, box, jump: jump + thick };
}

export function hairMesh(head: FaceHead, st: HairStyle, lod: number): Mesh | null {
  return hairSculpt(head, st, lod)?.mesh ?? null;
}

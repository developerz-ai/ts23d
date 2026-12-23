// Strand cards over the sculpted hair of a face bust: the sculpt (hair.ts) is the cap and the far
// LOD, the cards carry the strand read, the soft hairline and the broken outline. One style per
// cut, written against the warped head so every race gets it in the right place: base clumps
// lying on the cap, swept locks away from a side parting, lifted crown locks, short wisps rooted
// along the hairline (they cover the cap's edge, so no bare band shows under it), flyaways; long
// hair adds falls over the shoulders, a crest stands, a beard hangs.

import {
  type CardLayer,
  dmath,
  type Field,
  sculptField,
  slopeWithJump,
  type Vec3,
} from '@developerz.ai/ts23d';
import { type HairSculpt, lockColour } from './hair.ts';
import { beardBody, beardLayers, moustacheOf } from './hair-beard.ts';
import type { CardHairStyle } from './hair-cards.ts';
import type { HairStyle } from './hair-lines.ts';
import { scalpLayers } from './hair-scalp.ts';
import { belowTheFace } from './hair-stray.ts';
import { beardlineOf, capLineOf, hairlineOf, sideburnOf } from './hairline.ts';
import type { FaceHead } from './head.ts';
import { LEFT, MIDLINE } from './landmarks.ts';
import { combedDown } from './sideburn.ts';

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** The parting sits on the head's left, this far out × the scale; hair leaves it sideways, then
 *  sweeps back and down. */
export const PARTING = 0.022;
/** The card style for `cardHair`: roots on the sculpted hair `h`, falls round `collide` (the
 *  whole bust) and is cut to end above `floor` (what the bust stands on, z in the head's frame);
 *  null when the head is bald and beardless. */
export function faceCardStyle(
  head: FaceHead,
  st: HairStyle,
  h: HairSculpt,
  collide: Field,
  floor: number,
): CardHairStyle | null {
  const beard = st.beard === 'full';
  if (st.cut === 'none' && !beard) return null;
  const s = head.scale;
  const fh = head.map(MIDLINE.forehead);
  const occ = head.map(MIDLINE.occiput);
  const earTop = head.map(LEFT.earTop);
  const sub = head.map(MIDLINE.subnasale);
  const mouth = head.map(MIDLINE.stomionSup);
  const [capline, hairline] =
    st.cut === 'none'
      ? [(): number => 1, (): number => 1]
      : [capLineOf(head, st.cut), hairlineOf(head, st)];
  const burn = st.cut === 'short' || st.cut === 'long' ? sideburnOf(head, beard) : undefined;
  const beardline = beard ? beardlineOf(head) : (): number => 1;
  const tache = beard ? moustacheOf(head) : (): number => 1;
  const cheek = head.map(LEFT.cheek);
  // Beard cards root just below the cheek line (none may stray up over the lower lid) and all
  // over the beard's hanging body, down to its tip: no bare sculpt shows under them.
  const body = beard
    ? sculptField(beardBody(head, st.root, st.tip, 0), { color: st.root }).field
    : (): number => 1;
  const beardRoots: Field = (p) =>
    Math.min(Math.max(beardline(p), p[2] - (cheek[2] - 0.01 * s)), body(p) - 0.004 * s);
  const part = PARTING * s;
  const long = st.cut === 'long';
  const front0 = head.map(MIDLINE.glabella)[0] - 0.06 * s;
  const onBeard = (p: Vec3): boolean =>
    beardline(p) < 0.004 * s || body(p) < 0.006 * s || tache(p) < 0.004 * s;
  const face = belowTheFace(head);
  // Ahead of here the skin beside the hairline is the face's: the temple and in front of the ear.
  const temple = head.map(LEFT.tragion)[0] - 0.004 * s;
  const comb = (p: Vec3, n: Vec3): Vec3 => {
    if (onBeard(p)) {
      // Moustache out and down from under the nose; the beard straight down, a little forward.
      const lip = p[2] > mouth[2] && p[2] < sub[2] + 0.004 * s;
      return lip ? [0.25, Math.sign(p[1]) * 0.45, -0.85] : [0.22, Math.sign(p[1]) * 0.12, -1];
    }
    // A crest lies back along its ridge, rising a little: bristles, not a fan.
    if (st.cut === 'crest') return [-0.85, 0, 0.45];
    const t = clamp01((fh[0] - p[0]) / (fh[0] - occ[0]));
    const side = Math.abs(n[1]);
    const away = p[1] - part;
    const top = clamp01(n[2]) * clamp01(1 - Math.abs(away) / (0.05 * s));
    // Long hair above and in front of an ear's root is drawn back hard, not down: it passes
    // behind the ear, which stays in view (an elf's must at every LOD).
    const ear = long
      ? clamp01(1 - dmath.hypot(p[0] - earTop[0], p[2] - earTop[2] - 0.03 * s) / (0.065 * s))
      : 0;
    return [
      -(long ? 1.1 - 0.35 * t : 0.95 - 0.35 * t) * (1 - 0.6 * top) - 0.7 * ear,
      // Long hair is combed back off the parting; a short cut is pushed to the side.
      // (Easing through the parting itself, where hair falls to neither side: a hard switch
      // left a bare stripe two fingers wide down the crown.)
      (away / dmath.hypot(away, 0.007 * s)) * (0.12 * (1 - t) + (long ? 0.22 : 0.4) * top),
      // Up off the forehead first (the cap's front edge faces forward: a comb with no rise
      // there would lay the fringe down over the eyes), then back and down.
      0.3 * clamp01(1 - 3.5 * t) - 0.1 - 0.8 * t - (long ? 0.55 : 0.35) * side * (1 - 0.5 * ear),
    ];
  };
  const warm: Vec3 = [1.1, 1.02, 0.88];
  const layers: CardLayer[] = [];
  if (st.cut === 'short' || st.cut === 'long') {
    // Top locks longer than the sides and back. A long cut's scalp cards are shingles like a
    // short cut's, not planks (a card longer than the skull's curve can follow stands off it and
    // the crown reads as thatch): its length is the fall's.
    const length = (p: Vec3): number => {
      const up = clamp01((p[2] - (earTop[2] + 0.01 * s)) / (0.05 * s));
      return (long ? 0.055 + 0.05 * up : 0.045 + 0.055 * up) * s;
    };
    // A long cut is drawn back clear of the ears (an elf's must show): no long card roots within
    // 4 cm of an ear, root to tip; only the short base clumps grow there.
    const tragion = head.map(LEFT.tragion);
    const nearEar = (p: Vec3, r = 0.04): number => {
      const side = p[1] >= 0 ? 1 : -1;
      const a: Vec3 = [tragion[0], side * Math.abs(tragion[1]), tragion[2]];
      const b = head.earTips[side > 0 ? 0 : 1];
      const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1;
      const k = clamp01(
        ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2,
      );
      return (
        r * s -
        dmath.hypot(p[0] - a[0] - ab[0] * k, p[1] - a[1] - ab[1] * k, p[2] - a[2] - ab[2] * k)
      );
    };
    // 1 over the forehead and the temples, 0 from the ears back.
    const front = (p: Vec3): number => clamp01((p[0] - tragion[0]) / (0.02 * s));
    const grown: Field = long ? (p) => Math.max(capline(p), nearEar(p)) : capline;
    // (The long top locks keep 7 cm off an ear: combed down onto it, one was pushed out by the
    // collision and stood straight out of the temple past the silhouette.)
    const crown: Field = (p) => Math.max(grown(p), earTop[2] + 0.035 * s - p[2], nearEar(p, 0.07));
    layers.push(
      ...scalpLayers({
        hairline: capline,
        grown,
        crown,
        front,
        length,
        s,
        long,
        tint: warm,
        ...(burn ? { burn } : {}),
      }),
    );
    if (long) {
      // The fall: long locks from the sides and back, draped over the shoulders.
      // Rooted behind the ears only: a fall from the temples would hang in front of the face.
      const earBack = head.map(LEFT.earBack);
      const low: Field = (p) =>
        Math.max(grown(p), p[2] - (earTop[2] + 0.045 * s), p[0] - (earBack[0] + 0.004 * s));
      layers.push({
        name: 'hair_fall',
        kind: 'hair',
        region: low,
        density: 2400,
        // (Down to the shoulder blades and no further: below them the bust turns under.)
        length: (p) => Math.min(0.21 * s, Math.max(0.05 * s, p[2] - floor - 0.13 * s)),
        width: 0.026 * s,
        lift: 0.04,
        bend: 0.9,
        droop: 0.55,
        roll: 0.1,
        fold: 0.4,
        clump: 3,
        tone: [0.78, 1.08],
        tint: warm,
        // (Not pressed harder: a fall hugging the neck slid forward along the jaw to the mouth.)
        hug: 0.7,
        fly: 0,
      });
      // Locks lying down the curtain mass itself (fallMass): rooted on its surface below the
      // nape, so the slab under the fall reads as hair, not as a smooth plate behind the ear.
      const occ0 = head.map(MIDLINE.occiput);
      const nape = head.map(MIDLINE.nape);
      const c: Vec3 = [occ0[0] + 0.014 * s, 0, nape[2] - 0.045 * s];
      const curtain: Field = (p) =>
        Math.max(
          dmath.hypot((p[0] - c[0]) / 0.034, p[1] / 0.093, (p[2] - c[2]) / 0.128) / s - 1,
          p[2] - nape[2],
          // (Its top only: lower down the mass is inside the clothes, and locks rooted there were
          // pushed out through them in a crumpled heap.)
          nape[2] - 0.07 * s - p[2],
        );
      layers.push({
        name: 'hair_curtain',
        kind: 'hair',
        region: curtain,
        density: 5200,
        length: 0.1 * s,
        width: 0.022 * s,
        lift: 0.03,
        bend: 0.9,
        droop: 0.6,
        roll: 0.1,
        clump: 3,
        tone: [0.72, 1.05],
        tint: warm,
        hug: 1,
        fly: 0,
      });
    }
  }
  if (st.cut === 'crest')
    layers.push(
      {
        name: 'crest',
        kind: 'beard',
        region: hairline,
        density: 16000,
        length: 0.04 * s,
        width: 0.012 * s,
        lift: 0.35,
        bend: 0.4,
        droop: 0.05,
        roll: 0.5,
        clump: 3,
        fold: 0.4,
        tone: [0.6, 1.25],
        hug: 0.3,
      },
      {
        name: 'crest_fly',
        kind: 'wisp',
        region: hairline,
        density: 3000,
        length: 0.03 * s,
        width: 0.01 * s,
        lift: 0.5,
        bend: 0.4,
        roll: 0.7,
        fold: 0,
        tone: [0.85, 1.35],
        hug: 0.2,
      },
    );
  if (beard) layers.push(...beardLayers(head, beardRoots, beardline, warm));
  return {
    field: h.field,
    bounds: h.box,
    cell: 0.004 * s,
    lipschitz: slopeWithJump(h.jump, 0.004 * s),
    comb: burn ? combedDown(comb, capline, burn, s) : comb,
    collide,
    color: lockColour(st),
    layers,
    // The lock style (D461): narrow clumped locks over the base layer's dark mass cards.
    locks: {},
    pointed: true,
    // (Behind the front hairline, where no other lock covers the cap.)
    ...(burn ? { bare: (p) => front0 - p[0] } : {}),
    ...(long ? { segments: 6 } : {}),
    // Hair off the scalp keeps to the head. A long lock can reach the throat, where only a beard
    // belongs, and down a bust's back the air under its foot; any lock can end up across the bare
    // temple, or stand off the head as one loose thread, and one is enough to spoil a face.
    stray: (p, root) => {
      if (onBeard(root) || beardline(root) < 0.012 * s) return false;
      if (p[2] < floor || (long && face(p))) return true;
      if (p[0] > temple && hairline(p) > 0.006 * s) return true;
      return Math.min(h.field(p), collide(p)) > (long ? 0.022 : 0.012) * s;
    },
  };
}

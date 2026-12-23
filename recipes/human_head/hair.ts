// Human hair and beard as sculpted locks: a swept-back hair mass inside a rounded hairline with
// clumps flowing front → crown → nape and grooves between them, a lifted front lock; a clipped
// beard mass along the jaw with downward locks and a drooping moustache of two locks.
// Card hair (`hairBaseEdits` + `humanCardHair`): the masses, painted hair colour, are the scalp
// layer; strand cards root on the skull (`bustScalp`) inside a landmark hairline and lie in four
// layers (dark base clumps flat on the cap, swept mid locks from a left side parting round a crown
// whorl, a few long top locks for volume, flyaways), then the beard and moustache.

import { dmath, type Field, type SculptEdit, sculptField, type Vec3 } from '@developerz.ai/ts23d';
import type { BustRecipe } from '../_lib/bust/bust.ts';
import { flowLocks, hairMass, lock, mix } from '../_lib/bust/hair.ts';
import { C, H, L, SK, TORSO } from '../_lib/bust/human/spec.ts';
import { type Surface, spline, surface, type V } from '../_lib/bust/kit.ts';
import { torsoEdits } from '../_lib/bust/torso.ts';
import {
  bustHairFields,
  type CardHairStyle,
  hugStyle,
  skullHairline,
  skullSideburn,
} from '../_lib/face/hair-cards.ts';
import { gathered, scalpLayers } from '../_lib/face/hair-scalp.ts';
import { combedDown, withSideburn } from '../_lib/face/sideburn.ts';

/** The torso (neck, trapezius) the hair and beard must stop short of. */
const neck: Field = sculptField(torsoEdits(L, TORSO), { color: C.skin, mirror: 'y' }).field;

/** Where the hair grows on the skull: trichion 4.6 cm above the glabella, receding temples, the
 *  nape line 2.4 cm above the nape landmark, 7 mm of skin round each ear. */
const scalpLine: Field = skullHairline(SK, {
  front: 0.046,
  nape: 0.024,
  ear: 0.007,
  temple: 0.012,
});

/** The combed hair's line: the skull's, and 12 mm short of the neck and trapezius so the nape edge
 *  never folds into them. */
const combed: Field = (p) => Math.max(scalpLine(p), 0.012 - neck(p));
const burn = skullSideburn(SK, 0.007, 0.022);
/** Hairline: the combed hair's, and down in front of the ears. */
export const hairline: Field = withSideburn(combed, burn, 1);

/** The cap sits 8 mm inside the combed hair's line: its edge is under the hairline cards. */
const capline: Field = (p) => combed(p) + 0.008;

export const beardline: Field = (p) => {
  // The beard: below the cheek line, in front of the ears, outside a mouth hole.
  const cheek = L.mz + 0.3 * H - (p[0] - L.gx) * 0.3;
  const mouth = dmath.hypot((p[0] - L.mouth[0]) * 1.2, p[1], (p[2] - L.mouth[2]) * 2.2) - 0.11 * H;
  // Under the jaw the beard thins out 12 mm short of the neck, so it never folds into the throat.
  // The sideburn stops 1.5 cm in front of the ear root, so the beard never runs into the ear.
  return Math.max(p[2] - cheek, L.back + 0.54 * H - p[0], -mouth, 0.012 - neck(p));
};

const box: [V, V] = [
  [L.back - 0.05, -0.12, L.mz - 0.06 * H],
  [L.gx + 0.06, 0.12, L.crown + 0.04],
];

export function hairEdits(scalp: Field, lod: number): SculptEdit[] {
  // A 6 mm colour blend: the cap's edge on the skin is soft, not a stair-stepped line.
  const mass = { ...hairMass(scalp, 0.008, capline, box, C.hairRoot, 0.045), blend: 0.006 };
  const beard = hairMass(scalp, 0.006, beardline, box, C.hairRoot, 0.015);
  const out: SculptEdit[] = [mass, beard];
  if (lod === 2) return out;
  const hair: Surface = surface(
    sculptField([mass, beard, { field: scalp, bounds: box }], { color: C.hairRoot }).field,
  );
  out.push(...flowLocks(hair, hairLines(), 0.0068, { root: C.hairRoot, tip: C.hairTip }));
  // Beard locks down the jaw, and the moustache.
  out.push(...flowLocks(hair, beardLines(), 0.0045, { root: C.hairRoot, tip: C.hairTip }));
  out.push(...lock(moustache(), 0.0075, 0.0025, C.hairRoot, C.hairTip));
  return out;
}

/** Swept-back lock lines from the hairline over the crown to the nape (left half, mirrored). */
export function hairLines(): V[][] {
  const lines: V[][] = [];
  for (let i = 0; i < 5; i++) {
    const y = 0.007 + i * 0.0135;
    lines.push(
      spline(
        [
          [L.gx + 0.0, y * 0.9, L.mz + 0.88 * H],
          [L.gx - 0.25 * H, y * 1.1, L.crown + 0.01],
          [L.back + 0.12 * H, y * 1.25, L.mz + 0.8 * H],
          [L.back + 0.04 * H, y * 1.3, L.mz + 0.5 * H],
        ],
        8,
      ),
    );
  }
  return lines;
}

/** Beard lock lines down the jaw (left half, mirrored). */
export function beardLines(): V[][] {
  const lines: V[][] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 4) * 70;
    const t = (a * Math.PI) / 180;
    const c: V = [
      L.mouth[0] - 0.12 * H * (1 - dmath.cos(t)),
      0.12 * H * dmath.sin(t) + 0.004,
      L.mouth[2] - 0.06 * H,
    ];
    lines.push(
      spline(
        [c, [c[0] - 0.01, c[1] * 1.05, L.mz + 0.08 * H], [c[0] - 0.03, c[1] * 1.05, L.mz - 0.01]],
        6,
      ),
    );
  }
  return lines;
}

/** The drooping moustache lock (left half, mirrored). */
export function moustache(): V[] {
  return spline(
    [
      [L.subnasale[0] - 0.005, 0.004, L.subnasale[2] - 0.006],
      [L.mouth[0] + 0.004, 0.022, L.mouth[2] + 0.004],
      [L.mouth[0] - 0.01, 0.034, L.mouth[2] - 0.016],
    ],
    8,
  );
}

/** The base layer under card hair: the hair and beard masses alone. LOD1 and LOD2 grow them
 *  into the hair shell (D585): as thick as LOD0's locks stand off the skull (their median is
 *  6–9 mm on top and at the sides, 11–17 mm at the back; the beard 8–11 mm), so the few cards
 *  left there lie on a mass in the hair's colour (the scalp paint) instead of standing off a
 *  bald skull. */
export const hairBaseEdits = (scalp: Field, lod: number): SculptEdit[] =>
  lod === 0 ? hairEdits(scalp, 2) : shellEdits(scalp, lod === 2 ? FAR_TONE : C.hairRoot);

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** 0 over the front half of the skull, 1 at the occiput. */
const backOf = (p: Vec3): number =>
  clamp01(((SK.glabella[0] - p[0]) / (SK.glabella[0] - SK.occiput[0])) * 2 - 1);

/** The shell where no card covers it: the tone the locks have together. */
export const FAR_TONE = mix(C.hairRoot, C.hairTip, 0.12);

function shellEdits(scalp: Field, tone: V): SculptEdit[] {
  const thick = (p: Vec3): number => 0.011 + 0.006 * backOf(p);
  return [
    { ...hairMass(scalp, thick, capline, box, tone, 0.03), blend: 0.006 },
    hairMass(scalp, 0.009, beardline, box, mix(tone, [0, 0, 0], 0.2), 0.015),
  ];
}

/** Distance to the moustache line (both sides) minus its half-width: negative on the lip. */
const MOUSTACHE = moustache();
const moustacheline: Field = (p) =>
  Math.min(...MOUSTACHE.map((q) => dmath.hypot(p[0] - q[0], Math.abs(p[1]) - q[1], p[2] - q[2]))) -
  0.009;

/** The lips and the line between them (≤ 0), where no hair may lie. */
const lips: Field = (p) =>
  Math.max(dmath.hypot(p[1] / 0.021, (p[2] - L.mouth[2]) / 0.0095) - 1, L.mouth[0] - 0.03 - p[0]);

/** The parting's y (the man's left) and the crown whorl the back hair turns round. */
const PART = 0.03;
const WHORL: Vec3 = [SK.occiput[0] + 0.045, -0.012, SK.crown[2] - 0.012];

/** Swept back from the hairline, away from a side parting, turning round the crown whorl and
 *  falling at the nape and sides; beard downward, moustache out and down. */
export const comb = (p: Vec3, n: Vec3): Vec3 => {
  if (moustacheline(p) < 0.004) return [0.2, Math.sign(p[1]) * 0.8, -0.6];
  if (beardline(p) < 0.004) return [0.25, Math.sign(p[1]) * 0.15, -1];
  const t = clamp01((SK.glabella[0] - p[0]) / (SK.glabella[0] - SK.occiput[0]));
  const side = Math.abs(n[1]);
  // Side parting: hair leaves the part line sideways, then sweeps back and down.
  const away = p[1] - PART;
  const top = clamp01(n[2]) * clamp01(1 - Math.abs(away) / 0.05);
  const base: Vec3 = [
    -(0.95 - 0.35 * t) * (1 - 0.6 * top),
    // (Easing through the parting, where hair falls to neither side: a hard switch, and as far
    // sideways as back, left the crown bare between the two.)
    (away / dmath.hypot(away, 0.007)) * (0.12 * (1 - t) + 0.4 * top),
    -0.1 - 0.8 * t - 0.35 * side,
  ];
  // Crown whorl: a clockwise swirl about the normal within ~4 cm of it.
  const r: Vec3 = [p[0] - WHORL[0], p[1] - WHORL[1], p[2] - WHORL[2]];
  const w = dmath.pow(Math.max(0, 1 - dmath.hypot(r[0], r[1], r[2]) / 0.04), 2);
  const swirl: Vec3 = [
    n[1] * r[2] - n[2] * r[1],
    n[2] * r[0] - n[0] * r[2],
    n[0] * r[1] - n[1] * r[0],
  ];
  const sl = dmath.hypot(swirl[0], swirl[1], swirl[2]) || 1;
  const k = (w * 1.5) / sl;
  return [
    base[0] * (1 - w) + swirl[0] * k,
    base[1] * (1 - w) + swirl[1] * k,
    base[2] * (1 - w) + swirl[2] * k,
  ];
};

/** Top locks are long, sides and back short (a swept-back cut, 5–11 cm). */
const length = (p: Vec3): number => {
  const up = clamp01((p[2] - (SK.euryon[2] - 0.01)) / 0.05);
  return 0.05 + 0.06 * up;
};

/** The front third of the scalp (≤ 0): no lock from further up lies over it, so it takes more of its
 *  own, or the cap shows between them as bare scalp. */
const ahead: Field = (p) => SK.glabella[0] - 0.07 - p[0];
/** There, and along the parting: the roots that are seen. */
const bare: Field = (p) =>
  Math.min(ahead(p), Math.max(Math.abs(p[1] - PART) - 0.015, SK.euryon[2] + 0.02 - p[2]));

/** Card hairstyle for `cardHair` (recipes/_lib/face/hair-cards.ts) on the human bust `b` at
 *  `lod`. LOD1 (D586): the locks lie on the shell (`hugStyle`: flat, three segments to bend round
 *  the skull), more of them for the ones it drops. The far LOD has no cards: the shell and the
 *  paint carry its hair and beard (a few wide cards stood off it as wire). */
export function humanCardHair(b: BustRecipe, lod: number): CardHairStyle {
  const style = nearHair(b, lod);
  if (lod === 0)
    return {
      ...style,
      bare,
      layers: style.layers.flatMap((l) => {
        if (l.name !== 'hair_base' && l.name !== 'hair_mid') return [l];
        // (Flat: a folded lock has no point at its root, and here the roots are seen.)
        const [front, rest] = gathered(l, ahead, 2.2, 1);
        return [{ ...front, fold: 0 }, rest];
      }),
    };
  // (No moustache: at this width all but one of its cards cross the lips, and that one was a scribble
  // beside the nose. The painted lip and the beard's mass carry it.)
  const keep = ['hair_base', 'hair_mid', 'hair_top', 'beard'];
  const locks = hugStyle(style, { keep, density: 2.8, segments: 6 });
  // (The hairline's locks alone cover the first two centimetres: seventeen left them bare.)
  const edge = hugStyle(style, { keep: ['hair_edge'], density: 2.8, width: 1.3, length: 1.4 });
  const sides = hugStyle(style, { keep: ['hair_burn'], density: 1.2, length: 1.4 });
  const layers = locks.layers.flatMap((l) =>
    l.name === 'hair_base' ? gathered(l, ahead, 4, 0.95) : [l],
  );
  return {
    ...locks,
    bare,
    laid: { where: (p) => SK.euryon[2] - p[2], top: 0.0065 },
    layers: [...layers, ...edge.layers, ...sides.layers],
  };
}

function nearHair(b: BustRecipe, lod: number): CardHairStyle {
  // Roots on the finished head (cap, beard mass and all), falling round it.
  const { skin } = bustHairFields(b, lod);
  const warm: Vec3 = [1.08, 1.0, 0.86];
  const [front, back] = [SK.tragion[0] + 0.02, SK.tragion[0]];
  // (LOD1's cards are twice as wide and bend in half as many places: their chords stand higher.)
  const off = lod === 0 ? 0.012 : 0.0145;
  return {
    field: skin,
    bounds: box,
    cell: 0.004,
    comb: combedDown(comb, combed, burn, 1),
    collide: skin,
    color: mix(C.hairRoot, C.hairTip, 0.3),
    pointed: true,
    // Off the head, across the bare temple, or a moustache lock over the lips: one such thread is
    // all the eye sees.
    stray: (p, root) =>
      hairline(root) < 0.004
        ? skin(p) > off || (p[0] > back && hairline(p) > 0.006 && beardline(p) > 0.004)
        : lips(p) < 0,
    layers: [
      ...scalpLayers({
        hairline: combed,
        burn,
        crown: (p) => Math.max(combed(p), SK.euryon[2] + 0.015 - p[2]),
        front: (p) => clamp01((p[0] - back) / (front - back)),
        length,
        s: 1,
        tint: warm,
      }),
      {
        name: 'beard',
        kind: 'beard',
        region: beardline,
        density: 22000,
        length: 0.022,
        width: 0.009,
        lift: 0.35,
        bend: 0.6,
        droop: 0.4,
        clump: 3,
        fold: 0,
      },
      {
        name: 'moustache',
        kind: 'beard',
        region: moustacheline,
        density: 26000,
        length: 0.026,
        width: 0.008,
        lift: 0.2,
        bend: 0.5,
        droop: 0.5,
        fold: 0,
      },
    ],
  };
}

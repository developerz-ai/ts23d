// The brown bear's coat, lock by lock (the spec turns the creature kind's own cards off: its
// even 1 800 cards per m² spent 54 000 triangles on this much skin and still left the flanks
// bare). Three body layers — a short dense undercoat everywhere above the paws, clumped guard
// hair whose length follows the real coat (long on the back, breeches, belly fringe and the back
// of the forelegs, short down the legs), and the hump: a mane of long locks standing off the
// withers — and two head layers (short face fur with bare nose, lips and eye rims; a cheek ruff
// and fuzzy round ears). LOD1 grows a fifth of the cards, 1.25× wider; LOD2 pointed
// locks (far-locks.ts) round the whole outline so it keeps its shag.

import {
  CREATURE_MATERIALS,
  type CreatureInfo,
  defineMaterial,
  dmath,
  headComb,
  hex,
  isBareSkin,
  type Lod,
  onEar,
  strandCells,
  type Vec3,
} from '@developerz.ai/ts23d';
import { farOutline } from '../_lib/creature/far-locks.ts';
import { fitted } from '../_lib/creature/wild-coat.ts';
import { earFur } from '../_lib/creature/wild-ears.ts';
import { legHair } from '../_lib/creature/wild-legs.ts';
import { grizzle, mix, noise3, smooth } from '../_lib/creature/wild-paint.ts';
import type { GroomLayer } from '../_lib/creature/wild-parts.ts';

// The cutout strand atlas every card maps into (the kind registers it only when it grows cards).
defineMaterial(CREATURE_MATERIALS.fur_clumps);

/** The shoulder hump on the topline (the spec's `build.topline` point and the mane's centre):
 *  `at` 0 = croup → 1 = withers, `rise` ÷ shoulder height. */
export const HUMP = { at: 0.86, rise: 0.045 } as const;

/** The brown hairs among the black of the legs. */
const LEG_BROWN = hex('#5e4027');

const dist = (p: Vec3, q: Vec3): number =>
  dmath.hypot(p[0] - q[0], Math.abs(p[1]) - Math.abs(q[1]), p[2] - q[2]);

export function bearGroom(
  info: CreatureInfo,
  lod: Lod,
): {
  body: GroomLayer[];
  head: GroomLayer[];
  comb: (p: Vec3) => Vec3;
  box: { y: number; z: number };
} {
  const b = info.bones;
  const H = b.height;
  // Every LOD0/1 layer maps the `fur` cells (pale toward the tip: a brown bear's grizzle). The
  // `guard` cells are agouti, dark-tipped (tip ≈ 0.45 of the coat): over this brown coat each lock
  // ended in a near-black dash, and the flank and hump read as a hide stippled with dashes (D481).
  // Only the far locks keep them: at LOD2 a darker fringe is the coat's value, not a mark.
  const fur = strandCells('fur_clumps', 'fur');
  const guard = strandCells('fur_clumps', 'guard');
  const withers = b.spine[b.spine.length - 1] ?? [0.65, 0, H];
  const fore = b.legs.find((l) => l.name === 'fore');
  const hind = b.legs.find((l) => l.name === 'hind');
  const elbow = fore?.joints[1] ?? [0.6, 0.2, 0.47];
  const hip = hind?.joints[0] ?? [-0.53, 0.19, 0.85];
  // Hump centre: the top of the hump mass the spec raises on the topline (`build.topline`).
  const croup = b.spine[1] ?? [-0.5, 0, H];
  const hump: Vec3 = [
    croup[0] + HUMP.at * (withers[0] - croup[0]),
    0,
    withers[2] + (HUMP.rise - 0.03) * H,
  ];
  const onHump = (p: Vec3): number => Math.max(0, 1 - dmath.pow(dist(p, hump) / (H * 0.3), 2));
  const breeches = (p: Vec3): number =>
    Math.max(0, 1 - dmath.pow(dist(p, [hip[0] - 0.2, hip[1], hip[2] - 0.25]) / (H * 0.3), 2));
  // Behind the forearm, elbow → wrist: the feathering a bear's foreleg carries.
  const feather = (p: Vec3): number =>
    Math.max(0, 1 - dmath.pow(dist(p, [elbow[0] - 0.1, elbow[1], elbow[2] - 0.12]) / (H * 0.2), 2));
  // Close fur from the wrists and heels down, its edge wandering; none on the soles.
  const hair = legHair(
    b.legs.map((l) => l.joints),
    { height: H, radius: b.limbR, edge: [0.08, 0.42] },
    37,
  );
  const leg = hair.rise;
  const sole = (p: Vec3): number => smooth(H * 0.02, H * 0.05, p[2]);
  // The legs' near-black hair has brown hairs in it, or their close cards melt into the hide.
  const [fine, coarse] = [grizzle(0.2), grizzle(0.6, 41)];
  const brown = (p: Vec3): number =>
    smooth(0.5, 0.8, noise3(p[0] * 210, p[1] * 210, p[2] * 210, 47));
  const grain = (p: Vec3, skin: Vec3): Vec3 =>
    mix(mix(coarse(p, skin), LEG_BROWN, 0.5 * brown(p)), fine(p, skin), leg(p));
  const under = (n: Vec3): number => smooth(-0.25, -0.7, n[2]);
  const guardLength = (p: Vec3, n: Vec3): number => {
    const back = 0.075 + 0.055 * smooth(0.3, 0.85, n[2]);
    const long = Math.max(
      back,
      0.15 * onHump(p),
      0.13 * breeches(p),
      0.11 * feather(p),
      0.12 * under(n) * smooth(H * 0.38, H * 0.48, p[2]),
    );
    // Shorter on the body's widest faces: the coat lies flat down the sides of a bear.
    const side = 1 - 0.45 * smooth(0.75, 0.95, Math.abs(n[1]));
    return (0.034 + Math.max((long - 0.034) * leg(p), 0.045 * hair.feather(p))) * side;
  };
  // The dossier's envelope: 0.71 m wide, 1.30 m to the top of the hump (±5 % is the gate's, not
  // the coat's to spend): no lock past 0.36 m off the midline or above 1.335 m.
  const box = { y: 0.36, z: 1.335 };
  const outline = farOutline({ height: H, shoulder: fore?.joints[0]?.[0] ?? 0.6, hip: hip[0] });
  const k = lod === 0 ? 1 : 0.2;
  const wide = lod === 0 ? 1 : 1.25;
  // Of the face LOD1 keeps more: it is what one looks at, and it was bare clay.
  const face = lod === 0 ? 1 : 0.36;
  if (lod === 2)
    return {
      body: [
        {
          name: 'far',
          density: (p, n) =>
            330 *
            Math.max(
              outline(p, n),
              onHump(p) * 1.2 * smooth(0.1, 0.5, n[2]),
              breeches(p) * 0.6,
              hair.feather(p) * 0.6,
            ),
          length: (p) => 0.12 + 0.03 * onHump(p),
          width: 0.055,
          lift: 0.3,
          bend: 0.5,
          droop: 0.12,
          roll: 0.4,
          cells: guard,
          tone: [0.78, 0.94],
          sink: 0.006,
          segments: 1,
          pointed: true,
        },
      ],
      head: [],
      comb: () => [-1, 0, -0.15],
      box,
    };
  const body: GroomLayer[] = [
    {
      name: 'undercoat',
      color: grain,
      // (Closer on the feet, where the hair is shortest.)
      density: (p) =>
        3700 * (lod === 0 ? 1 : 0.17) * sole(p) * (1 + 0.35 * smooth(H * 0.2, H * 0.1, p[2])),
      length: (p) => 0.026 + 0.022 * leg(p),
      // Many narrow ones in the skin's own brown, one quad each: a third as many of twice the width, pale at
      // their tips, stood on the smooth hide in tufts, like planted grass.
      width: lod === 0 ? 0.016 : 0.024,
      lift: 0.3,
      bend: 0.6,
      droop: 0.03,
      roll: 0.3,
      cells: fur,
      tone: [0.86, 1.14],
      sink: 0.002,
      segments: 1,
    },
    {
      name: 'guard',
      color: grizzle(0.25, 7),
      density: (p, n) =>
        400 *
        k *
        sole(p) *
        (0.25 + 0.75 * leg(p)) *
        (0.8 + 1.4 * Math.max(breeches(p), feather(p), under(n) * 0.8)),
      length: guardLength,
      width: 0.038,
      // Lying back along the body: stood off at 0.3 the topline bristled in profile.
      lift: 0.25,
      bend: 0.6,
      droop: 0.14,
      roll: 0.8,
      clump: 4,
      fold: lod === 0 ? 0.6 : 0,
      cells: fur,
      tone: [0.95, 1.28],
      sink: 0.003,
      segments: 2,
    },
    {
      // The hump: long locks standing off the shoulders, pale-tipped (the "grizzle").
      name: 'hump',
      density: (p, n) => 900 * k * smooth(0.15, 0.6, onHump(p)) * smooth(0.25, 0.6, n[2]),
      length: (p) => 0.08 + 0.05 * onHump(p),
      width: 0.034,
      // A mound that lies back over the shoulders: stood any straighter the locks read as quills.
      lift: 0.36,
      bend: 0.75,
      droop: 0.2,
      roll: 0.7,
      clump: 5,
      fold: lod === 0 ? 0.6 : 0,
      cells: fur,
      tone: [0.9, 1.45],
      sink: 0.004,
      segments: lod === 0 ? 3 : 2,
    },
  ];
  // Head-local: +X to the nose, origin at the atlas.
  const l = info.head;
  const bare = (p: Vec3): boolean => isBareSkin(info.bare, p);
  // The cheek ruff below the eye line, and all round the back of the skull: the long fur that
  // carries the head into the neck (without it the skull ends in a hard collar).
  const ruff = (p: Vec3): number =>
    Math.max(
      smooth(l.lc, l.lc * 0.25, p[0]) * smooth(l.eye.centre[2], l.zm, p[2]),
      smooth(l.lc * 0.45, l.lc * 0.1, p[0]),
    );
  const ear = (p: Vec3): number => onEar(info.bare, p);
  const head: GroomLayer[] = [
    {
      name: 'face',
      // Dense enough that the face reads as fur from the hero's distance, not as a tan mask (the
      // lifted cards, `cardLift`, carry the coat's value, so 4 000 reads as 6 000 did; D484).
      density: (p) => (bare(p) ? 0 : 5600 * face * (1 + 0.8 * ear(p))),
      // Velvet on the muzzle, thickening over the forehead and crown.
      length: (p) => (0.022 + 0.03 * smooth(l.lc * 1.05, l.lc * 0.5, p[0])) * (1 - 0.3 * ear(p)),
      width: lod === 0 ? 0.011 : 0.0155,
      lift: 0.34,
      bend: 0.6,
      droop: 0.02,
      roll: 0.3,
      cells: fur,
      tone: [0.9, 1.3],
      sink: 0.0025,
      segments: 1,
    },
    {
      name: 'ruff',
      density: (p) => (bare(p) ? 0 : 800 * k * smooth(0.15, 0.6, ruff(p)) * (1 - ear(p))),
      length: (p) => 0.05 + 0.07 * ruff(p),
      width: 0.026,
      lift: 0.4,
      bend: 0.55,
      droop: 0.12,
      roll: 0.7,
      clump: 4,
      fold: lod === 0 ? 0.6 : 0,
      cells: fur,
      tone: [0.95, 1.28],
      sink: 0.003,
      segments: lod === 0 ? 3 : 2,
    },
    ...earFur(info, lod, { colour: hex('#8d6f52'), long: 0.4 }),
  ];
  // Back from the nose, flaring out and down over the cheeks; short and close on the ears.
  const comb = (p: Vec3): Vec3 =>
    headComb(info.bare, p, [-1, Math.sign(p[1]) * (0.2 + 0.5 * ruff(p)), -0.2 * ruff(p)]);
  const cut = (zs: GroomLayer[]): GroomLayer[] => zs.flatMap((z) => fitted(z, wide));
  return { body: cut(body), head: cut(head), comb, box };
}

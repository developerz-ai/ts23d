// Elf hair: a centre-parted mass over the scalp (`hairBaseEdits`), painted hair colour, is the scalp
// layer; strand cards root on the skull (`bustScalp`) inside a landmark hairline clear of the long
// ears, comb out from the centre parting, sweep back past the ears and fall behind them to the
// collar, colliding with the whole bust so no lock crosses the face or an ear (`elfCardHair`). The
// far LOD has no cards: the mass and three broad locks behind the neck are the hair (`farFall`).

import { dmath, type Field, type SculptEdit, sculptField, type Vec3 } from '@developerz.ai/ts23d';
import type { BustRecipe } from '../_lib/bust/bust.ts';
import { flowLocks, hairMass, lock, mix } from '../_lib/bust/hair.ts';
import { cross, dot, norm, type Surface, sub, surface, type V } from '../_lib/bust/kit.ts';
import {
  bustHairFields,
  type CardHairStyle,
  hugStyle,
  skullHairline,
  skullSideburn,
} from '../_lib/face/hair-cards.ts';
import { gathered, scalpLayers } from '../_lib/face/hair-scalp.ts';
import { combedDown, withSideburn } from '../_lib/face/sideburn.ts';
import { C, H, L, SK } from './spec.ts';

/** The long hair's line on the skull: trichion 4.6 cm above the glabella, the nape line 2 cm up,
 *  1.5 cm of skin round each long ear (lobe → top → helix tip): the cap never swallows an ear. */
const combed: Field = skullHairline(SK, {
  front: 0.046,
  nape: 0.02,
  ear: 0.015,
  temple: 0.008,
});
const burn = skullSideburn(SK, 0.007);
/** Where the hair grows: the long hair, and short hair down in front of the ears. */
export const hairline: Field = withSideburn(combed, burn, 1);

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** The long locks (left half, mirrored): from the parting over the skull, behind the ear, then
 *  free down over the trapezius; `on` lays the scalp stretch onto the hair surface. */
export function longLocks(n: number, on: Surface): Array<{ ctrl: V[]; r: number }> {
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const part: V = [L.gx - 0.08 * H - t * 0.55 * H, 0.004, L.crown - 0.01 - t * 0.04 * H];
    const side: V = [part[0] - 0.05 * H, 0.06, L.mz + 0.75 * H - t * 0.1 * H];
    const behind: V = [L.back + (0.3 - t * 0.12) * H, 0.075 + t * 0.006, L.mz + 0.42 * H];
    const r = 0.0085 - t * 0.001;
    return {
      r,
      ctrl: [
        on.off(part, r * 0.3),
        on.off(side, r * 0.5),
        on.off(behind, r * 0.7),
        [behind[0] - 0.01, behind[1] + 0.012, L.mz + 0.1 * H],
        [behind[0] - 0.02 - t * 0.01, behind[1] + 0.02 + t * 0.01, L.mz - 0.25 * H - t * 0.08 * H],
      ],
    };
  });
}

/** The two front ribbon locks (right one shorter), not mirrored. */
export function frontLocks(on: Surface): Array<{ ctrl: V[]; y: number }> {
  return (
    [
      [1, 0.36],
      [-1, 0.3],
    ] as const
  ).map(([y, len]) => ({
    y,
    ctrl: [
      on.off([L.gx - 0.06 * H, 0.03 * y, L.mz + 0.9 * H], 0.003),
      on.off([L.gx - 0.16 * H, 0.072 * y, L.mz + 0.68 * H], 0.005),
      // Falling in front of the ear, clear of the cheek (no stripe of shadow down the face).
      [L.gx - 0.24 * H, 0.094 * y, L.mz + 0.3 * H],
      [L.gx - 0.28 * H, 0.1 * y, L.mz - len * H],
    ],
  }));
}

/** Negative on the front third of the skull (forehead to just past the temples). */
const front = (p: Vec3): number =>
  (SK.glabella[0] - p[0]) / (SK.glabella[0] - SK.occiput[0]) - 0.33;

// The cap is the locks' own gold in shade (D543): the swept-back locks leave their buried first
// centimetre bare behind the front hairline, and at the root colour in shade the cap showed
// there as a brown strip. (The mid gold unshaded read as a pale scalp patch.)
export const CAP: V = mix(mix(C.hairRoot, C.hairTip, 0.25), [0, 0, 0], 0.3);

/** Lock lines over the cap (left half, mirrored): meridians from the brow over the crown and
 *  down the back, fanning from the centre parting; kept where the hair grows. */
function capLines(hair: Surface): V[][] {
  const c: V = [(SK.glabella[0] + SK.occiput[0]) / 2, 0, SK.euryon[2]];
  return [7, 20, 33, 47, 62, 78]
    .map((deg) => {
      const phi = (deg * Math.PI) / 180;
      const pts: V[] = [];
      for (let i = 0; i <= 9; i++) {
        const e = ((30 + (175 * i) / 9) * Math.PI) / 180;
        const d: V = [dmath.cos(e), dmath.sin(e) * dmath.sin(phi), dmath.sin(e) * dmath.cos(phi)];
        pts.push(hair.on([c[0] + d[0] * 0.1, c[1] + d[1] * 0.1, c[2] + d[2] * 0.1]));
      }
      return pts.filter((p) => combed(p) < -0.012);
    })
    .filter((l) => l.length >= 4);
}

/** The far shell, with no cards on it: the tone the locks have together. (Theirs is the strand strip's
 *  too, which is less red than the mix of root and tip: that alone was an orange cap.) */
export const FAR_TONE = ((c: V): V => [c[0] * 0.87, c[1] * 1.07, c[2] * 1.08])(
  mix(C.hairRoot, C.hairTip, 0.185),
);

/** The base layer under card hair: the parted mass, combed into broad locks (LOD0/1) so the
 *  crown, where the cards lie flattest, still reads as strands drawn back from the parting.
 *  LOD1 and LOD2 grow the mass into the hair shell (D585): as thick as LOD0's locks lie over
 *  the 7 mm cap (a median 3 mm: 1.1 cm in all, 1.5 cm at the back), so the few cards
 *  left lie on hair, not on a bare skull. */
export const hairBaseEdits = (scalp: Field, lod: number): SculptEdit[] => {
  const box: [V, V] = [
    [L.back - 0.05, -0.15, L.mz - 0.2],
    [L.gx + 0.06, 0.15, L.crown + 0.05],
  ];
  const back = (p: Vec3): number =>
    clamp01(((SK.glabella[0] - p[0]) / (SK.glabella[0] - SK.occiput[0])) * 2 - 1);
  const thick = lod === 0 ? 0.007 : (p: Vec3): number => 0.011 + 0.004 * back(p);
  // The cap under the cards: a shadowed gold (hair in shade), so a parting or a gap between locks
  // reads as depth, not as an orange scalp (half the mid tone: under the lock style's darker
  // cards, at 0.7 it showed through the parting as a pale flat disc).
  const mass: SculptEdit = {
    // 6 mm inside the hairline: the cap's edge lies under the cards.
    ...hairMass(scalp, thick, (p) => combed(p) + 0.006, box, lod === 0 ? CAP : FAR_TONE, 0.03),
    blend: 0.006,
  };
  if (lod === 2) return [mass, ...farFall()];
  const hair = surface(sculptField([{ field: scalp, bounds: box }, mass], { color: CAP }).field);
  // (Toned from the cap toward the root colour: gold ridges at the crown lit up as a pale whorl.)
  const tone = { root: CAP, tip: mix(CAP, C.hairRoot, 0.6) };
  return [mass, ...flowLocks(hair, capLines(hair), 0.0058, tone)];
};

/** The far LOD's hair behind the neck: three broad locks from the occiput to the collar, blended
 *  into one fall (it has no cards; wide ones stood off the head as shards). */
function farFall(): SculptEdit[] {
  const [x, , z] = SK.occiput;
  return [0, 0.034, -0.034].flatMap((y) =>
    lock(
      [
        [x + 0.03, y, z - 0.01],
        [x + 0.022, y * 1.05, z - 0.05],
        [x + 0.022, y * 0.9, (z + FOOT) / 2 - 0.02],
        [x + 0.014, y * 0.75, FOOT + 0.02],
      ],
      0.028,
      0.016,
      FAR_TONE,
      FAR_TONE,
      { mirror: false, seg: 1 },
    ),
  );
}

/** Half-width of the solid in front of the ears that keeps locks off the face: a finger past the
 *  ear tips. (At 16 cm a lock that met it slid out along its side and hung in the air beside the
 *  shoulder as a stray.) */
const SHIELD = Math.abs(SK.earTip[1]) + 0.012;

/** Away from the centre parting, then back and down: over the ears' roots the hair is swept back
 *  hard, so it falls behind them; at the back straight down to the shoulders. */
export const comb = (p: Vec3, n: Vec3): Vec3 => {
  const out = Math.sign(p[1] || 1);
  const top = clamp01(n[2]);
  // 0 at the forehead, 1 at the back of the skull.
  const t = clamp01((SK.glabella[0] - p[0]) / (SK.glabella[0] - SK.occiput[0]));
  // Near the ear (above and in front of its root): back, not down.
  const ear = clamp01(1 - dmath.hypot(p[0] - SK.earTop[0], p[2] - SK.earTop[2] - 0.03) / 0.06);
  const back = clamp01((t - 0.12) / 0.25);
  return [
    -(1.1 - 0.7 * t) - 1.2 * ear,
    // Off the parting: sideways only once past the crown's front, so the front stays covered.
    out * (0.5 * top * clamp01((t - 0.15) / 0.3) * (1 - t) + 0.1),
    // Down only at the sides and past the crown's front (D542): on the slope above the forehead
    // a downward comb pointed straight into the skin, its tangent vanished and the locks rayed
    // out of that pole like a flower, baring the cap.
    -0.25 * back -
      1.1 * (1 - top) * (1 - ear) * Math.max(back, clamp01(Math.abs(n[1]) * 3)) -
      0.5 * t,
  ];
};

/** Long at the back and behind the ears, shorter at the front where the hair sweeps back over the
 *  top. Every lock ends at the cape's collar, a little unevenly: locks left to run on past it
 *  thinned to a few separate strings over the wool. */
export const FOOT = L.mz - 0.3 * H;
const long = (p: Vec3): number => {
  const t = clamp01((SK.glabella[0] - p[0]) / (SK.glabella[0] - SK.occiput[0]));
  const uneven = 0.012 * dmath.sin(p[1] * 130) * dmath.sin(p[1] * 57 + p[2] * 90);
  const run = p[2] - FOOT + uneven;
  return Math.min(0.12 + 0.125 * clamp01((t - 0.15) / 0.5), Math.max(0.045, run));
};

/** Over the forehead (≤ 0): no lock from further up covers the cap there. */
const ahead: Field = (p) => SK.glabella[0] - 0.06 - p[0];
/** There, and along the centre parting: the roots that are seen. */
const bare: Field = (p) =>
  Math.min(ahead(p), Math.max(Math.abs(p[1]) - 0.012, SK.euryon[2] + 0.02 - p[2]));

/** `p` on the left half of the head. */
const left = (p: Vec3): V => [p[0], Math.abs(p[1]), p[2]];
/** The left ear's blade. */
const [LOBE, TOP, TIP] = [left(SK.earLobe), left(SK.earTop), left(SK.earTip)];

/** Whether `p` lies on the front of an ear's blade, up to 2 cm off it. The locks are combed back past the ears,
 *  yet now and then one slides down over the shell, and three strings across it are what the eye goes to. */
export const overEar = (p: Vec3): boolean => {
  const q = sub(left(p), TOP);
  const [down, out] = [sub(LOBE, TOP), sub(TIP, TOP)];
  const n = norm(cross(down, out));
  const off = dot(q, n);
  if (off < 0 || off > 0.02) return false;
  // Where in the triangle (a share of the way down, one of the way out), a little past its rim.
  const [dd, oo, x] = [dot(down, down), dot(out, out), dot(down, out)];
  const det = dd * oo - x * x;
  const a = (dot(q, down) * oo - dot(q, out) * x) / det;
  const b = (dot(q, out) * dd - dot(q, down) * x) / det;
  return a > -0.15 && b > 0.12 && a + b < 1.15;
};

/** Card hairstyle for `cardHair` (recipes/_lib/face/hair-cards.ts) on the elf bust `b`: long,
 *  centre-parted. LOD1 (D586): the locks lie on the shell and down the back (`hugStyle`), no
 *  stray wisps (twice as wide at that LOD they stood off the head as spikes). */
export function elfCardHair(b: BustRecipe, lod: number, over: Field): CardHairStyle {
  const style = nearHair(b, lod, over);
  if (lod === 0) return { ...style, bare };
  // Six segments after the LOD1 rule halves them: at four the fall's 6 cm steps left the
  // occiput straight back and the locks stood out behind the head like a wind-blown fan.
  const o = { lift: 0.02, segments: 12 };
  const under = hugStyle(style, { ...o, keep: ['hair_base'], density: 1.5 });
  const near = hugStyle(style, { ...o, keep: ['hair_long', 'hair_top'] });
  // The crown's flat locks, most of them over the forehead.
  const crown = hugStyle(style, { ...o, keep: ['hair_crown'] }).layers.flatMap((l) =>
    gathered(l, ahead, 4, 0.8),
  );
  // The short locks before the ears, thinned: without them the burn was paint one LOD early.
  const burn = hugStyle(style, { ...o, keep: ['hair_burn'], density: 0.7, width: 1.2 });
  const top = SK.euryon[2] + 0.02;
  const front = (root: Vec3): boolean => root[2] > top && root[0] > SK.glabella[0] - 0.08;
  return {
    ...near,
    bare,
    laid: { where: (p) => SK.euryon[2] - p[2], top: 0.0065 },
    layers: [...under.layers, ...near.layers, ...crown, ...burn.layers],
    // (Over the forehead a lock a finger's breadth off the head is a horn on the outline.)
    stray: (p, root) =>
      style.stray?.(p, root) === true || (front(root) && p[2] > top && style.field(p) > 0.013),
  };
}

function nearHair(b: BustRecipe, lod: number, over: Field): CardHairStyle {
  // Roots on the finished head (cap and all), falling round it.
  const { skin } = bustHairFields(b, lod);
  // No lock in front of the ears below the brow: a solid there pushes them back behind the ears.
  const shield: Field = (p) =>
    Math.max(
      SK.tragion[0] + 0.012 - p[0],
      Math.abs(p[1]) - SHIELD,
      p[2] - (SK.glabella[2] + 0.03),
      // (Not where the short hair in front of the ears lies on the skin.)
      0.004 - Math.max(burn(p), skin(p) - 0.004),
    );
  const collide: Field = (p) => Math.min(skin(p), shield(p), over(p));
  const bounds: [V, V] = [
    [L.back - 0.05, -0.15, L.mz - 0.05],
    [L.gx + 0.06, 0.15, L.crown + 0.05],
  ];
  const pale: Vec3 = [1.08, 1.04, 0.9];
  return {
    field: skin,
    bounds,
    cell: 0.004,
    comb: combedDown(comb, combed, burn, 1),
    pointed: true,
    // Standing off the head and the clothes, or across an ear, the bare temple or the cheek.
    stray: (p) =>
      overEar(p) ||
      Math.min(skin(p), over(p)) > 0.02 ||
      (p[0] > SK.tragion[0] && hairline(p) > 0.008) ||
      // Behind the neck, off it and off the locks that lie on it: a bent wire against the sky.
      (lod === 0 &&
        p[2] < SK.mastoid[2] &&
        p[0] < SK.tragion[0] - 0.02 &&
        Math.min(skin(p), over(p)) > 0.017) ||
      // Beside the neck, not behind it: from the front, a wisp hanging in the air under the jaw.
      (p[2] < SK.mastoid[2] - 0.02 && Math.abs(p[1]) > 0.045) ||
      p[2] < L.mz - 0.8 * H,
    collide,
    segments: 8,
    color: mix(C.hairRoot, C.hairTip, 0.45),
    // The lock style (D461): narrow, clumped locks on the base layer's dark mass cards.
    locks: {},
    layers: [
      // Base: dark clumps flat on the painted cap, hiding the scalp (the lock style's mass).
      {
        name: 'hair_base',
        kind: 'mass',
        region: combed,
        density: 5000,
        length: (p: Vec3) => long(p) * 0.55,
        width: 0.026,
        lift: 0.03,
        bend: 0.95,
        droop: 0.3,
        roll: 0.1,
        fold: 0,
        // (Tones close together across the layers: a wide spread between neighbouring cards
        // reads as straw, not as one head of hair.)
        tone: [0.64, 0.84],
        hug: 0.9,
      },
      // Long locks: clumped, curved across, falling to the shoulders, paler toward the tips.
      {
        name: 'hair_long',
        kind: 'hair',
        region: combed,
        // Wide locks lying on one another: fewer and half again as wide as strands would be,
        // so the fall reads as a mass with a few breaks, not as separate strings.
        density: 3000,
        length: long,
        width: 0.036,
        lift: 0.05,
        bend: 0.95,
        droop: 0.8,
        roll: 0.12,
        fold: 0.45,
        clump: 4,
        tone: [0.8, 1.04],
        tint: pale,
        hug: 0.8,
        under: 0,
        fly: 0,
      },
      // Outer locks over the crown and back: the volume and the silhouette.
      {
        name: 'hair_top',
        kind: 'hair',
        region: (p: Vec3) => Math.max(combed(p), SK.euryon[2] - p[2]),
        density: 1500,
        length: (p: Vec3) => long(p) * 0.95,
        width: 0.03,
        lift: 0.03,
        bend: 0.9,
        droop: 0.8,
        roll: 0.16,
        fold: 0.5,
        clump: 3,
        tone: [0.9, 1.1],
        tint: pale,
        hug: 1,
        under: 0,
        fly: 0,
      },
      // Crown: flat locks combed back over the parting's front, where the sideways comb opened
      // a bald-looking disc of cap (D57).
      {
        name: 'hair_crown',
        kind: 'hair',
        region: (p: Vec3) =>
          Math.max(combed(p), Math.abs(p[1]) - 0.042, SK.euryon[2] + 0.005 - p[2]),
        // (Dense and a little wider: at 3 200 the crown's gaps showed the cap as a bald whorl.)
        density: 5600,
        length: 0.07,
        width: 0.022,
        lift: 0.03,
        bend: 0.9,
        droop: 0.3,
        roll: 0.15,
        fold: 0.4,
        // Darker toward the root: the crown lies in its own shade, not straw-bright.
        tone: [0.7, 1],
        tint: pale,
        hug: 1,
        under: 0,
        fly: 0,
      },
      ...scalpLayers({
        hairline: combed,
        burn,
        crown: combed,
        front,
        length: () => 0.05,
        s: 1,
        long: true,
        tint: pale,
      })
        .filter((l) => l.name === 'hair_edge' || l.name === 'hair_burn')
        // (Fewer in front of the ears: under the long hair, short locks need no pile.)
        .map((l) => (l.name === 'hair_burn' ? { ...l, density: l.density * 0.65 } : l)),
      // (No flyaways: at this length a strand with no clump to hold it arcs out past the
      // shoulders as a stray lock.)
    ],
  };
}

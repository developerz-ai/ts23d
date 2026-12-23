// The bluefin's colours: the palette, and the trunk's skin from blue back to silver belly with its
// corselet, lines and wear. t is the fraction of fork length, h the height share (1 back, -1 belly).

import { dmath, hex, type Vec3 } from '@developerz.ai/ts23d';
import { fbm, gauss, mixRgb, noise, smooth } from '../_lib/body-plan-kit.ts';
import { FL, keelAt, type Lod, marks, share, T_HEAD } from './shape.ts';

export const COLOUR = {
  back: hex('#0b1f3f'),
  blue: hex('#14406f'),
  steel: hex('#6d8ba3'),
  silver: hex('#e3e8ea'),
  belly: hex('#fbfbf8'),
  gold: hex('#c9b27a'),
  cheek: hex('#a9b4b8'),
  groove: hex('#1a2430'),
  fin: hex('#17233a'),
  yellow: hex('#c9a53a'),
  finlet: hex('#d6b23a'),
  russetRoot: hex('#33262b'),
  russet: hex('#7c3d27'),
  edge: hex('#14161c'),
  iris: hex('#8f918a'),
  pupil: hex('#050608'),
  iridescent: hex('#8fa6d8'),
  lateral: hex('#3a4a5c'),
  scratch: hex('#f4f2ec'),
  corselet: hex('#5c6f80'),
  rubbed: hex('#7d8288'),
  keel: hex('#3a3418'),
} as const;

/** Height share of the lateral line: high behind the head, dipping down over the corselet. */
const lateralLine = (t: number): number =>
  0.42 - 0.3 * smooth(0.22, 0.6, t) + 0.04 * dmath.sin(t * 9);

/** The corselet: thick, larger scales in a band behind the head that runs back to a point along the
 *  lateral line. Its edge wanders: a straight one follows the mesh and reads as a pane of glass. */
export function corseletAt(t: number, h: number): number {
  const along = smooth(0.235, 0.27, t) * (1 - smooth(0.44, 0.56, t));
  const reach = 0.62 * (1 - smooth(0.27, 0.54, t)) + 0.1 * (noise(t * 40, h * 7, 53) - 0.5);
  return along * (1 - smooth(0.55, 1.15, Math.abs(h - lateralLine(t)) / Math.max(0.04, reach)));
}

/** Rubbed patches where scales are lost (net, a seal's tooth), 0..1: two on the hero (-Y) side. */
const LOSS: readonly (readonly [number, number, number, number])[] = [
  // t, h, half-length (t), half-height (h), side
  [0.42, -0.18, 0.06, 0.2],
  [0.62, 0.08, 0.045, 0.16],
];
export function scaleLossAt(t: number, h: number, side: number): number {
  if (side > 0) return 0;
  let best = 0;
  for (const [t0, h0, dt, dh] of LOSS) {
    const ragged = 0.8 + 0.35 * noise(t * 90, h * 12, 41);
    const d = dmath.hypot((t - t0) / dt, (h - h0) / dh) / ragged;
    best = Math.max(best, 1 - smooth(0.7, 1, d));
  }
  return best;
}

/** The gill cover's edge on the far trunk's own ring for it: down the side of the head, 0..1. */
function farCover(t: number, a: number): number {
  const side = Math.abs(dmath.atan2(dmath.sin(a), dmath.cos(a)));
  return gauss((t - T_HEAD) * FL, 0.009) * smooth(0.45, 0.8, side) * (1 - smooth(2.55, 2.85, side));
}

export function trunkColour(p: Vec3, t: number, a: number, lod: Lod): Vec3 {
  const h = share(p, t);
  const wave = (fbm(t * 16, a, 4) - 0.5) * 0.16;
  let c = mixRgb(COLOUR.belly, COLOUR.silver, smooth(-0.85, -0.3, h));
  c = mixRgb(c, COLOUR.steel, smooth(-0.1, 0.24, h + wave));
  c = mixRgb(c, COLOUR.blue, smooth(0.12, 0.42, h + wave));
  c = mixRgb(c, COLOUR.back, smooth(0.34, 0.72, h + wave * 0.6));
  // The gold shimmer along the top of the silver, the bluefin's coruscation.
  c = mixRgb(c, COLOUR.gold, 0.32 * gauss(h + wave - 0.02, 0.11) * smooth(0.2, 0.3, t));
  // The iridescent violet-blue band between the blue back and the silver, strongest over the body.
  c = mixRgb(c, COLOUR.iridescent, 0.3 * gauss(h + wave - 0.16, 0.15) * smooth(0.22, 0.32, t));
  // "Alternating colorless lines and rows of dots can be seen along the lower sides" (Florida
  // Museum): one band across the flank every 5 cm, every other one broken into dots.
  if (lod < 2) {
    const phase = (t * FL) / 0.05 + 0.5 * (fbm(t * 6, a * 2, 8) - 0.5);
    const band = smooth(0.5, 0.95, dmath.cos(phase * Math.PI * 2));
    const dots = Math.floor(phase + 0.5) % 2 === 0 ? smooth(-0.1, 0.5, dmath.sin(a * 24)) : 1;
    const zone = smooth(-0.8, -0.55, h) * (1 - smooth(-0.15, 0.1, h)) * smooth(0.36, 0.46, t);
    c = mixRgb(c, COLOUR.belly, 0.55 * band * dots * zone * (1 - smooth(0.82, 0.88, t)));
  }
  if (lod < 2) {
    // The lateral line: a thin darker line of pored scales.
    const line =
      gauss(h - lateralLine(t), 0.026) * smooth(0.24, 0.3, t) * (1 - smooth(0.85, 0.9, t));
    c = mixRgb(c, COLOUR.lateral, 0.6 * line);
    // The corselet's thick scales are a duller grey-blue patch behind the pectoral.
    c = mixRgb(c, COLOUR.corselet, 0.28 * corseletAt(t, h));
    // Scale loss: broad rubbed patches where the silver guanine is gone and the skin shows grey.
    c = mixRgb(c, COLOUR.rubbed, 0.2 * scaleLossAt(t, h, Math.sign(p[1]) || 1));
  }
  c = mixRgb(c, COLOUR.keel, 0.75 * smooth(0.25, 0.8, keelAt(t) / 0.046) * gauss(h, 0.35));
  if (t < T_HEAD) {
    const cheek = smooth(0.32, -0.05, h) * (1 - smooth(-0.75, -0.55, h) * 0.2);
    c = mixRgb(c, COLOUR.cheek, 0.45 * cheek);
  }
  const m = marks(t, a, h);
  if (lod < 2) {
    c = mixRgb(c, COLOUR.steel, 0.3 * Math.min(1, m.lip));
    // Skin over bone is duller than scales, and the free edge of a plate catches the light.
    c = mixRgb(c, COLOUR.cheek, 0.3 * m.jaw);
    c = mixRgb(c, COLOUR.belly, 0.25 * smooth(0.7, 1, m.plate) * smooth(0.4, -0.1, h));
    c = mixRgb(c, COLOUR.pupil, 0.9 * m.nostril);
  }
  // Far, a ring stands for ten centimetres of head: the mouth's line on one was a smudge down the cheek.
  // The gill cover has a ring to itself (trunk.ts), whichever way its edge bends there.
  const [mouth, cover] = lod === 2 ? [0.3 * m.mouth, 0.7 * farCover(t, a)] : [m.mouth, m.cover];
  c = mixRgb(c, COLOUR.groove, Math.max(mouth * 0.92, cover * 0.8));
  return c;
}

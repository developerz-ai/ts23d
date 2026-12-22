// The fox's winter outdoors (`Wild`, recipes/_lib/creature/wild.ts): mud on the stockings, wet belly
// fur, the colour blocks the kind's zones miss, the coat layers.

import { hex, type Vec3 } from '@developerz.ai/ts23d';
import { farOutline, farShade } from '../_lib/creature/far-locks.ts';
import type { Wild } from '../_lib/creature/wild.ts';
import { faceFur } from '../_lib/creature/wild-head.ts';
import { legHair } from '../_lib/creature/wild-legs.ts';
import { grizzle, mix, nearChain, smooth } from '../_lib/creature/wild-paint.ts';
import { FOX } from './spec.ts';

/**
 * The fox's winter: thaw mud drying pale on the black stockings, wet fur under the belly.
 * No snow: it lies in a coat as loose grains finer than a card or a skin cell, and white
 * cards read as flecks of paint however few they are. Colour blocks the kind's zones miss are painted
 * first: the hind thigh and upper arm are red (the cream belly zone climbed over them), and the black
 * stockings start at the elbow and hock at every LOD.
 */
export const FOX_WILD: Wild = {
  wear: (info) => {
    const H = info.bones.height;
    const h = info.bones.head;
    const tailRoot = info.bones.tailRoot;
    return {
      seed: 8332,
      // Clay caked on the paws and drying pale up the stockings' feet, splashed to the wrists
      // (any higher and the black stockings, the fox's mark, went a dusty brown).
      mud: { top: H * 0.2, colour: hex('#9a866c'), strength: 0.9 },
      // Wet clumped fur up the stockings' tops and under the belly: the melt it waded.
      damp: { top: H * 0.5, belly: H * 0.62, strength: 0.5 },
      matted: {
        zones: [
          { at: [tailRoot[0] + 0.14, 0.05, H * 0.62], radius: H * 0.3 },
          { at: [h.atlas[0] - 0.2, 0.05, H * 0.6], radius: H * 0.26 },
        ],
        strength: 0.3,
        width: 0.012,
      },
    };
  },
  base: (info) => {
    const H = info.bones.height;
    const col = FOX.colours;
    const black = col.legs ?? col.coat;
    const leg = (name: 'fore' | 'hind') => info.bones.legs.find((x) => x.name === name);
    const fore = leg('fore');
    const hind = leg('hind');
    const r = info.bones.limbR;
    // Upper segments (shoulder → elbow, hip → stifle) and the lower chains to the paws.
    const upper = [fore, hind].map((x) => nearChain(x ? x.joints.slice(0, 2) : [], r * 1.5));
    const lower = [fore, hind].map((x) =>
      nearChain(x ? [...x.joints.slice(1), x.foot] : [], r * 1.3),
    );
    const [back, belly] = [col.back ?? col.coat, col.belly ?? col.coat];
    const rump = info.bones.tailRoot[0];
    const under = farShade(H, 0.45);
    // The white tip: the last fifth of the brush, every LOD (the far mesh's cells lost it).
    const tail = info.bones.tail;
    const girth = Math.max(...tail.map((t) => t.r), 0.01);
    const tip = nearChain(
      tail.slice(Math.floor(tail.length * 0.78)).map((t) => t.at),
      girth * 1.6,
    );
    return ({ p, n, c: given, lod, part }) => {
      if (part !== 'body' && part !== 'fur') return given;
      let c = mix(given, col.tailTip ?? given, tip(p) * (lod === 2 ? 1 : 0));
      if (lod === 2 && part === 'body') {
        // The far mesh's 4 cm cells turn the sculpt's per-vertex tone into facets: its coat is
        // the animal's blocks (russet back, red flank, cream underside and chest), with a
        // fifth of the sculpt's shading; the brush keeps its own paint and white tip.
        let k = mix(col.coat, back, smooth(0.1, 0.6, n[2]) * smooth(H * 0.7, H * 0.85, p[2]));
        k = mix(k, belly, smooth(-0.2, -0.7, n[2]) * smooth(H * 0.4, H * 0.55, p[2]));
        const chest = smooth(0.35, 0.8, n[0]) * smooth(H * 0.5, H * 0.62, p[2]);
        k = mix(k, belly, chest * smooth(H * 1.0, H * 0.85, p[2]) * 0.85);
        c = mix(k, c, 0.2 + 0.8 * smooth(rump + 0.01, rump - 0.03, p[0]));
        const s = p[0] > rump ? under(p, n) : 1;
        c = [c[0] * s, c[1] * s, c[2] * s];
      }
      // Outward-facing skin of the upper limb: red like the flank, not the belly's cream.
      const out = smooth(-0.1, 0.35, n[1] * Math.sign(p[1]));
      const thigh = Math.max(upper[0]?.(p) ?? 0, upper[1]?.(p) ?? 0) * out;
      let k = mix(c, col.coat, thigh * smooth(H * 0.42, H * 0.55, p[2]));
      // Stockings: black from just under the elbow and hock down, the same edge at every LOD
      // (the far leg tubes carry a ring where the colour turns).
      const top = H * 0.52;
      const sock = Math.max(lower[0]?.(p) ?? 0, lower[1]?.(p) ?? 0);
      k = mix(k, black, sock * smooth(top, top - H * 0.14, p[2]));
      return k;
    };
  },
  coat: (info) => {
    const H = info.bones.height;
    const tail = info.bones.tail;
    const girth = Math.max(...tail.map((t) => t.r), 0.01);
    const along = nearChain(
      tail.slice(1).map((t) => t.at),
      girth,
    );
    const brush = (p: readonly [number, number, number]): number =>
      along([p[0], 0, p[2]]) * smooth(0.012, 0, Math.abs(p[1]) - girth);
    const { rise, feather } = legHair(
      info.bones.legs.map((l) => l.joints),
      { height: H, radius: info.bones.limbR, edge: [0.26, 0.6] },
      29,
    );
    const at = (name: string): number =>
      info.bones.legs.find((l) => l.name === name)?.joints[0]?.[0] ?? 0;
    const outline = farOutline({ height: H, shoulder: at('fore'), hip: at('hind') });
    const paw = (p: Vec3): number => smooth(H * 0.02, H * 0.13, p[2]);
    // Black guard hair over brown wool: a stocking of one black has no hair in it.
    const [fine, coarse] = [grizzle(0.2), grizzle(0.85, 31)];
    return {
      // Dense and short: a fox's coat is a soft even pile, not a few guard hairs on bare skin.
      density: 16000,
      segments: 1,
      // The brush: guard hair three times the body's, standing off the tail all round.
      length: (p) => 0.007 + 0.005 * paw(p) + 0.008 * rise(p) + 0.04 * brush(p),
      // Half its length across, so the cards close over the hide.
      width: 0.01,
      // Trunk, chest and limbs, short and close on the stockings.
      where: (p, n) =>
        Math.max(
          brush(p),
          smooth(H * 0.025, H * 0.06, p[2]) *
            Math.max(smooth(-0.7, -0.2, n[2]), smooth(0.25, 0.6, Math.abs(n[0]))),
        ),
      color: (p, skin) => mix(coarse(p, skin), fine(p, skin), Math.max(rise(p), brush(p))),
      tone: [0.8, 1.28],
      // Longer guard hair in clumped locks, pale at the tips: the winter coat's loft.
      // On the stockings no more than their own close pile, but for the feather behind them.
      guard: {
        density: 1900,
        length: (p) =>
          Math.max(
            0.008 + 0.006 * paw(p) + Math.max(0.02 * rise(p), 0.012 * feather(p)),
            0.034 * brush(p),
          ),
        width: 0.015,
        tone: [0.76, 1.4],
      },
      // Far: wherever a lock stands in the outline, and the brush's ragged edge.
      far: {
        density: 1500,
        length: 0.042,
        width: 0.021,
        where: (p, n) => Math.max(brush(p) * 0.8, outline(p, n), feather(p) * 0.8),
      },
    };
  },
  // Locks 1.9 cm across (2.5 body cells) along the coat's lie.
  locks: { size: 0.019, strength: 0.3, seed: 8332 },
  // The coated width (README: 0.18 m): no lock past 9.2 cm off the midline.
  box: { y: 0.092 },
  whiskers: { count: 12, length: 0.05, radius: 0.00045, colour: [0.07, 0.06, 0.055], brow: 0 },
  // The cards carry the wear: each painted from the skin under its root, clotted short in the
  // clay on the paws.
  cardWear: { mud: 0.8 },
  sheen: [0.14, 0.08, 0.05],
  // The cards back at the coat's value in the path-traced hero: the strand texture averages about
  // 0.9 of the coat (D481; the renderer's strand shading, once 0.7 of a matte surface, is fixed in
  // D476).
  cardLift: 1.1,
  // A velvet of short cards over the face: the planes read as fur, not as painted plastic.
  groom: (info, lod) =>
    faceFur(info, lod, { density: 16000, length: [0.007, 0.018], width: 0.0035, grizzle: 0.26 }),
};

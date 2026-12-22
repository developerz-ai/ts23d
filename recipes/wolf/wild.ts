// The grey wolf's season outdoors (`Wild`, recipes/_lib/creature/wild.ts): thaw mud, wet fur,
// matted flanks, bite scars, the LOD2 colour blocks, the coat card layers and the face's velvet.

import { hex, type Vec3 } from '@developerz.ai/ts23d';
import { farOutline, farShade } from '../_lib/creature/far-locks.ts';
import type { Wild } from '../_lib/creature/wild.ts';
import { faceFur } from '../_lib/creature/wild-head.ts';
import { legHair } from '../_lib/creature/wild-legs.ts';
import { grizzle, mix, nearChain, smooth } from '../_lib/creature/wild-paint.ts';
import { WOLF } from '../_lib/creature/wolf-spec.ts';

/**
 * The wolf's season outdoors: thaw mud caked on the paws and splashed up the cannons, wet darker
 * fur to the hocks and under the belly, the flank and breeches matted into clumps, the coat parted
 * over an old bite across the right shoulder. At LOD2 the coarse cells lose the saddle: it is painted back as one dark block.
 */
export const WOLF_WILD: Wild = {
  wear: (info) => {
    const H = info.bones.height;
    const fore = info.bones.legs.find((l) => l.name === 'fore');
    const hind = info.bones.legs.find((l) => l.name === 'hind');
    const shoulder = fore?.joints[0] ?? [0.38, 0.075, 0.56];
    const hip = hind?.joints[0] ?? [-0.24, 0.075, 0.65];
    return {
      seed: 41,
      // Thaw mud caked on the paws, graded up to the wrists and hocks, splashed to the elbows; grey-brown clay, paler than
      // the wet fur above it, so the band reads as mud and not as a darker leg.
      mud: { top: H * 0.2, colour: hex('#6e5c48'), strength: 0.92 },
      // Wet to the wrists and hocks only (to the elbows it dyed the whole leg one dark sock).
      damp: { top: H * 0.22, belly: H * 0.5, strength: 0.25 },
      matted: {
        zones: [
          { at: [(shoulder[0] + hip[0]) / 2, 0.1, H * 0.66], radius: H * 0.24 },
          { at: [hip[0] - 0.03, 0.1, H * 0.6], radius: H * 0.2 },
          { at: [shoulder[0] + 0.02, 0.1, H * 0.55], radius: H * 0.16 },
        ],
        strength: 0.4,
        width: 0.02,
      },
      patches: [
        // Clay dried pale where it rolled: the right haunch and the point of the shoulder,
        // each a hand or two across so they read with the whole wolf in frame.
        {
          at: [hip[0] - 0.02, -0.14, H * 0.6],
          radius: H * 0.2,
          colour: hex('#7e6c55'),
          strength: 0.45,
          far: false,
        },
        {
          at: [shoulder[0] - 0.05, -0.13, H * 0.5],
          radius: H * 0.13,
          colour: hex('#a89676'),
          strength: 0.4,
          // On the far mesh's flat cells the dried clay read as pale slabs on hip and shoulder.
          far: false,
        },
        // Wet mud where it lay down on its right side in the thaw: the lower flank, the brisket
        // and the belly fringe dark and clotted, a hand and more across.
        {
          at: [shoulder[0] - 0.04, -0.1, H * 0.5],
          radius: H * 0.2,
          colour: hex('#3e3328'),
          strength: 0.35,
        },
        {
          at: [(shoulder[0] + hip[0]) / 2, -0.11, H * 0.5],
          radius: H * 0.24,
          colour: hex('#3e3328'),
          strength: 0.3,
        },
      ],
      // Healed bites under the winter coat: the hair grows back a little greyer than the coat round it
      // and lies parted (`cardWear` shortens the cards rooted on it), so up close it is a break in the
      // fur and from afar nothing. Anything paler reads as a paint stroke, and on the short velvet of the
      // muzzle, where no fur hides its edges, even this one did: the face carries none.
      scarColour: (c) => {
        const grey = (c[0] + c[1] + c[2]) / 3;
        const k = (i: number): number => (c[i] ?? 0) * 0.55 + grey * 0.5;
        return [k(0), k(1), k(2)];
      },
      scars: [
        {
          a: [shoulder[0] + 0.07, -0.12, shoulder[2] + 0.16],
          b: [shoulder[0] - 0.1, -0.12, shoulder[2] - 0.02],
          width: 0.012,
          axis: 1,
          reach: 0.07,
        },
        {
          a: [shoulder[0] + 0.0, -0.12, shoulder[2] + 0.19],
          b: [shoulder[0] - 0.13, -0.12, shoulder[2] + 0.06],
          width: 0.007,
          axis: 1,
          reach: 0.07,
        },
      ],
    };
  },
  base: (info) => {
    const H = info.bones.height;
    const col = WOLF.colours;
    const [back, belly, legs] = [col.back ?? col.coat, col.belly ?? col.coat, col.legs ?? col.coat];
    // The tail chain (its paint and dark tip stay): a cut at the rump's x also handed the back of
    // the thighs the sculpt's pale tawny, a flat pale slab on the far hip (D482).
    const tail = info.bones.tail;
    const girth = Math.max(...tail.map((t) => t.r), 0.01);
    const near = nearChain(
      tail.map((t) => t.at),
      girth * 1.6,
    );
    const root = info.bones.tailRoot[0];
    // Behind the root and inside the tail's own girth, not the buttocks either side of it.
    const onTail = (p: Vec3): number =>
      near(p) * smooth(root, root - 0.04, p[0]) * smooth(girth * 1.1, girth * 0.7, Math.abs(p[1]));
    // The near coat's value under its cards and locks: the far mesh has neither, so its blocks
    // are painted at the shade the LOD0 coat reads at (a plain `coat` read pale tan at the switch).
    const shade = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];
    const fx = info.bones.legs.find((l) => l.name === 'fore')?.joints[0]?.[0] ?? 0.38;
    const under = farShade(H, 0.42);
    return ({ p, n, c, lod, part }) => {
      // The near face is greyed by the grizzled cards over it.
      if (lod === 2 && part === 'head') return shade(c, 0.8);
      if (lod !== 2 || part !== 'body') return c;
      // The far mesh's cells are 6 cm: the sculpt's per-vertex grizzle and cavity tone land on
      // it as checkers. Its coat is painted as the animal's blocks instead: the dark grizzled
      // saddle over the back and down the upper flanks, the shaded tawny lower flanks, the cream
      // underside and chest, the legs darkening to the mud on the paws.
      // The saddle: the near coat's dark grizzle (back × 0.42) over the back and the top of the
      // flanks, the same reach as at LOD0. Below it the tawny flank and thigh at the shade the near
      // cards give them.
      let k = mix(
        shade(col.coat, 0.56),
        shade(back, 0.42),
        smooth(-0.3, 0.45, n[2]) * smooth(H * 0.55, H * 0.78, p[2]),
      );
      // The cream underside, shaded as the near belly fringe reads (× 0.7 the far groin and inner
      // thighs, flat cells facing down and back, read as a pale slab behind the hip).
      k = mix(k, shade(belly, 0.5), smooth(-0.35, -0.8, n[2]) * smooth(H * 0.36, H * 0.5, p[2]));
      // The cream chest, half strength: full cream on the far mesh's flat brisket cells read as a
      // pale slab before the near shoulder.
      // Forward of the shoulder joint only: every front-facing cell took it before, the far
      // thigh tube's front face and the foreleg tube's top among them (pale slabs on hip and
      // shoulder, D482).
      const chest =
        smooth(0.3, 0.8, n[0]) *
        smooth(H * 0.42, H * 0.56, p[2]) *
        smooth(fx - 0.02, fx + 0.06, p[0]);
      k = mix(k, shade(belly, 0.68), chest * smooth(H * 0.92, H * 0.76, p[2]) * 0.5);
      // The breeches' back face, under the tail: the far mesh's flat cells there face the key
      // and read as a pale slab behind the hip; the long dark guard hair of the breeches instead.
      k = mix(
        k,
        shade(back, 0.4),
        smooth(-0.45, -0.85, n[0]) * smooth(H * 0.4, H * 0.55, p[2]) * 0.7,
      );
      // The legs take their tawny below the elbow and stifle only: from the body down, the far
      // leg tubes' flat tops in the leg colour read as pale slabs on hip and shoulder (D482).
      const leg = smooth(H * 0.46, H * 0.3, p[2]) * smooth(0.02, 0.05, Math.abs(p[1]));
      k = mix(k, shade(legs, 0.38), leg);
      // The brush: the saddle's grizzle over its paint (its own pale tawny on the far tube's
      // flat faces read as a pale slab behind the hip), the dark tip still showing through.
      const brush = mix(shade(back, 0.5), [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], 0.4);
      k = mix(k, brush, onTail(p));
      // A tenth of the sculpt's own tone stays (form shading), more on the paws: the gaps between
      // the toes are in it.
      return shade(mix(k, c, 0.1 + 0.6 * smooth(H * 0.07, H * 0.05, p[2])), under(p, n));
    };
  },
  coat: (info) => {
    const H = info.bones.height;
    const rump = info.bones.tailRoot[0];
    const { rise, feather } = legHair(
      info.bones.legs.map((l) => l.joints),
      { height: H, radius: info.bones.limbR, edge: [0.24, 0.62] },
    );
    // The far locks: wherever they stand in the outline, and the brush all round. No shag down the
    // flanks: a 3 cm card hanging flat on the far flank read as a pale slab on hip and shoulder (D482).
    const at = (name: string): number =>
      info.bones.legs.find((l) => l.name === name)?.joints[0]?.[0] ?? 0;
    const outline = farOutline({ height: H, shoulder: at('fore'), hip: at('hind') });
    const far = (p: Vec3, n: Vec3): number =>
      Math.max(outline(p, n), smooth(rump, rump - 0.08, p[0]) * smooth(H * 0.25, H * 0.4, p[2]));
    const paw = (p: Vec3): number => smooth(H * 0.02, H * 0.13, p[2]);
    // Hair by hair the legs are more mixed than the trunk: dark guard hair over tawny wool. In one tone
    // their close cards melted into the hide.
    const [fine, coarse] = [grizzle(0.24), grizzle(0.55, 23)];
    return {
      density: 3300,
      // The legs wear a short close coat, two centimetres at the wrist and one on the toes.
      length: (p) =>
        0.01 + 0.01 * paw(p) + 0.006 * rise(p) + 0.012 * smooth(H * 0.5, H * 0.8, p[2]),
      // Half its length across: at 8.5 mm the cards covered half the hide, and between them the wolf was
      // painted clay.
      width: 0.017,
      // The whole animal down to the paws, chest and breeches included; only the belly between the
      // legs is left to its fringe.
      where: (p, n) =>
        smooth(H * 0.025, H * 0.06, p[2]) *
        Math.max(smooth(-0.7, -0.2, n[2]), smooth(0.25, 0.6, Math.abs(n[0]))),
      color: (p, skin) => mix(coarse(p, skin), fine(p, skin), rise(p)),
      // Shadowed roots, lit tips: each card a lock standing in the coat.
      tone: [0.78, 1.3],
      // Guard hair in clumped locks over the same skin, pale-tipped (the agouti band).
      // Long on the trunk, running out over the elbow and the stifle (6 cm locks down the legs read as
      // chaps, a ruled edge as trousers), with a feather behind the forearm and the shank.
      guard: {
        density: 1100,
        length: (p) => 0.012 + 0.012 * paw(p) + Math.max(0.036 * rise(p), 0.024 * feather(p)),
        width: 0.024,
        tone: [0.74, 1.45],
      },
      far: { density: 600, length: 0.07, width: 0.034, where: far },
    };
  },
  // A velvet of short cards over the face, so it reads as fur and not as painted plastic.
  groom: (info, lod) =>
    faceFur(info, lod, { density: 9000, length: [0.013, 0.03], width: 0.0065, grizzle: 0.3 }),
  // Locks 3.2 cm across (2.5 body cells), 6× as long, along the coat's lie.
  locks: { size: 0.032, strength: 0.4, seed: 41 },
  // The sourced 0.29 m coated width: no lock past 0.148 m off the midline.
  box: { y: 0.148 },
  whiskers: { count: 12, length: 0.075, radius: 0.0006, colour: [0.05, 0.045, 0.04], brow: 0 },
  // The cards carry the wear: each painted from the skin under its root (a matted streak darkens
  // whole cards, a clump), mud-clotted short on the paws, the regrowth along the scars a
  // little over half as long as the coat round it (at a third the shoulder read as bald there). Matted cards stay full length: shortened, they stood as stubs.
  cardWear: { mud: 0.8, scar: 0.6 },
  // Pale guard-hair tips catching the light.
  sheen: [0.12, 0.11, 0.09],
};

// Import demo assembly. The imported half is `head`: the cleaned, simplified scan — on the trim
// sheet with its colour in vertex colour ('sheet'), or keeping the scan's own UVs for the baked
// own-texture GLB ('own'). Everything else is code: eyeballs seated in the scan's sockets (placed
// by the scan's hm08 landmarks), a linen shirt, wool tunic and pinned cloak cut on the human bust's
// form (./outfit.ts), the shirt's neckband sized to the scan's neck as MEASURED on the mesh
// (./neck.ts: it sits on the skin all round; a socket for the `neck` joint) and a plinth. The scan's
// skin is on the shared pore strip.

import {
  type BuildContext,
  bakeAo,
  hex,
  type Mesh,
  merge,
  sculptField,
  type Vec3,
  valueNoise,
  weather,
} from '@developerz.ai/ts23d';
import { LINEN } from '../_lib/bust/cloth-strips.ts';
import { sewn } from '../_lib/bust/drape/tailor.ts';
import { bustForm } from '../_lib/bust/draped.ts';
import { type EyeSpec, eyes } from '../_lib/bust/eye.ts';
import { CUT_Z, L, TORSO } from '../_lib/bust/human/spec.ts';
import { plinth } from '../_lib/bust/plinth.ts';
import { torsoEdits } from '../_lib/bust/torso.ts';
import { browHairs } from '../_lib/face/brow-hairs.ts';
import { browCurve } from '../_lib/face/brow-line.ts';
import { lashes } from '../_lib/face/lashes.ts';
import { skinFront } from '../_lib/face/skin-front.ts';
import { onFineStrip, onSkin, SKIN_MATTE, SKIN_ROW } from '../_lib/face/skin-strip.ts';
import { collarMesh } from './collar.ts';
import { farHead, inkedHead } from './far.ts';
import { paintHair, splitHair } from './hair.ts';
import { neckAtSeam } from './neck.ts';
import { DYED, demoOutfit } from './outfit.ts';
import { HM08, SEAM_Z, TONE, toBust } from './scan-head.ts';
import { headLod } from './source.ts';

const PLINTH = hex('#3a3634');
const BROW_HAIR: Vec3 = [TONE.brow[0] * 0.6, TONE.brow[1] * 0.6, TONE.brow[2] * 0.6];
/** The torso's neck matched to the scan's (≈ 0.75 × its jaw width); a leaner build than the hero. */
const TORSO_I = { ...TORSO, neck: 0.05, mass: 0.22, shoulders: 0.16, armCut: 0.02 };

/** The scan has no brow relief, only a painted stripe: hairs over it (../_lib/face/brow-hairs.ts). They
 *  join the clothes' draw; as many as LOD0's triangles leave room for. */
function browsOn(ctx: BuildContext, skin: Mesh): Mesh {
  const brow = toBust(HM08.brow);
  const path = browCurve(
    {
      glabella: [brow[0] + 0.004, 0, brow[2]],
      brow,
      browOuter: toBust(HM08.browOuter),
      ridge: brow[2] + 0.002,
    },
    1,
  );
  const both = [...path, ...path.map((p): Vec3 => [p[0], -p[1], p[2]])];
  const hairs = browHairs({
    path,
    skin: skinFront(skin, toBust(HM08.centre)[0], both, 0.014),
    thick: 0.0032,
    color: BROW_HAIR,
    count: ctx.pick([42, 70, 0]),
    long: 0.011,
    wide: ctx.pick([0.0011, 0.0016, 0]),
    rng: ctx.rng.fork('brows'),
  });
  return onFineStrip(hairs, 'plain', 1);
}

export function buildImportDemo(ctx: BuildContext, mode: 'sheet' | 'own'): void {
  const lod = ctx.lod;
  const head = headLod(lod);
  // Collar: the shirt's rolled neckband round the collar plane, sized to the scan's neck (a socket
  // for it).
  const neck = neckAtSeam(headLod(0));
  const scuff = valueNoise(ctx.rng.fork('scuff'), { scale: 0.012, octaves: 2 });
  const torso = sculptField(torsoEdits(L, TORSO_I), { color: DYED.linen, mirror: 'y' }).field;
  const meshes: Record<string, Mesh> = {
    clothes: sewn(
      demoOutfit((p) => p[2] + 0.3 * p[0] - SEAM_Z).pieces({
        form: bustForm({ l: L, torso: TORSO_I }, torso),
        lod,
        s: 1,
        rng: ctx.rng.fork('outfit'),
        pick: (v) => ctx.pick([...v]),
      }),
    ),
    collar: onFineStrip(
      collarMesh(
        {
          ...neck,
          rx: neck.rx + 0.001,
          ry: neck.ry + 0.001,
          // On the skin all round: the neck's own outline plus a millimetre of clearance.
          outline: (a) => neck.outline(a) + 0.001,
          scuff,
          tube: 0.0065,
          seamZ: SEAM_Z,
          color: DYED.linen,
        },
        ctx.pick([64, 40, 10]),
        ctx.pick([12, 8, 3]),
      ),
      LINEN,
      1,
    ),
  };
  const stone = weather(
    ctx,
    { plinth: plinth(ctx, { radius: 0.13, top: CUT_Z, color: PLINTH }) },
    {
      name: 'plinth',
      seed: 5,
      age: 0.6,
      resolution: [0.03, 0.06, 0],
      groundBand: 0.03,
      under: [PLINTH[0] * 1.6, PLINTH[1] * 1.6, PLINTH[2] * 1.55],
      effects: {
        chips: { where: 'convex-edges', amount: 0.35 },
        dust: { where: 'up-facing', amount: 0.5, strength: 0.3 },
        mud: { where: 'ground-near & side-facing', amount: 0.4 },
      },
    },
  );
  const all = merge([...Object.values(meshes), stone.plinth, head]);
  const ao = (m: Mesh): Mesh =>
    lod < 2 ? bakeAo(m, { samples: ctx.pick([14, 9, 6]), radius: 0.08, strength: 0.45 }, all) : m;
  for (const [name, m] of Object.entries(meshes)) ctx.part(name, ao(m));
  ctx.part('plinth', stone.plinth);
  const eye: EyeSpec = {
    centre: toBust(HM08.eye),
    r: 0.0128,
    iris: 0.0058,
    upper: 0.25,
    lower: 0.12,
    lid: 0.002,
    colours: {
      sclera: [0.84, 0.82, 0.78],
      iris: [0.34, 0.3, 0.22],
      pupil: [0.03, 0.02, 0.02],
      wet: [0.8, 0.5, 0.5],
      caruncle: [0.8, 0.5, 0.5],
    },
  };
  // The scan's skin on the shared pore strip (micro relief, its own roughness) under a sheen.
  // The scan's cropped hair repainted as a hair mass, on the matte strip (./hair.ts).
  if (mode === 'sheet') {
    const painted = paintHair(lod === 2 ? farHead(head) : head, ctx.rng.fork('hair'));
    const split = lod === 2 ? splitHair(inkedHead(painted), 0) : splitHair(ao(painted));
    const skin = onSkin(split.skin);
    const hairs =
      lod < 2
        ? lashes(skin, [eye, { ...eye, centre: [eye.centre[0], -eye.centre[1], eye.centre[2]] }], {
            color: [0.018, 0.012, 0.009],
            count: ctx.pick([33, 0, 0]),
            steps: ctx.pick([18, 8, 0]),
          })
        : undefined;
    ctx.part('head', skin, { finish: 'skin' });
    if (hairs) ctx.part('lashes', hairs);
    if (lod < 2) ctx.part('brows', browsOn(ctx, skin));
    ctx.part('hair', onFineStrip(split.hair, SKIN_MATTE, SKIN_ROW));
  } else ctx.part('head', head);
  eyes(ctx, eye, {
    // (The far ball a bold iris on a few vertices, a little proud of the thinned lids.)
    cell: ctx.pick([0.0017, 0.0034, eye.r * 0.6]),
    finish: 'cornea',
    lidShadow: lod === 2 ? 0.3 : 0.55,
    proud: lod === 2 ? eye.r * 0.15 : 0,
    far: lod === 2,
  });
  // The scan's neck plugs into the collar on the seam plane (and on into the torso's neck).
  ctx.joint('neck', {
    from: 'head',
    to: 'collar',
    at: neck.centre,
    axis: [-0.287, 0, -0.958],
    kind: 'socket',
  });
}

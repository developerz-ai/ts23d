// Saltmarch Warden — the Accord's line infantry (ORIGINAL design, see README.md and
// ../rts_faction/README.md). The shared figure in bone ceramic armour: a sallet with a forward
// chevron crest and an amber visor slit (helmet.ts), layered team-colour pauldrons, breastplate,
// tassets and greaves (armour.ts), webbing and a power pack (load.ts), and the "sunlance" carbine (carbine.ts) at port arms:
// the right fist round its grip (a joint QA proves), the left round the shroud. Muzzle-flash emitter
// at the barrel tip. LOD2 stays under 380 triangles for crowds.

import {
  applyAffine,
  cross,
  defineAsset,
  frame,
  type Mesh,
  normalize,
  scale,
  add as sum,
  symmetric,
  type Vec3,
} from '@developerz.ai/ts23d';
import { FIGURE_SHADE, figure, turnHead } from '../_lib/rts/figure.ts';
import {
  band,
  CAKED,
  DUST,
  Kit,
  MUD,
  type Rule,
  restrip,
  role,
  teamWearOf,
  topDust,
  wearOf,
} from '../_lib/rts/finish.ts';
import { faceShade } from '../_lib/rts/head.ts';
import { type Hold, unitPose } from '../_lib/rts/skeleton.ts';
import {
  BONE,
  BONE_DARK,
  BONE_EDGE,
  BOOT,
  BRASS,
  CLOTH,
  GLOW,
  IRON,
  JACKET,
  LEATHER,
  SEAM,
  SLATE,
  TEAM,
  TEAM_PAINT_WORN,
  TEAM_VARIANTS,
  teamShade,
} from '../_lib/rts/style.ts';
import { type Add, armour } from './armour.ts';
import { carbine, HANDLE_R, HOLD_X, MUZZLE, SHROUD, shroudR } from './carbine.ts';
import { farMarks } from './far.ts';
import { crest, helmetShell, helmetTrim, visor } from './helmet.ts';
import { pack, webbing } from './load.ts';
import { scuffs } from './scuffs.ts';

/** Materials: ceramic armour and team plates, painted gunmetal, canvas, leather, aged brass. */
const RULES: readonly Rule[] = [
  role(BONE, 'plastic'),
  role(BONE_DARK, 'plastic'),
  role(BONE_EDGE, 'plastic'),
  role(SEAM, 'canvas'),
  role(TEAM, 'plastic'),
  role(teamShade(0.92), 'plastic'),
  role(SLATE, 'steel_painted'),
  role(IRON, 'steel_painted'),
  role(CLOTH, 'canvas'),
  role(LEATHER, 'leather'),
  role(BRASS, 'brass'),
];

/**
 * Port arms: the carbine diagonal across the chest, muzzle up by the left shoulder, grip low by the
 * right hip, its side to the front (the FRONT view reads the whole weapon). Barrel along D, the
 * grip's axis (the gun's "up") along U, both in the frontal plane.
 */
const GRIP: Vec3 = [0.25, -0.185, 0.985];
const D: Vec3 = normalize([0, 0.74, 0.67]);
const U: Vec3 = [0, -D[2], D[1]];
/** The gun's local frame at port arms: +X → D, +Y → rearward (the side against the chest), +Z → U. */
const PORT = frame(D, cross(U, D), U, GRIP);
/** A carbine-local point at port arms. */
export const onPort = (p: Vec3): Vec3 =>
  sum(GRIP, sum(sum(scale(D, p[0]), scale(cross(U, D), p[1])), scale(U, p[2])));
/** What the hands close round: the pistol grip, and the shroud from below. */
export const HOLDS: { readonly r: Hold; readonly l: Hold } = {
  r: { at: GRIP, axis: U, r: HANDLE_R, reach: [1, 0, 0] },
  l: { at: onPort([HOLD_X, 0, SHROUD.z]), axis: D, r: shroudR(HOLD_X), reach: [1, 0, 0] },
};

export const rts_soldier = defineAsset({
  name: 'rts_soldier',
  kind: 'character',
  description:
    'Saltmarch Warden: original RTS line infantry. Bone ceramic armour, team-colour pauldrons and crest, amber visor, sunlance carbine on the hand socket; 8 team liveries.',
  tags: ['rts', 'saltmarch', 'infantry', 'character', 'team-colour'],
  // Design envelope from the faction brief (an invented unit: the brief is the source).
  // As built at port arms (the carbine across the chest, not pointing forward).
  // Length and width are the design brief's figure in its port-arms carry pose (the carbine
  // across the chest sets both); the pauldron span is the body's own, which no pose changes.
  real: {
    length: 0.57,
    width: 0.8,
    height: 1.95,
    measures: [
      {
        label:
          'pauldron span: 0.51 m across the shoulders (ANSUR II) + 6.5 cm of sleeve and plate a side',
        axis: 'y',
        value: 0.64,
        parts: ['pauldron'],
        source: 'recipes/rts_faction/README.md (original design brief)',
      },
    ],
  },
  sources: [
    'recipes/rts_faction/README.md (original design brief: proportions, shape language, palette)',
  ],
  // LOD0 measured 8.3k: weather() splits edges past 16 cm so chips, dust and mud have vertices.
  budget: { triangles: [9800, 3000, 380] },
  paint: TEAM_PAINT_WORN,
  variants: TEAM_VARIANTS,
  // Saltmarch lamps glow at 1.2 across the RTS set: lit amber, not blown to white.
  glow: [{ parts: ['visor', 'rifle_cell'], color: GLOW, strength: 1.2 }],
  gaps: [
    { parts: ['thigh_l', 'thigh_r'], why: 'stance: the legs stand apart' },
    { parts: ['shin_l', 'shin_r'], why: 'stance: the legs stand apart' },
    { parts: ['boot_l', 'boot_r'], why: 'stance: the legs stand apart' },
    { parts: ['greave_l', 'greave_r'], why: 'stance: the legs stand apart' },
  ],
  // Measured, not wished: at RTS scale a planted trooper reads 'stable'; small units carry dense
  // kit everywhere, so the calm-surface floor is 20%, not the 25% hero default.
  art: { focal: ['helmet', 'visor', 'crest'], shape: 'stable', grounded: true, restShare: 0.2 },
  checks: [symmetric('pauldron_l', 'pauldron_r', 'y')],
  build(ctx) {
    const lod = ctx.lod;
    const kit = new Kit();
    const add: Add = (name, m, opts) => kit.add(name, restrip(m, RULES), opts);
    const pts = figure(kit, lod, {
      suit: CLOTH,
      // Far away the jacket and its plates are one body, its back and sides painted (`farMarks`).
      torso:
        lod === 2
          ? { cut: 'cuirass', color: BONE, strip: 'plastic' }
          : { cut: 'cuirass', color: JACKET, strip: 'canvas' },
      boots: BOOT,
      hands: LEATHER,
      right: HOLDS.r,
      left: HOLDS.l,
      // Each Warden stands and looks his own way (D597): stance and head turn from the seed.
      pose: unitPose(ctx.rng.fork('pose')),
    });
    // The helmet, visor and crest turn with the head.
    const onHead: Add = (name, m, opts) => add(name, turnHead(m, pts.pose.headYaw), opts);
    onHead('helmet', helmetShell(lod));
    const face = visor(lod);
    if (face.frame) onHead('visor_frame', face.frame);
    onHead('visor', face.slit);
    if (lod < 2) onHead('helmet_trim', helmetTrim(lod));
    onHead('crest', crest(lod), { paint: 'team' });
    armour(add, lod, pts);
    webbing(add, lod, pts);
    pack(add, lod, pts.back);
    // The carbine rides the right-hand socket: grip centre at the fist, muzzle up to the left.
    ctx.socket('hand_r_socket', {
      kind: 'mount',
      at: GRIP,
      dir: [1, 0, 0],
      data: { weapon: 'sunlance' },
    });
    const gun = carbine(lod);
    const pose = (m: Mesh): Mesh => applyAffine(m, PORT);
    add('rifle_grip', pose(gun.grip));
    add('rifle', pose(gun.body));
    // A part of its own: the grip joint measures the whole part it holds, and the receiver is no handle.
    add('rifle_shroud', pose(gun.shroud));
    add('rifle_cell', pose(gun.cell));
    if (gun.sling) add('rifle_sling', pose(gun.sling));
    ctx.joint('grip_r', { from: 'hand_r', to: 'rifle_grip', at: GRIP, axis: U, kind: 'grip' });
    ctx.joint('grip_l', {
      from: 'hand_l',
      to: 'rifle_shroud',
      at: HOLDS.l.at,
      axis: D,
      kind: 'grip',
    });
    ctx.emitter('muzzle', {
      kind: 'muzzle',
      at: onPort(MUZZLE),
      dir: D,
      rate: 120,
      life: 0.08,
      size: [0.08, 0.25],
      color: [1, 0.75, 0.35],
      speed: 2,
      spreadDeg: 12,
      when: 'event',
    });
    if (lod === 2) farMarks(kit, pts);
    // Caked brine mud up the boots and shins, splashes on the knee guards; salt dust on the
    // shoulders, helmet and pack tops (after weathering, so nothing paints over them).
    kit.post(
      (n) => /^(boot|shin|greave)_/.test(n),
      (m) =>
        // Pale dried mud to mid-shin, wet and dark at the soles.
        band(
          band(m, { top: 0.52, full: 0.12, color: CAKED, k: 0.9 }, 0.06),
          { top: 0.12, full: 0.02, color: MUD, k: 0.75 },
          0.02,
        ),
    );
    kit.post(
      (n) => /^(torso|helmet|helmet_trim|pack|chest_plates|webbing)$/.test(n),
      (m) => topDust(m, 1.2, DUST, 0.55),
    );
    // Grime where he goes prone: brine mud smeared up the belly plates and the pack's foot.
    kit.post(
      (n) => /^(torso|chest_plates|pack)$/.test(n),
      (m) => band(m, { top: 1.42, full: 1.12, color: MUD, k: 0.5 }, 0.08),
    );
    // The visor throws its shade on the face under it.
    kit.post(
      (n) => n === 'head',
      (m) => faceShade(m, -0.026),
    );
    if (lod < 2) scuffs(kit, lod, pts, ctx.rng.fork('scuffs'));
    // Measured wear on everything but skin, lenses and team plates: chipped ceramic edges,
    // salt dust on the tops, brine mud up the boots.
    const bare = new Set(['head', 'neck', 'visor', 'rifle_cell']);
    const hard =
      /^(boot|helmet|chest_plates|greave|elbow|gauntlet|tasset|rifle$|rifle_shroud$|pack$)/;
    // A line trooper back from the salt marsh: brine mud to mid-shin, chipped and scuffed knee
    // guards and gauntlets (where he kneels and grips), salt dust on the shoulders.
    const unit = wearOf('unit', 'warden', 41);
    const cloth = wearOf('cloth', 'warden_kit', 42);
    kit.commit(
      ctx,
      [
        {
          // Team plates (wear slot): pauldron rims and the crest knocked to bare steel where they
          // hit doors and rifles, salt dust on the tops; kept in every livery.
          painted: true,
          // Near only: on LOD1's coarse plates the chips' cut borders cost more triangles than
          // the mid-distance view can show.
          wear: teamWearOf('warden_team', 43, [0, 0, 0], { chips: 0, dust: 0.05, read: 'close' }),
          pick: (n) => lod === 0 && /^pauldron_[lr]$/.test(n),
        },
        {
          // The pack's flap is one flat sheet: chips of the size its corners are knocked by.
          painted: true,
          wear: teamWearOf('warden_flap', 45, [0, 0, 0], { chips: 0, dust: 0.05, read: 'close' }),
          pick: (n) => lod === 0 && n === 'pack_flap',
        },
        {
          // The crest and chest stripe are the team read: a few chips, no dust.
          painted: true,
          wear: teamWearOf('warden_crest', 44, [0, 0, 0], { chips: 0.08, dust: 0, read: 'close' }),
          pick: (n) => lod < 2 && /^(crest|chest_stripe)$/.test(n),
        },
        {
          wear: {
            ...unit,
            groundBand: 0.5,
            ...(lod < 2 ? { touched: ['greave_*', 'gauntlet_*', 'elbow_*'] } : {}),
            effects: {
              ...unit.effects,
              chips: { where: 'convex-edges', amount: 0.15, strength: 0.8 },
              ...(lod < 2
                ? { scratches: { where: 'touched', amount: 0.3, color: MUD, strength: 0.7 } }
                : {}),
              mud: { where: 'ground-near', amount: 0.7, color: MUD, strength: 0.95 },
            },
          },
          pick: (n) => hard.test(n),
        },
        {
          wear: {
            ...cloth,
            groundBand: 0.6,
            effects: {
              ...cloth.effects,
              mud: { where: 'ground-near', amount: 0.7, color: MUD, strength: 0.75 },
            },
          },
          pick: (n) => !bare.has(n),
        },
      ],
      lod < 2 ? FIGURE_SHADE : undefined,
    );
  },
});

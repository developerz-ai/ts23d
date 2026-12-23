// Saltmarch Delver — the Accord's worker (ORIGINAL design, see README.md and
// ../rts_faction/README.md). The same body as the Warden, but round and loose where the soldier is
// plated: a quilted coat flared to mid-thigh under a waxed apron, a team-colour hard hat with amber
// goggles (headgear.ts), a frame pack with a team lid and a sunstone pick held in both fists (tools.ts;
// a grip joint per hand). From the RTS camera the coat's bell, the pack and the hat say "worker".

import {
  defineAsset,
  hex,
  type Mesh,
  normalize,
  type Vec3,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { type FarFace, marked, without } from '../_lib/rts/far-marks.ts';
import { FIGURE_SHADE, figure, turnHead } from '../_lib/rts/figure.ts';
import {
  band,
  CAKED,
  DUST,
  GRIME,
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
import { shadeFolds } from '../_lib/rts/skirt.ts';
import {
  BOOT,
  BRASS,
  CLOTH,
  GLOW,
  IRON,
  LEATHER,
  SLATE,
  TEAM,
  TEAM_PAINT_WORN,
  TEAM_VARIANTS,
  teamShade,
} from '../_lib/rts/style.ts';
import {
  chinStrap,
  farFace,
  farGoggles,
  features,
  goggles,
  HAIR,
  hardHat,
  hatRidge,
} from './headgear.ts';
import { type Add, ASH, backpack, CABLE, pick, TARP } from './tools.ts';
import { WIPES, wiped } from './wipes.ts';
import { COLLAR, KERCHIEF, WAXED, workwear } from './workwear.ts';

/** The pick carried across the body: grip low by the right hip, shaft up to the left shoulder. */
const HANDLE_R = 0.018;
const AXIS: Vec3 = normalize([0, 0.66, 0.75]);
const RIGHT: Hold = { at: [0.25, -0.185, 0.985], axis: AXIS, r: HANDLE_R, reach: [1, 0, 0] };
/** The left hand 0.36 m up the shaft. */
const LEFT: Hold = {
  ...RIGHT,
  at: [RIGHT.at[0], RIGHT.at[1] + AXIS[1] * 0.36, RIGHT.at[2] + AXIS[2] * 0.36],
};
/** The quilted coat: a paler, yellower canvas than the trousers. */
const COAT: Vec3 = [CLOTH[0] * 1.15, CLOTH[1] * 1.0, CLOTH[2] * 0.72];

/** Work trousers: dark drill under the pale coat, so the two halves of him part at any distance. */
const DRILL: Vec3 = hex('#46423a');

/** Materials: hard-hat plastic, painted pack shell, cast-iron tools, oak handles, brass, cable. */
const RULES: readonly Rule[] = [
  role(TEAM, 'plastic'),
  role(teamShade(0.62), 'plastic'),
  role(SLATE, 'steel_painted'),
  role(IRON, 'iron_cast'),
  role(LEATHER, 'leather'),
  role(WAXED, 'canvas'),
  role(COLLAR, 'canvas'),
  role(BRASS, 'brass'),
  role(ASH, 'oak'),
  role(CABLE, 'rubber'),
  role(TARP, 'canvas'),
];

const CROWN = 0.014;
/** What of the far thighs is under the coat altogether. */
const inside = ({ at }: FarFace): boolean => at.every((p) => p[2] > 0.84);
/** `m` drawn in toward the upright through `axis` where it is under the coat, to `k` of its width, and
 *  lit by the faces it then has. */
function slimmed(m: Mesh, axis: Vec3, k: number): Mesh {
  const positions = m.positions.slice();
  for (let v = 0; v < positions.length; v += 3)
    if ((positions[v + 2] ?? 0) > 0.8)
      for (const c of [0, 1] as const)
        positions[v + c] = axis[c] + k * ((positions[v + c] ?? 0) - axis[c]);
  return weightedNormals({ ...m, positions }, { hardAngle: 120 });
}

/** The far skull's flat crown raised into the hat, which is a dome and stood clear of it. */
function crowned(m: Mesh, eyes: number): Mesh {
  const positions = m.positions.map((p, i) => (i % 3 === 2 && p > eyes + 0.08 ? p + CROWN : p));
  return { ...m, positions };
}

export const rts_worker = defineAsset({
  name: 'rts_worker',
  kind: 'character',
  description:
    'Saltmarch Delver: original RTS worker. Padded work suit, team-colour cap and pack lid, amber goggles, tool backpack and a sunstone pick on a grip joint; 8 team liveries.',
  tags: ['rts', 'saltmarch', 'worker', 'character', 'team-colour'],
  // Design envelope from the faction brief (an invented unit: the brief is the source).
  // As built with the pick carried across the body.
  // Length and width are the design brief's figure in its work pose (the pick carried across the
  // body sets both); boot sole to cap crown is the body's own, which no pose changes.
  real: {
    length: 0.64,
    width: 0.75,
    height: 1.83,
    measures: [
      {
        label: 'standing height, boot sole to cap crown (design brief)',
        axis: 'z',
        value: 1.83,
        parts: ['boot', 'cap'],
        source: 'recipes/rts_faction/README.md (original design brief)',
      },
    ],
  },
  sources: [
    'recipes/rts_faction/README.md (original design brief: proportions, shape language, palette)',
  ],
  // LOD0 measured 8.1k: weather() splits edges past 16 cm so the wear has vertices.
  budget: { triangles: [9800, 3000, 380] },
  paint: TEAM_PAINT_WORN,
  variants: TEAM_VARIANTS,
  // Saltmarch lamps glow at 1.2 across the RTS set: lit amber, not blown to white.
  glow: [{ parts: ['goggles', 'tool_gem'], color: GLOW, strength: 1.2 }],
  gaps: [
    { parts: ['thigh_l', 'thigh_r'], why: 'stance: the legs stand apart' },
    { parts: ['shin_l', 'shin_r'], why: 'stance: the legs stand apart' },
    { parts: ['boot_l', 'boot_r'], why: 'stance: the legs stand apart' },
  ],
  // Measured: the team cap + goggles hold the head's contrast; a planted figure reads 'stable'.
  art: { focal: ['cap', 'goggles'], shape: 'stable', grounded: true, restShare: 0.2 },
  build(ctx) {
    const lod = ctx.lod;
    const kit = new Kit();
    const add: Add = (name, m, opts) => kit.add(name, restrip(m, RULES), opts);
    const pts = figure(kit, lod, {
      suit: CLOTH,
      trousers: DRILL,
      torso: { cut: 'coat', color: COAT, strip: 'canvas' },
      boots: BOOT,
      hands: LEATHER,
      sleeves: 1.1,
      right: RIGHT,
      left: LEFT,
      // Each Delver stands and looks his own way (D597): stance and head turn from the seed.
      pose: unitPose(ctx.rng.fork('pose')),
    });
    // Hat, goggles and face turn with the head.
    const onHead: Add = (name, m, opts) => add(name, turnHead(m, pts.pose.headYaw), opts);
    onHead('cap', hardHat(lod), { paint: 'team' });
    if (lod < 2) {
      onHead('cap_ridge', hatRidge(lod), { paint: 'team' });
      const g = goggles(lod);
      onHead('goggles', g.lenses);
      onHead('goggle_strap', g.frame);
      onHead('face', features(lod));
      if (lod === 0) onHead('chin_strap', chinStrap());
    } else {
      onHead('goggles', farGoggles());
      onHead('face', farFace());
      // Cropped hair behind and his long gloves: faces of what is under them.
      const glove = role(LEATHER, 'canvas').color ?? LEATHER;
      const { head, legs } = pts;
      kit.post(
        (n) => n === 'head',
        (m) =>
          marked(
            crowned(m, head[2]),
            HAIR,
            ({ at }) => at.filter((p) => p[0] < head[0]).length >= 2,
          ),
      );
      kit.post(
        (n) => /^arm_[lr]_fore$/.test(n),
        (m) => marked(m, glove, () => true),
      );
      // The tops of his thighs are inside the coat, and stood out through its hips.
      for (const k of ['l', 'r'] as const)
        kit.post(
          (n) => n === `thigh_${k}`,
          (m) => slimmed(without(m, inside), legs[k].hip, 0.55),
        );
    }
    workwear(add, lod, pts);
    backpack(add, lod, pts.back);
    pick(add, lod, RIGHT);
    ctx.socket('hand_r_socket', {
      kind: 'mount',
      at: RIGHT.at,
      dir: AXIS,
      data: { tool: 'pick' },
    });
    for (const [name, hand, h] of [
      ['grip_r', 'hand_r', RIGHT],
      ['grip_l', 'hand_l', LEFT],
    ] as const)
      ctx.joint(name, { from: hand, to: 'tool_handle', at: h.at, axis: AXIS, kind: 'grip' });
    // Dust where the pick strikes (engine fires it on a work cycle).
    ctx.emitter('work_dust', {
      kind: 'dust',
      at: [RIGHT.at[0] + 0.2, RIGHT.at[1], 0.05],
      rate: 30,
      life: 0.8,
      size: [0.05, 0.3],
      when: 'event',
    });
    // The apron is what he wipes his hands on: dark from the belly down.
    kit.post(
      (n) => n === 'apron',
      (m) => band(m, { top: 1.3, full: 0.95, color: GRIME, k: 0.55 }, 0.1),
    );
    // Caked brine mud up the shins (he kneels on the pads), salt dust over the shoulders, the
    // pack and the tarp: after weathering, so nothing paints over them.
    kit.post(
      (n) => /^(boot|shin|knee_pad)_/.test(n),
      (m) =>
        // Pale dried mud to mid-shin, wet and dark at the soles.
        band(
          band(m, { top: 0.4, full: 0.1, color: CAKED, k: 0.8 }, 0.06),
          { top: 0.12, full: 0.02, color: MUD, k: 0.75 },
          0.02,
        ),
    );
    kit.post(
      (n) => /^(torso|arm_[lr]_upper|pack|tarp_roll|straps|shovel)$/.test(n),
      (m) => topDust(m, 1.15, DUST, 0.6),
    );
    // The brim shades his face, the eyes, brows and moustache laid on it as well.
    kit.post(
      (n) => /^(head|face)$/.test(n),
      (m) => faceShade(m, 0.036),
    );
    // The folds' valleys lie in their own shade, near and at mid distance.
    kit.post(
      (n) => /^(coat_skirt|apron)$/.test(n),
      (m) => (lod === 2 ? m : shadeFolds(m)),
    );
    // And where he wipes them. Far off no hand shows.
    kit.post(
      (n) => n === 'apron',
      (m) => (lod === 0 ? wiped(m, WIPES, CAKED) : m),
    );
    // Far, the neckerchief is the neck's own colour: no triangle is left for cloth, and bare skin shone
    // out between coat and cap.
    if (lod === 2)
      kit.post(
        (n) => n === 'neck',
        (m) => ({ ...m, colors: m.colors.map((_, i) => KERCHIEF[i % 3] ?? 0) }),
      );
    // Measured wear: scuffed edges (dented pack corners, a chipped pick head), mud up the boots.
    const bare = new Set(['head', 'neck', 'goggles', 'tool_gem', 'face']);
    const hard = /^(boot|pack$|cap|tool_head|helmet|shovel)/;
    const unit = wearOf('unit', 'delver', 23);
    const cloth = wearOf('cloth', 'delver_kit', 24);
    kit.commit(
      ctx,
      [
        {
          // The team hard hat and pack lid (wear slot): a scuffed rim and visor and fine scratches
          // to the bare shell, sized for the part (not the hero framing, which made the chips
          // blotches a third of the dome); they keep their colour in every livery.
          painted: true,
          wear: teamWearOf('delver_team', 25, [0, 0, 0], {
            chips: 0.16,
            dust: 0,
            scratches: 0.08,
            read: 'close',
          }),
          pick: (n) => lod < 2 && n === 'cap',
        },
        {
          // The lid is a box of a few large faces: a chip there was a grey wedge from edge to edge.
          painted: true,
          wear: teamWearOf('delver_lid', 26, [0, 0, 0], { chips: 0, dust: 0 }),
          pick: (n) => lod < 2 && n === 'pack_lid',
        },
        {
          wear: {
            ...unit,
            groundBand: 0.35,
            effects: {
              ...unit.effects,
              chips: { where: 'convex-edges', amount: 0.28, strength: 0.9 },
              mud: { where: 'ground-near', amount: 0.75, color: MUD, strength: 0.95 },
            },
          },
          pick: (n) => hard.test(n),
        },
        {
          wear: {
            ...cloth,
            groundBand: 0.6,
            ...(lod < 2 ? { touched: ['knee_pad_*'] } : {}),
            effects: {
              ...cloth.effects,
              mud: { where: 'ground-near', amount: 0.75, color: MUD, strength: 0.85 },
              ...(lod < 2
                ? { scratches: { where: 'touched', amount: 0.6, color: MUD, strength: 0.8 } }
                : {}),
            },
          },
          pick: (n) => !bare.has(n),
        },
      ],
      lod < 2 ? FIGURE_SHADE : undefined,
    );
  },
});

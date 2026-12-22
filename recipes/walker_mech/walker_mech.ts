// A two-legged log carrier, 4 m tall (dossier and design intent: README.md). It straddles its load and
// rolls a 3 t battery over whichever foot is standing. Everything hangs from `hull`; legs, rams and
// battery are nodes the `walk`, `kneel` and `stand` clips move.

import {
  type BuildContext,
  bakeAo,
  defineAsset,
  type Mesh,
  merge,
  place,
  touches,
  translate,
  type Vec3,
} from '@developerz.ai/ts23d';
import { ballast } from './ballast.ts';
import { bridge, HANGER } from './bridge.ts';
import { cabGlass, cabShell, door, doorGlass, HINGE } from './cab.ts';
import { LAMP_AT, lenses } from './cab-outside.ts';
import { interior, SEAT } from './cab-seat.ts';
import * as far from './far.ts';
import { ankle, sole } from './foot.ts';
import { grapple, logs } from './grapple.ts';
import { shin, thigh } from './leg.ts';
import { walkerClips } from './motion.ts';
import {
  ANKLE_AT,
  at3,
  BALLAST,
  HIP,
  KNEE_AT,
  type Lod,
  RAMS,
  REST,
  SIDES,
  STEPS,
  tag,
} from './plan.ts';
import { FAN, fan, powerUnit } from './power.ts';
import { barrel, laid, rod } from './ram.ts';

const ICM = 'https://www.directindustry.com/prod/icm-srl/product-4621417-2839700.html';
const BRIEF = 'design brief, README.md';
const STEEL_KG = 7850;

/** Shadow kept where pieces meet; the renderer adds the rest. */
const SHADE = { samples: 14, radius: 0.35, strength: 0.55, ground: false } as const;

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function build(ctx: BuildContext): void {
  const { lod, rng } = ctx;
  const root: Vec3 = [0, 0, HIP.z];
  ctx.group('hull', { at: root });
  /** Asset-space geometry hung on a node whose pivot is at `pivot`. */
  const own = (m: Mesh, pivot: Vec3): Mesh => translate(m, [-pivot[0], -pivot[1], -pivot[2]]);
  const dim = (m: Mesh, by: readonly Mesh[]): Mesh =>
    lod === 0 ? bakeAo(m, SHADE, merge([...by])) : m;

  // What does not move against the bridge.
  const near = lod < 2;
  const frame = near ? bridge(lod) : far.farBridge();
  const cab = near ? cabShell(lod) : far.farCab();
  const power = near ? powerUnit(lod) : far.farPower();
  const seat = lod === 2 ? null : interior(lod);
  const still = [frame, cab, power, ...(seat ? [seat] : [])];
  const sheet = (thick: number) => ({ density: STEEL_KG, shell: thick });
  ctx.part('bridge', own(dim(frame, still), root), { parent: 'hull', ...sheet(0.007) });
  ctx.part('cab', own(dim(cab, still), root), { parent: 'hull', ...sheet(0.003) });
  ctx.part('power', own(dim(power, still), root), { parent: 'hull', density: 700 });
  ctx.group('door', { at: minus(HINGE, root), parent: 'hull' });
  // Far off the cab is one block, and what is inside or see-through is left out.
  if (seat) ctx.part('interior', own(dim(seat, still), root), { parent: 'hull', density: 300 });
  if (near) {
    ctx.part('cab_glass', own(cabGlass(lod), root), { parent: 'hull', surface: 'glass' });
    ctx.part('lamps', own(lenses(lod), root), { parent: 'hull' });
    ctx.part('door_leaf', own(dim(door(lod), still), HINGE), { parent: 'door', ...sheet(0.003) });
    ctx.part('door_glass', own(doorGlass(lod), HINGE), { parent: 'door', surface: 'glass' });
  }
  ctx.part('fan', near ? fan(lod) : far.farFan(), {
    parent: 'hull',
    at: minus(FAN, root),
    motion: { kind: 'spin', axis: [1, 0, 0], rps: 6 },
    clearOf: ['power'],
  });

  ctx.group('ballast', { at: [0, 0, BALLAST.z - HIP.z], parent: 'hull' });
  ctx.part('battery', near ? ballast(lod) : far.farBattery(), { parent: 'ballast', density: 4850 });

  ctx.group('grapple', { at: minus(HANGER, root), parent: 'hull' });
  ctx.part('grapple_iron', own(near ? dim(grapple(lod), []) : far.farGrapple(), HANGER), {
    parent: 'grapple',
    ...sheet(0.01),
  });
  ctx.part('load', own(near ? logs(rng.fork('logs'), lod) : far.farLogs(), HANGER), {
    parent: 'grapple',
    density: 850,
  });

  for (const s of SIDES) leg(ctx, s, lod);

  ctx.socket('seat', { kind: 'seat', at: minus(SEAT, root), parent: 'hull' });
  ctx.socket('camera', { kind: 'camera', at: [1.05, 0, 3.0 - HIP.z], parent: 'hull' });
  ctx.socket('load_point', {
    kind: 'attach',
    at: [0, 0, -1.26],
    dir: [0, 0, -1],
    parent: 'grapple',
  });
  ctx.socket('step', {
    kind: 'interact',
    at: [0.98, 0.7, STEPS[0] - HIP.z],
    dir: [0, 1, 0],
    parent: 'hull',
  });
  ctx.socket('charge', {
    kind: 'interact',
    at: [-0.2, 0.5, 0.45],
    dir: [0, 1, 0],
    parent: 'ballast',
  });
  for (const [i, at] of LAMP_AT.entries())
    ctx.socket(`light_${i === 0 ? 'l' : 'r'}`, {
      kind: 'light',
      at: minus(at, root),
      dir: [0.976, 0, -0.218],
      parent: 'hull',
    });
}

/** One leg: bones from the hip down, each ram's barrel on the upper bone and its rod in the barrel. */
function leg(ctx: BuildContext, s: 1 | -1, lod: Lod): void {
  const n = tag(s);
  const near = lod < 2;
  /** Built for the left; the right one is its mirror image. */
  const side = (m: Mesh): Mesh => (s > 0 ? m : place(m, { scale: [1, -1, 1] }));
  const hip = at3([0, HIP.z], s * HIP.y);
  const knee = at3(KNEE_AT, s * HIP.y);
  const foot = at3(ANKLE_AT, s * HIP.y);
  const pivot = { hull: [0, 0, HIP.z] as Vec3, thigh: hip, shin: knee, foot };
  const sheet = (thick: number) => ({ density: STEEL_KG, shell: thick });

  ctx.group(`thigh_${n}`, { at: minus(hip, pivot.hull), parent: 'hull' });
  ctx.part(
    `thigh_box_${n}`,
    place(side(near ? thigh(lod) : far.farThigh()), { pitch: REST.thigh }),
    {
      parent: `thigh_${n}`,
      ...sheet(0.007),
    },
  );
  ctx.group(`shin_${n}`, { at: minus(knee, hip), parent: `thigh_${n}` });
  ctx.part(`shin_box_${n}`, place(side(near ? shin(lod) : far.farShin()), { pitch: REST.shin }), {
    parent: `shin_${n}`,
    ...sheet(0.007),
  });
  ctx.group(`foot_${n}`, { at: minus(foot, knee), parent: `shin_${n}` });
  ctx.part(`ankle_${n}`, side(near ? ankle(lod) : far.farAnkle()), {
    parent: `foot_${n}`,
    ...sheet(0.008),
  });
  ctx.group(`sole_${n}`, { parent: `foot_${n}` });
  ctx.part(`pads_${n}`, side(near ? sole(lod) : far.farSole()), {
    parent: `sole_${n}`,
    ...sheet(0.009),
  });

  for (const r of RAMS) {
    const long = r.barrel * 0.86;
    const [from, to] = [at3(r.from, s * HIP.y), at3(r.to, s * HIP.y)];
    const parent = r.on === 'hull' ? 'hull' : `${r.on}_${n}`;
    ctx.group(`${r.name}_${n}`, { at: minus(from, pivot[r.on]), parent });
    ctx.part(`${r.name}_tube_${n}`, laid(near ? barrel(r, lod) : far.farBarrel(r), r), {
      parent: `${r.name}_${n}`,
      ...sheet(0.01),
    });
    const slide = `${r.name.replace('ram', 'rod')}_${n}`;
    ctx.group(slide, { at: minus(to, from), parent: `${r.name}_${n}` });
    ctx.part(`${slide}_steel`, laid(near ? rod(r, long, lod) : far.farRod(r, long), r), {
      parent: slide,
      density: STEEL_KG,
    });
  }
}

export const walker_mech = defineAsset({
  name: 'walker_mech',
  description:
    'two-legged forestry walker: a bridge on legs that straddles its logs and rolls its battery over the standing foot',
  kind: 'vehicle',
  tags: ['mech', 'walker', 'robot', 'forestry', 'industrial', 'sci-fi', 'vehicle', 'animated'],
  sources: [
    ICM,
    'https://en.wikipedia.org/wiki/Excavator',
    'https://en.wikipedia.org/wiki/Straddle_carrier',
  ],
  license: 'MIT',
  budget: { triangles: [92000, 18500, 1100], draws: 40 },
  real: {
    length: 3.1,
    width: 2.56,
    height: 4.0,
    measures: [
      { label: 'height', axis: 'z', value: 4.0, parts: ['cab', 'pads_l', 'pads_r'], source: BRIEF },
      {
        label: 'hip pins apart',
        axis: 'y',
        value: 2.04,
        between: ['thigh_box_l', 'thigh_box_r'],
        source: BRIEF,
      },
      { label: 'foot length', axis: 'x', value: 1.22, parts: ['pads_l'], source: BRIEF },
      { label: 'foot width', axis: 'y', value: 1.14, parts: ['pads_l'], source: BRIEF },
      { label: 'log length', axis: 'x', value: 3.08, parts: ['load'], source: BRIEF },
      {
        label: 'over the feet',
        axis: 'y',
        value: 2.56,
        parts: ['pads_l', 'pads_r'],
        source: BRIEF,
      },
    ],
  },
  checks: [
    touches('bridge', 'cab', 0.004),
    touches('power', 'bridge', 0.004),
    touches('battery', 'bridge', 0.004),
    touches('grapple_iron', 'bridge', 0.004),
    touches('load', 'grapple_iron', 0.02),
  ],
  glow: [{ parts: ['lamps'], strength: 2 }],
  clips: walkerClips(),
  hero: { azDeg: -38, elDeg: 12, fovDeg: 30 },
  build,
});

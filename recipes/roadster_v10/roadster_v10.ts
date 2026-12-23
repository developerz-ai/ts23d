// Roadster V10 — an original front-mid-engine V10 two-seat roadster: 4.46 × 1.94 × 1.235 m,
// 2.51 m wheelbase, 295/30 ZR18 + 355/30 ZR19 tyres, 8.4 L 90° V10 under a clamshell hood
// hinged at the cowl. Origin mid-wheelbase on the ground, +X front, +Y left. Dossier: ./README.md.
// This file wires the modules: body/ (surface, panels, details), wheels/, chassis/, engine/,
// interior/, lights/. `roadster_v10_open` is the same build with hood, doors and trunk baked open.

import {
  type Check,
  clear,
  defineFamily,
  type IntendedGap,
  type Lod,
  type Measure,
  type Mesh,
  merge,
  symmetric,
} from '@developerz.ai/ts23d';
import { hidden } from '../_lib/hidden.ts';
import { body, hinges } from './body/body.ts';
import {
  badges,
  doorHandle,
  doorJambs,
  fuelDoor,
  gills,
  hoodVent,
  mirror,
  mouth,
  rearBlackout,
  rearPlate,
  splitter,
  stripes,
  trunkBadge,
  windscreen,
  wipers,
} from './body/details.ts';
import { roadSpatter } from './body/film.ts';
import { hingeParts } from './body/hinges.ts';
import {
  bayPan,
  deckLip,
  innerWings,
  noseFlange,
  nosePlate,
  thresholds,
  trunkWell,
} from './body/lining.ts';
import {
  HOOD_VENT,
  quality,
  region,
  X_HOOD_FRONT,
  X_HOOD_REAR,
  X_TAIL_SHUT,
} from './body/panels.ts';
import { bodySurface, sAtX, U } from './body/shape.ts';
import { CORNERS, corner } from './chassis/points.ts';
import { structure } from './chassis/structure.ts';
import { suspension } from './chassis/suspension.ts';
import { BODY_WIDTH, HEIGHT, LENGTH, R_F, R_R, TRACK_F, TRACK_R, WHEELBASE } from './dims.ts';
import { powertrain } from './engine/engine.ts';
import { doorCard } from './interior/cabin.ts';
import { cockpit } from './interior/interior.ts';
import { C, LIVERY } from './lib/colors.ts';
import { bothSides, bx, DEG, rotateAbout, shift, sub, turned } from './lib/geo.ts';
import { bayGrime, settled } from './lib/wear.ts';
import { addLamps } from './lights/lamps.ts';
import { addCorner } from './wheels/corner.ts';

interface Params {
  /** 0 closed … 1 fully open (hood, doors, trunk baked in that pose). */
  readonly open: number;
}

const FUEL_DEG = 85;

const lod0 =
  (c: Check): Check =>
  (a) =>
    a.lod === 0 ? c(a) : [];

/**
 * True contacts of the closed clamshell, kept after the clashes gate swept hinged panels to
 * millimetres (D23): the bay, ancillaries and stripes sit < 2 cm under the closed skin; the pivot
 * pins turn the gooseneck arms. The hood hinges at the cowl and lifts its nose, so nothing ahead
 * of it needs listing.
 */
const HOOD_CLEAR = [
  // Shut-line neighbours, 4.5 mm from the hood's edge all the way along it.
  'fender_l',
  'fender_r',
  'cowl',
  'engine_bay',
  'bay_ancillaries',
  'body_stripes',
  'hinges',
] as const;

/** True contacts of the closed trunk lid (< 2 cm), plus the roll hoops and stripes in the open pose. */
const TRUNK_CLEAR = [
  'quarter_l',
  'quarter_r',
  'rear_deck',
  'roll_hoops',
  'body_stripes',
  'hinges',
] as const;

/** Luggage tub under the trunk lid: floor, walls and the drip channel round the opening. */
function trunkTub(lod: Lod): Mesh {
  const parts: Mesh[] = [
    bx([-2.0, -0.58, 0.46], [-1.36, 0.58, 0.48], C.carpet, 'canvas'),
    bx([-2.04, -0.6, 0.46], [-1.98, 0.6, 0.9], C.liner, 'plastic'),
    bx([-1.38, -0.6, 0.46], [-1.36, 0.6, 0.88], C.liner, 'plastic'),
    // Drip channel under the lid's front shut line.
    bx([-1.365, -0.64, 0.86], [-1.3, 0.64, 0.9], C.liner, 'plastic'),
  ];
  // Side liners run out to the quarters' inner flange (0.607 m): no slit beside the open lid.
  for (const s of [1, -1])
    parts.push(bx([-2.0, s * 0.58, 0.46], [-1.36, s * 0.607, 0.88], C.liner, 'plastic'));
  if (lod === 0) parts.push(bx([-1.9, -0.25, 0.48], [-1.75, 0.25, 0.5], C.black, 'rubber'));
  return merge(parts);
}

const MEASURES: Measure[] = [
  {
    label: 'wheelbase',
    axis: 'x',
    value: WHEELBASE,
    between: ['wheel_fl', 'wheel_rl'],
    source: 'README: class envelope 2.44–2.69 m',
  },
  {
    label: 'front track',
    axis: 'y',
    value: TRACK_F,
    between: ['wheel_fl', 'wheel_fr'],
    source: 'README',
  },
  {
    label: 'rear track',
    axis: 'y',
    value: TRACK_R,
    between: ['wheel_rl', 'wheel_rr'],
    source: 'README',
  },
  {
    label: 'front tyre 295/30 ZR18 diameter',
    axis: 'z',
    value: 2 * R_F,
    parts: ['wheel_fl'],
    source: 'https://en.wikipedia.org/wiki/Tire_code',
  },
  {
    label: 'rear tyre 355/30 ZR19 diameter',
    axis: 'z',
    value: 2 * R_R,
    parts: ['wheel_rl'],
    source: 'https://en.wikipedia.org/wiki/Tire_code',
  },
  {
    label: 'body width (no mirrors)',
    axis: 'y',
    value: BODY_WIDTH,
    parts: ['quarter', 'fender', 'sill'],
    source: 'README: class envelope 1.85–1.95 m',
  },
  {
    label: 'overall length',
    axis: 'x',
    value: LENGTH,
    parts: ['nose_fascia', 'tail_fascia'],
    source: 'README',
  },
];

const GAPS: IntendedGap[] = [
  {
    parts: ['wheel_*', 'rim_*'],
    why: 'inboard of the wheel: the tyre bead sits on the rim seat, the open slot is the barrel seen past the inner flange',
  },
  {
    parts: ['door_*_trim', 'seats'],
    why: 'the 5 cm between the seat bolster and the door card: the seat slides on its rails and the door swings away from it',
  },
];

const roadster = defineFamily({
  kind: 'vehicle',
  tags: ['car', 'roadster', 'v10', 'sports-car', 'hero', 'original-design'],
  license: 'CC0-1.0',
  // Sports-car playbook band: 40–100k / 8–20k / 800–1,500. This car sits above it on purpose
  // and by a stated margin: under the skin it carries a dressed V10 bay, a full cockpit, four
  // suspension corners, vented discs with calipers and closed (two-skin) opening panels, about
  // 60k triangles of LOD0 the playbook's shell-plus-interior car does not have. Skin density is
  // LOD-gated (5 / 10 / 24 cm chords), the hidden systems drop out at LOD1 and LOD2.
  budget: { triangles: [158000, 25000, 3200] },
  defaults: { open: 0 } as Params,
  sources: [
    'https://en.wikipedia.org/wiki/Tire_code',
    'https://en.wikipedia.org/wiki/V10_engine',
    'https://en.wikipedia.org/wiki/Double_wishbone_suspension',
    'https://en.wikipedia.org/wiki/Disc_brake',
    'https://en.wikipedia.org/wiki/Roll_bar',
    'https://en.wikipedia.org/wiki/Front-engine,_rear-wheel-drive_layout',
    'https://www.sae.org/standards/content/j1100_202311/',
  ],
  real: {
    length: LENGTH,
    width: 2.22,
    height: HEIGHT,
    measures: MEASURES,
  },
  checks: [
    symmetric('_l', '_r', 'y'),
    // Panels are closed (thick) skins only at LOD0; LOD1/2 are single sheets, which the
    // point-in-solid test would read as solid on one side.
    lod0(clear('wheel_*', 'fender_*')),
    lod0(clear('wheel_*', 'quarter_*')),
    lod0(clear('wheel_*', 'sill_*')),
    clear('seats', 'floor_pan'),
    // A cabin is out of sight from the road: nothing of it hangs through the floor or a sill.
    ...['carpet', 'seats', 'dashboard', 'gauge_faces', 'controls', 'steering_wheel'].map((part) =>
      hidden(part, '-Z'),
    ),
  ],
  paint: {
    body: { colour: LIVERY.crimson, clearcoat: 1, clearcoatRoughness: 0.03, metallicFlake: 0.5 },
    stripe: { colour: LIVERY.crimson, clearcoat: 1, clearcoatRoughness: 0.03, metallicFlake: 0.5 },
  },
  optics: { glass: { ior: 1.52, thickness: 0.005 } },
  gaps: GAPS,

  variants: {
    cobalt_stripes: { body: LIVERY.cobalt, stripe: LIVERY.white },
    sun_yellow: { body: LIVERY.sunYellow, stripe: LIVERY.sunYellow },
    gloss_black: { body: LIVERY.black, stripe: LIVERY.black },
  },
  // Lit, never blown out: the DRL strip stays a warm-white line (6 haloed it; 1.5 still drew a
  // hard white ring round each headlamp), the tail LEDs
  // keep their red, the gauges glow amber.
  glow: [
    { parts: ['headlamp_*_drl'], color: [1, 0.93, 0.8], strength: 0.9 },
    { parts: ['taillight_*_led'], color: [1, 0.08, 0.04], strength: 2 },
    { parts: ['gauge_faces'], color: [1, 0.6, 0.25], strength: 1 },
  ],
  build(ctx, p) {
    const lod = ctx.lod;
    const S = bodySurface();
    const sHoodFront = sAtX(X_HOOD_FRONT, 0);
    const sTail = sAtX(X_TAIL_SHUT, 0);
    const mir = mirror(S, lod);
    const hoodTrim: Mesh[] = [bothSides(hoodVent(S, lod))];
    if (lod < 2)
      // Insulation pad under the hood skin.
      hoodTrim.push(
        // It faces the engine.
        turned(
          bothSides(
            region(
              S,
              {
                s0: X_HOOD_REAR + 0.06,
                s1: sHoodFront - 0.08,
                lo: () => 0,
                hi: () => U.valley + 0.3,
                rims: { lo: false },
                lift: -0.022,
                // Cut out round the vents: it lay across them.
                holes: [HOOD_VENT],
              },
              { ...quality(lod, C.liner), thickness: 0, step: lod === 0 ? 0.08 : 0.16 },
            ),
          ),
        ),
      );
    const h = hinges(S);
    const spatter = roadSpatter(S, lod, ctx.rng);
    const hg = hingeParts(S, lod, h);
    // Shut, hinges are invisible beyond arm's length: keep them only where they can be seen.
    const showHinges = lod === 0 || p.open > 0;
    if (showHinges) ctx.part('hinges', merge([hg.brackets, bothSides(hg.doorBrackets)]));
    body(ctx, S, {
      open: p.open,
      extras: { door: [mir.paint] },
      trim: {
        hood: [...hoodTrim, ...(showHinges ? [hg.hoodArms] : [])],
        door: [
          mir.trim,
          doorHandle(S, lod),
          ...(lod < 2 ? [spatter.door] : []),
          ...(showHinges ? [hg.doorLeaves] : []),
          ...(lod < 2 ? [doorCard(S, lod)] : []),
        ],
        trunk: [...(showHinges ? [hg.trunkArms] : []), ...(lod < 2 ? [trunkBadge(S)] : [])],
      },
      stripes: stripes(S, lod, sHoodFront, sTail),
      ...(showHinges ? { doorHinge: 'hinges' } : {}),
      hoodClearOf: HOOD_CLEAR,
      // The jambs and quarters touch the closed door card (< 2 cm): true contacts.
      doorClearOf: ['door_jambs', 'quarter_l', 'quarter_r'],
      trunkClearOf: TRUNK_CLEAR,
    });
    // What lies on the skin is lifted a few millimetres over its far chords, by design.
    const film = lod === 0 ? {} : { connect: { as: 'rest' as const } };
    // Static body trim: splitter, screen surround, wipers, gills, mouth, badges, plate.
    const ws = windscreen(S, lod);
    const g = gills(S, lod);
    ctx.part(
      'body_trim',
      merge([
        splitter(S, lod),
        bothSides(g.black),
        bothSides(mouth(S, lod)),
        bothSides(rearBlackout(S, lod)),
        badges(S, lod),
        rearPlate(S, lod),
      ]),
      // The black-out band is a film lifted over the coarser far skin (`rearBlackout`).
      film,
    );
    if (lod < 2) ctx.part('road_film', spatter.shell, film);
    ctx.part('windscreen_frame', ws.frame);
    ctx.part(
      'door_jambs',
      merge([bothSides(doorJambs(S, lod)), ...(lod > 0 ? [thresholds(S)] : [])]),
      { paint: 'body' },
    );
    if (lod < 2) ctx.part('wipers', wipers(S, lod));
    ctx.part('trunk_tub', lod < 2 ? trunkTub(lod) : trunkWell(S));
    ctx.part('windscreen', ws.glass, { surface: 'glass' });
    // Fuel filler door (left rear deck), hinged on its inboard edge.
    const fd = fuelDoor(S);
    const fdOpen = (m: Mesh): Mesh => rotateAbout(m, [0, 0, 0], fd.axis, p.open * FUEL_DEG * DEG);
    if (lod < 2) {
      ctx.part('fuel_door', fdOpen(shift(fd.flap, sub([0, 0, 0], fd.hinge))), {
        at: fd.hinge,
        // Shut, the flap lies on its seat and only ever lifts away from it; baked open (the
        // `_open` showcase) it swings back shut over the same sector, like the other panels.
        motion:
          p.open > 0
            ? {
                kind: 'sway',
                axis: [-fd.axis[0], -fd.axis[1], -fd.axis[2]],
                degrees: FUEL_DEG * p.open,
                hz: 0.25,
                oneWay: true,
              }
            : { kind: 'sway', axis: fd.axis, degrees: FUEL_DEG, hz: 0.25, oneWay: true },
        paint: 'body',
        // Its straps turn on the pin carried by the seal ring.
        connect: { as: 'hinge', to: 'fuel_door_seal' },
      });
      ctx.part('fuel_door_seal', fd.ring);
    }
    addLamps(ctx, S);
    // Ball joints and tie-rod ends sit inside the wheel barrel: the arms legitimately meet the
    // steering upright and pass through the wheel's swept cylinder.
    for (const id of CORNERS)
      addCorner(ctx, corner(id), { spinRps: 2, clearOf: [`suspension_${id}`] });
    const st = structure(lod, S, lod < 2 || p.open > 0);
    // The nose's seam gapes at LOD1 only: far, its two sides share their corners.
    const lips = lod > 0 ? [deckLip(S), ...(lod === 1 ? [noseFlange(S)] : [])] : [];
    ctx.part('floor_pan', merge([st.floor, ...lips]));
    ctx.part(
      'wheel_liners',
      // Seen from above with the bonnet up: a shelf that catches what the road throws in.
      lod < 2 ? settled(st.liners, 0.2, ctx.rng.fork('liner_dust')) : st.liners,
    );
    // Far, the closed car has no rails and aprons: under its hood lies a pan.
    if (lod < 2 || p.open > 0) {
      ctx.part('frame', st.frame);
      // Without an engine and its radiator one looks through the bay into the nose.
      const bare = lod === 2 || (lod === 1 && p.open === 0);
      const bay = [st.bay, innerWings(S), ...(bare ? [nosePlate(S)] : [])];
      ctx.part('engine_bay', bayGrime(merge(bay), 0.25, 0.92, 0.85), { paint: 'body' });
    } else ctx.part('engine_bay', bayPan(S), { paint: 'body' });
    ctx.part('under_tray', st.tray);
    if (lod === 0) {
      // Hidden under the body beyond arm's length: the mid and far LODs drop the links.
      const su = suspension(lod);
      for (const id of CORNERS) ctx.part(`suspension_${id}`, su.arms[id] ?? null);
      ctx.part('front_axle', su.front);
      ctx.part('rear_axle', su.rear);
    }
    powertrain(ctx, p.open);
    cockpit(ctx);
  },
});

export const roadster_v10 = roadster.variant({
  name: 'roadster_v10',
  description:
    'Original front-mid-engine V10 roadster: clamshell hood over a detailed 8.4 L V10 bay, opening doors and trunk, double-wishbone suspension, drilled discs, leather cockpit, four liveries.',
});

export const roadster_v10_open = roadster.variant({
  name: 'roadster_v10_open',
  description:
    'The V10 roadster with hood, doors and trunk lid open: engine bay and cockpit on show.',
  params: { open: 1 },
  // Higher than the default 18°: the lens looks down into the engine bay.
  hero: { azDeg: -32, elDeg: 30 },
  // Everything open: the mid LOD keeps the dressed engine, the far LOD the block and bay.
  budget: { triangles: [158000, 31000, 4600] },
  // Open pose envelope, from the hinge geometry: doors 1.08 m long swung 65° out of 0.92 m
  // hinge lines; the hood's 1.4 m reach lifted 50° about its goosenecks at the cowl (z 0.87 m).
  real: { length: LENGTH, width: 3.8, height: 1.86, measures: MEASURES },
  gaps: [
    ...GAPS,
    {
      parts: ['door_*', 'door_jambs'],
      why: 'door swung open: the shut line between door and jamb is wide open',
    },
    {
      parts: ['hood', 'cowl'],
      why: 'hood raised on its goosenecks: its rear edge has lifted off the cowl shut line',
    },
    {
      parts: ['tail_fascia', 'trunk_tub'],
      why: 'trunk open: the lid seal channel round the opening',
    },
  ],
});

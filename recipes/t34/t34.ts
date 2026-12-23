// T-34/76 family. `t34` = Model 1943 (hexagonal "nut" turret, commander's cupola, side fuel drums,
// «LIDICE» as photographed on the 1st Czechoslovak brigade tank); `t34_1941` = cast turret with the
// big front hatch. Real: 6.68 m with gun (hull 5.92 m) × 3.00 m × 2.45 m (1941: 2.40 m); 830 mm
// Christie wheels, 550 mm track; 60° glacis, 40° side plates; 76.2 mm F-34 L/41.5. This file wires
// the modules: wheels, track, hull, glacis, guards, turret and gun, then paints and soils them.

import {
  type BuildContext,
  type Check,
  clear,
  defineFamily,
  dmath,
  hex,
  type Mesh,
  merge,
  noOverlap,
  place,
  symmetric,
  touches,
  tread,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { fieldGrade, meanDishMud, wheelDirt } from '../_lib/finish/afv.ts';
import {
  CHIP_STEEL,
  chipFlecks,
  EARTH,
  type FieldWear,
  fieldWear,
  paintOn,
  SOOT,
  smooth,
  TRACK_STEEL,
  tint,
  unitNoise,
  WET_MUD,
} from '../_lib/finish/field.ts';
import { reproject, restrip, type StripRule, tessellate } from '../_lib/finish/finish.ts';
import { CAST_PAINT, flash } from './casting.ts';
import { glacisKit, hatchRing } from './glacis.ts';
import { trackGuards } from './guards.ts';
import { barrel, MUZZLE, mantlet } from './gun.ts';
import { farDrums, fuelDrums, hullBody, hullKit, hullPlates } from './hull.ts';
import {
  bare,
  black,
  DECK,
  glacisX,
  green,
  greenDark,
  IDLER,
  mudPack,
  rubber,
  rust,
  SPROCKET,
  spareRust,
  steel,
  TRACK_Y,
  TURRET_AT,
  trackSteel,
  tyreTone,
  WHEEL_R,
  WHEEL_Z,
  WHEELS_X,
  weldDark,
} from './plan.ts';
import { beltLine, type Circle, trackMesh, treadPitch } from './track.ts';
import {
  castShell,
  cheeks,
  cupola,
  frontX,
  slogan,
  type TurretKind,
  turretKit,
  turretShell,
} from './turret.ts';
import { farWheel, idlerWheel, roadWheel, sprocket } from './wheels.ts';

/** Run a check only at LODs where `part` exists (running gear is dropped at LOD2). */
const whenBuilt =
  (part: string, check: Check): Check =>
  (asset) =>
    asset.parts.some((p) => p.name === part && p.mesh) ? check(asset) : [];

interface Params {
  /** 1941: cast turret with one big front hatch; 1943: hexagonal "nut" with twin roof hatches. */
  readonly turret: TurretKind;
  readonly cupola: boolean;
  readonly fuelDrums: boolean;
  /** White turret-side slogan, as photographed (null = unmarked). */
  readonly slogan: string | null;
}

/** Vertex colour of an opening on its strip (matt rubber: the flat strip mirrored the sky). */
const SHADE = hex('#3c3c3c');

/** `soiled` with every vertex that was `tone` in `clean` put back: no mud hangs in a shadow. */
function keepTone(clean: Mesh, soiled: Mesh, tone: Vec3): Mesh {
  const colors = new Float32Array(soiled.colors);
  for (let i = 0; i < colors.length; i += 3)
    if ([0, 1, 2].every((k) => Math.abs((clean.colors[i + k] ?? 0) - (tone[k] ?? 0)) < 1e-4))
      colors.set(tone, i);
  return { ...soiled, colors };
}

/** Trunnion height above the turret ring. */
const GUN_Z = 0.36;

/** Where the turret's mould parted, over its ring: under the slogan and the rails. */
const FLASH_Z = 0.21;

const TRODDEN: Vec3 = hex('#a0956f');
/** Where the crew steps, and how wide: before the driver's hatch, up from the guards. */
const STEPS: readonly (readonly [x: number, y: number, r: number])[] = [
  [glacisX(1.2) + 0.1, 0.24, 0.75],
  [-0.7, 0.85, 0.6],
  [-0.7, -0.85, 0.6],
];
/** What boots leave: dry earth, and paint polished pale or through to steel. */
const SCUFFS: readonly Vec3[] = [EARTH, EARTH, hex('#6d7448'), CHIP_STEEL];

/** The tank's paint shop: materials at true scale, wear, and graded field dirt, for one build. */
function finishes(ctx: BuildContext, paint: Vec3) {
  // 4BO green as matte armour paint (vertex colour = paint; `fieldWear` rubs its edges), rubber
  // tyres, dark manganese-steel track with road-polished ribs and packed mud, cast and forged steel
  // fittings, rusted exhausts and spare links.
  const paints = [paint, greenDark, weldDark];
  const rules: readonly StripRule[] = [
    // Tyres on a rough greyscale strip, so the earth packed on them shows (`rubber` is near black).
    { from: rubber, strip: 'concrete', color: tyreTone },
    { from: black, strip: 'rubber', color: SHADE },
    { from: trackSteel, strip: TRACK_STEEL, color: hex('#8b8781') },
    { from: bare, strip: TRACK_STEEL, color: hex('#efece6') },
    { from: mudPack, strip: 'soil', color: hex('#c9bda8') },
    { from: rust, strip: 'iron_rust', color: hex('#c09a80') },
    { from: spareRust, strip: TRACK_STEEL, color: hex('#a08672') },
    { from: steel, strip: TRACK_STEEL, color: hex('#a5a29d') },
  ];
  const grain = unitNoise(valueNoise(ctx.rng.fork('weather'), { scale: 0.3, octaves: 3 }));
  const fine = unitNoise(valueNoise(ctx.rng.fork('mud'), { scale: 0.09, octaves: 2 }));
  const ready = (m: Mesh): Mesh =>
    // (the far LOD keeps its plates whole: the AFV band's 1.5k has no room for splits)
    reproject(restrip(tessellate(m, ctx.pick([0.45, 0.8, 10])), rules));
  const dress = (m: Mesh): Mesh => paintOn(ready(m), paints);
  return {
    dress,
    /** The same paint over the turret's sand-cast skin. */
    cast: (m: Mesh): Mesh => paintOn(ready(m), paints, CAST_PAINT),
    /** Sun and rain bleach what faces the sky: a step lighter than the sides, unevenly. */
    bleached: (m: Mesh): Mesh =>
      tint(
        m,
        [paint[0] * 1.55, paint[1] * 1.5, paint[2] * 1.6],
        (p, n) => smooth(0.8, 0.97, n[2]) * (0.3 + 0.5 * grain([p[0] * 0.5, p[1] * 0.5, 7])),
      ),
    fine,
    // Dirt: dried mud from the ground up (gone at the sill, higher at the tail), wet mud under it, a
    // thin dust only on the plates that face the sky, soot fanning up the rear plate.
    grade: fieldGrade(grain, fine, { earth: EARTH, wet: WET_MUD, dust: EARTH }),
    /** One track link in its own space: steel, rubbed ribs, mud pack, earth rubbed into the plate. */
    link: (link: Mesh): Mesh =>
      tint(
        reproject(restrip(tessellate(link, 10), rules)),
        EARTH,
        // Below LOD0 the slabs overlap at the bends: one even tone, so twins match exactly.
        (p) => (ctx.lod === 0 ? 0.35 * fine([p[0] * 3, p[1], p[2] * 3]) : 0.2),
      ),
    /** Wheels spin: their dirt is radial (dark tyre, mud in the outer dish), never a height band. */
    wheel: (m: Mesh, r: number): Mesh => {
      const clean = dress(m);
      const muddy = wheelDirt(clean, {
        r,
        tyre: tyreTone,
        earth: EARTH,
        noise: fine,
        strength: 0.5,
        ...(ctx.lod === 2 ? { flat: meanDishMud(0.8, 0.5) } : {}),
      });
      // The hub never stays showroom clean: a dusting inside the tyre ties it to its rim.
      const dusty = tint(muddy, EARTH, (p) => (dmath.hypot(p[0], p[2]) < 0.84 * r ? 0.14 : 0));
      return keepTone(clean, dusty, SHADE);
    },
  };
}

/** Tracks, road wheels, idlers and sprockets, both sides; the hull carries their housings. */
function runningGear(ctx: BuildContext, paint: Vec3, f: ReturnType<typeof finishes>): void {
  const lod = ctx.lod;
  const wheels: Circle[] = WHEELS_X.map((x) => ({ x, z: WHEEL_Z, r: WHEEL_R }));
  const line = beltLine(wheels, [IDLER, SPROCKET], 0.06);
  const far = lod === 2;
  const wheel = far ? farWheel(WHEEL_R, paint) : roadWheel(lod, WHEEL_R, paint);
  // The far idler and sprocket stop on the crank's and the final drive's faces.
  const idler = far ? farWheel(IDLER.r, paint, 0.28, true) : idlerWheel(lod, IDLER.r, paint);
  const drive = far ? farWheel(SPROCKET.r, paint, 0.25, true) : sprocket(lod, SPROCKET.r, paint);
  for (const side of ['l', 'r'] as const) {
    const s = side === 'l' ? 1 : -1;
    const y = s * TRACK_Y;
    const track = `track_${side}`;
    ctx.part(track, trackMesh(lod, line, y, f.link), {
      motion: tread(line, y, treadPitch(lod, line)),
      // Waffled manganese castings, ~1.15 t a side (README). The mass counts every open rib as a
      // solid block, so the density stands for the hollows in them and in the plate.
      density: 940,
    });
    const flip = (m: Mesh): Mesh => (s > 0 ? m : place(m, { yaw: Math.PI }));
    const turning = (name: string, m: Mesh, r: number, at: Vec3, rps: number): void =>
      ctx.part(name, f.wheel(flip(m), r), {
        at,
        motion: { kind: 'spin', axis: [0, 1, 0], rps },
        clearOf: [track],
        // Pressed steel discs and cast rings weigh as 12 mm walls, not as solids.
        shell: 0.012,
      });
    WHEELS_X.forEach((x, i) => {
      turning(`wheel_${side}_${i}`, wheel, WHEEL_R, [x, y, WHEEL_Z], 0.75);
    });
    turning(`idler_${side}`, idler, IDLER.r, [IDLER.x, y, IDLER.z], 1);
    turning(`sprocket_${side}`, drive, SPROCKET.r, [SPROCKET.x, y, SPROCKET.z], 1);
    ctx.emitter(`track_dust_${side}`, {
      kind: 'dust',
      at: [SPROCKET.x - 0.4, y, 0.15],
      dir: [-1, 0, 0.4],
      rate: 30,
      life: 1.6,
      size: [0.3, 1.6],
      color: hex('#9a8a6a'),
      speed: 1.2,
      spreadDeg: 35,
      when: 'moving',
    });
  }
}

const t34Family = defineFamily<Params>({
  kind: 'vehicle',
  tags: ['military', 'tracked', 'ww2'],
  sources: [
    'https://en.wikipedia.org/wiki/T-34 (T-34/76 specifications: 6.68 × 3.00 × 2.45 m, hull 5.92 m)',
    'https://en.wikipedia.org/wiki/76_mm_tank_gun_M1940_F-34 (L/41.5 → 3.162 m barrel)',
    'Zaloga & Grandsen, T-34 in Action (Squadron/Signal 1981): 830 mm road wheels, 550 mm track, plate angles',
    'https://commons.wikimedia.org/wiki/File:Tank_Lidice,_čs._armáda_v_SSSR.png («LIDICE» slogan, Model 1943 with cupola and side drums)',
  ],
  real: {
    length: 6.68,
    width: 3.0,
    height: 2.45,
    // Combat weight of the T-34/76 Model 1941–43: 26.5 t (README). The mass gate weighs the
    // model as steel walls of `physics.shell`.
    mass: 26500,
    massTolerance: 0.1,
    measures: [
      { label: 'road wheel diameter', axis: 'z', value: 0.83, parts: ['wheel_l_0'] },
      { label: 'track width', axis: 'y', value: 0.55, parts: ['track_l'] },
      {
        label: 'track centres',
        axis: 'y',
        value: 2.45,
        between: ['track_l', 'track_r'],
        source: '3.00 m overall − 0.55 m track',
      },
      { label: 'hull length', axis: 'x', value: 5.92, parts: ['hull'] },
      {
        label: 'F-34 barrel length (L/41.5)',
        axis: 'x',
        value: 3.162,
        parts: ['gun_barrel'],
        source: 'https://en.wikipedia.org/wiki/76_mm_tank_gun_M1940_F-34',
      },
    ],
  },
  // LOD2 keeps the five Christie wheels per side inside an open belt (no solid slab).
  budget: { triangles: [100000, 20000, 1500] },
  // Walls, not solids: 45 mm is the T-34's hull and turret armour. The paint is a project strip
  // (`custom`) over steel; tyres sit on the `concrete` strip here and are rubber.
  physics: { shell: 0.045, density: { custom: 7850, concrete: 1100 } },
  gaps: [
    {
      parts: ['track_*'],
      why: 'the track belt runs outboard of the hull and under the fittings with running clearance',
    },
    {
      parts: ['turret_body', 'gun_mantlet'],
      why: 'the rolled strip elevates between the two fixed cheeks: a finger of clearance each side',
    },
  ],
  checks: [
    clear('track_*', 'hull'),
    clear('wheel_*', 'hull'),
    noOverlap('wheel_l_*'),
    noOverlap('wheel_r_*'),
    touches('turret_body', 'hull'),
    whenBuilt('sprocket_l', touches('sprocket_l', 'hull')),
    whenBuilt('idler_l', touches('idler_l', 'hull')),
    symmetric('_l', '_r', 'y'),
  ],
  defaults: { turret: 'hex1943', cupola: true, fuelDrums: true, slogan: ',,LIDICE"' },
  build(ctx, p) {
    const lod = ctx.lod;
    const segs = ctx.pick([20, 14, 8]);
    // Factory paint varies a little from tank to tank.
    const paint = ctx.rng.fork('paint').jitter(green, 0.04);
    const f = finishes(ctx, paint);
    /** Rubbed edges need vertices: 22 cm at LOD0, 50 cm at LOD1, the plain mesh at LOD2. */
    const res: FieldWear['resolution'] = [0.22, 0.5, 0];
    runningGear(ctx, paint, f);

    // ---- Hull ----
    const hullMesh = f.dress(hullBody(segs, paint));
    const kit: Mesh[] = [trackGuards(lod, paint), glacisKit(lod, segs, paint)];
    if (lod < 2) kit.push(hullKit(lod, segs, paint));
    if (p.fuelDrums) kit.push(lod < 2 ? fuelDrums(lod, segs, paint) : farDrums(paint));
    if (lod === 0) {
      kit.push(chipFlecks(ctx.rng.fork('chips'), hullPlates(), [0, 0, 1.1], 150, hullMesh));
      // Boots: round the driver's hatch, and on the deck where the crew steps up from the guards.
      const boots = [
        hatchRing(0.13),
        ...[1, -1].map((s): Vec3[] => [
          [-0.95, s * 0.5, DECK],
          [-0.95, s * 1.08, DECK],
          [-0.45, s * 1.08, DECK],
          [-0.45, s * 0.5, DECK],
        ]),
      ];
      kit.push(chipFlecks(ctx.rng.fork('boots'), boots, [0, 0, 1.1], 130, hullMesh, SCUFFS));
    }
    // Fittings are small: they carry the vertices wear needs already (no tessellation).
    const fittings = fieldWear(
      ctx,
      { fittings: f.dress(merge(kit)) },
      { name: 't34_fittings', seed: 37, resolution: [0, 0, 0], chips: 0.12 },
    );
    const hull = fieldWear(
      ctx,
      { hull: hullMesh },
      {
        name: 't34_hull',
        seed: 34,
        resolution: res,
        chips: 0.08,
        // Rust weeps from under the exhaust flanges only: from every rail foot it read as camouflage.
        rustFrom: [1, -1].map((s) => ({ at: [-2.83, s * 0.55, 1.2] as Vec3, radius: 0.14 })),
      },
    );
    // Inside the sloped rear plate behind each pipe, so the soot lies on the plate itself: a soft
    // grey-black fan whose edge fades over half a metre.
    const soot = [1, -1].map((s) => ({
      at: [-2.6, s * 0.55, 1.05] as Vec3,
      radius: 1.25,
      strength: 0.75,
    }));
    const dirt = (m: Mesh): Mesh => f.grade(m, { mud: 1.3, mudStrength: 0.7, dust: 0.28, soot });
    // Mass: the hull's shells weigh as a 30 mm wall, which over this model's faces (the tub and
    // the upper hull share one) comes to the ~16 t of armour, engine, gearbox, fuel and
    // ammunition; fittings are sheet steel and bar.
    // Where the crew climbs, the paint is trodden pale and dusty, under the single scuffs.
    const trodden = (m: Mesh): Mesh =>
      tint(
        m,
        TRODDEN,
        (q) =>
          STEPS.reduce(
            (most, [x, y, r]) =>
              Math.max(most, 1 - smooth(0.3 * r, r, dmath.hypot(q[0] - x, q[1] - y))),
            0,
          ) *
          smooth(1.05, 1.2, q[2]) *
          (0.3 + 0.7 * f.fine(q)),
      );
    ctx.part('hull', trodden(dirt(f.bleached(hull.hull))), { shell: 0.03 });
    ctx.part('fittings', dirt(fittings.fittings), { shell: 0.004 });
    for (const [side, s] of [
      ['l', 1],
      ['r', -1],
    ] as const)
      ctx.emitter(`exhaust_smoke_${side}`, {
        kind: 'smoke',
        at: [-3.08, s * 0.55, 1.03],
        dir: [-1, 0, 0.3],
        rate: 14,
        life: 2.5,
        size: [0.2, 1.3],
        color: hex('#38362f'),
        speed: 1.5,
        spreadDeg: 15,
        when: 'always',
      });

    // ---- Turret ----
    ctx.group('turret', {
      at: TURRET_AT,
      motion: { kind: 'sway', axis: [0, 0, 1], degrees: 20, hz: 0.1 },
    });
    const shell = turretShell(p.turret);
    const roof = shell.top[0]?.[2] ?? 0.7;
    const armour = castShell(shell, lod, paint);
    const casting: Mesh[] = [armour, cheeks(shell, GUN_Z, lod, paint)];
    if (lod === 0) casting.push(flash(armour, shell.belt, FLASH_Z, paint));
    const turret: Mesh[] = [];
    if (p.cupola) turret.push(cupola([-0.4, 0.36], roof, lod, segs, paint));
    if (lod < 2) turret.push(turretKit(p.turret, shell, lod, segs, paint));
    if (lod === 0) {
      const walls = shell.belt.map((q, i): Vec3[] => {
        const j = (i + 1) % shell.belt.length;
        return [q, shell.belt[j] as Vec3, shell.top[j] as Vec3, shell.top[i] as Vec3];
      });
      turret.push(chipFlecks(ctx.rng.fork('turret-chips'), walls, [0, 0, 0.3], 70, armour));
      // The roof beside the hatches, where the crew puts a boot before it drops in.
      const step = Array.from({ length: 10 }, (_, i): Vec3 => {
        const a = (i / 10) * Math.PI * 2;
        return [-0.4 + 0.52 * dmath.cos(a), 0.36 + 0.52 * dmath.sin(a), roof];
      });
      turret.push(chipFlecks(ctx.rng.fork('roof'), [step], [0, 0, 0.3], 60, armour, SCUFFS));
    }
    if (p.slogan && lod < 2)
      // On both forward side faces, as photographed: read from outside, on the left front to back.
      for (const face of [1, shell.belt.length - 1])
        turret.push(slogan(p.slogan, shell, face, armour, lod));
    const turretWorn = fieldWear(
      ctx,
      {
        turret_body: merge([
          f.cast(merge(casting)),
          ...(turret.length ? [f.dress(merge(turret))] : []),
        ]),
      },
      { name: 't34_turret', seed: 35, resolution: res, chips: 0.08 },
    );
    ctx.part(
      'turret_body',
      f.grade(f.bleached(turretWorn.turret_body), { at: TURRET_AT, dust: 0.28 }),
      {
        parent: 'turret',
      },
    );

    // ---- Gun: the elevating strip with its recoil housing, and the F-34 barrel ----
    const front = frontX(shell, GUN_Z);
    // The elevation sweep is checked as a full turn about the trunnion, so it passes through the
    // turret and front deck; the real arc (−5°…+25°) clears both.
    ctx.group('gun', {
      at: [front, 0, GUN_Z],
      parent: 'turret',
      motion: { kind: 'sway', axis: [0, 1, 0], degrees: 5, hz: 0.25 },
      clearOf: ['turret_body', 'hull', 'fittings'],
    });
    ctx.emitter('muzzle', {
      kind: 'muzzle',
      parent: 'gun',
      at: [MUZZLE + 0.03, 0, 0],
      dir: [1, 0, 0],
      rate: 60,
      life: 0.2,
      size: [0.3, 1.5],
      speed: 12,
      spreadDeg: 25,
      when: 'event',
    });
    const gunAt: Vec3 = [TURRET_AT[0] + front, 0, TURRET_AT[2] + GUN_Z];
    const gun = fieldWear(
      ctx,
      { gun_mantlet: f.dress(mantlet(lod, paint)), gun_barrel: f.dress(barrel(lod, paint)) },
      { name: 't34_gun', seed: 36, resolution: res, chips: 0.08 },
    );
    ctx.part('gun_mantlet', f.grade(gun.gun_mantlet, { at: gunAt, dust: 0.22 }), {
      parent: 'gun',
    });
    // Muzzle blackened by firing.
    ctx.part(
      'gun_barrel',
      tint(
        f.grade(gun.gun_barrel, { at: gunAt, dust: 0.22 }),
        SOOT,
        (q) => 0.8 * (1 - Math.min(1, Math.abs(q[0] - MUZZLE) / 0.4)),
      ),
      { parent: 'gun' },
    );
  },
});

/** T-34/76 Model 1943: hex turret with cupola, side fuel drums, «LIDICE» (1st Czechoslovak bde). */
export const t34 = t34Family.variant({
  name: 't34',
  description:
    'T-34/76 Model 1943 — hexagonal turret with cupola, Christie double wheels, waffle track link by link, «LIDICE»',
});

/** T-34/76 Model 1941: cast turret with the single big hatch, no cupola, no drums, unmarked. */
export const t34_1941 = t34Family.variant({
  name: 't34_1941',
  description: 'T-34/76 Model 1941 — cast turret with the big front hatch, F-34 gun',
  params: { turret: 'cast1941', cupola: false, fuelDrums: false, slogan: null },
  real: {
    length: 6.68,
    width: 3.0,
    height: 2.4,
    mass: 26500,
    massTolerance: 0.1,
    measures: [
      { label: 'road wheel diameter', axis: 'z', value: 0.83, parts: ['wheel_l_0'] },
      { label: 'track width', axis: 'y', value: 0.55, parts: ['track_l'] },
      { label: 'track centres', axis: 'y', value: 2.45, between: ['track_l', 'track_r'] },
      { label: 'hull length', axis: 'x', value: 5.92, parts: ['hull'] },
      { label: 'F-34 barrel length (L/41.5)', axis: 'x', value: 3.162, parts: ['gun_barrel'] },
    ],
  },
});

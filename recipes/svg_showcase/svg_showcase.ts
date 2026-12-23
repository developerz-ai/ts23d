// SVG showcase: drawings in code turned into game-ready solids, the "draw → 3D" test card. Three
// calls, three things a drawing is the best way to say: a gear, an outline cut from plate and
// bevelled (`extrudeSvg`, even-odd holes); an amphora, a half profile spun on its axis
// (`latheSvg`); a wooden toy car, the one block whose front, side and top views are the three
// drawings, windows and wheel arches cut through (`visualHull`), its wheels turned from a fourth.
// The drawings themselves (drawings.ts) are inlaid in the plinth's front under each solid
// (plinth.ts). Wear: oil on the gear's cut edges, dust and a chipped lip on the amphora, the
// plinth's front arris rubbed through. Curves flatten coarser per LOD; the hull's cell grows. README.md.

import {
  box,
  cylinder,
  defineAsset,
  dmath,
  extrudeSvg,
  hex,
  latheSvg,
  type Mesh,
  merge,
  sdf,
  translate,
  type Vec3,
  visualHull,
  weather,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { compact } from '../_lib/face/compact.ts';
import { tessellate } from '../_lib/finish/finish.ts';
import { CLAY_STRIP } from './clay.ts';
import { AMPHORA, CAR_FRONT, CAR_SIDE, CAR_TOP, GEAR, GEAR_FOOT, WHEEL } from './drawings.ts';
import { AT, inlays, PLINTH, plinth } from './plinth.ts';

const TOP = PLINTH[2];
const STEEL = hex('#c4c8cc');
const OIL = hex('#6b6a66');
const CLAY = hex('#b5643c');
const ENAMEL = '#b3261e';
const BEECH = hex('#d2ac7c');
const TYRE = hex('#26241f');
const GEAR_SCALE = 0.005;
/** The drawn car is 0.39 m long; the toy is made a third larger, to stand beside the others. */
const CAR = 1.3;
const grown = (m: Mesh): Mesh => ({ ...m, positions: m.positions.map((v) => v * CAR) });
/** The car's axles: X from its middle, and the wheel's radius (the axle's height), m. */
export const AXLES = [-0.125, 0.125] as const;
export const WHEEL_R = 0.038;

/** Throw rings: the potter's fingers leave faint horizontal bands; tone the clay by height. */
function throwRings(m: Mesh, z0: number): Mesh {
  const colors = new Float32Array(m.colors);
  for (let v = 0; v < colors.length / 3; v++) {
    const z = (m.positions[v * 3 + 2] ?? 0) - z0;
    const k = 0.93 + 0.07 * dmath.sin(z * 2 * Math.PI * 55) + (z > 0.42 ? 0.04 : 0);
    for (let c = 0; c < 3; c++) colors[v * 3 + c] = (colors[v * 3 + c] ?? 0) * k;
  }
  return { ...m, colors };
}

/** Old oil on every cut edge of the gear (teeth, bore, holes); its two ground faces stay bright.
 * By face, not by vertex shade: shading a plate this coarse smears across its long triangles. */
function oiled(m: Mesh): Mesh {
  const colors = new Float32Array(m.colors);
  for (let v = 0; v < colors.length / 3; v++)
    if (Math.abs(m.normals[v * 3] ?? 0) < 0.5) colors.set(OIL, v * 3);
  return { ...m, colors };
}

/** The block all three views agree on. */
function hullBody(cell: number, lod: 0 | 1): Mesh {
  const hull = visualHull({
    front: CAR_FRONT,
    side: CAR_SIDE,
    top: CAR_TOP,
    scale: 0.001,
    round: Math.max(0.012, cell),
    tolerance: 0.0004,
    lod,
  });
  return sdf({ field: hull.field, bounds: hull.bounds, resolution: cell, color: hex(ENAMEL) });
}

/** Far: a cell the budget allows is thicker than the wood over the wheel arches and opened the
 * bonnet, so the side view is extruded instead and drawn in above the belt, as the front view is. */
function farBody(): Mesh {
  const m = extrudeSvg(CAR_SIDE, {
    scale: 0.001,
    view: 'side',
    depth: 0.17,
    bevel: 0,
    lod: 2,
    tolerance: 0.0004,
    at: [0, 0, 0],
    color: hex(ENAMEL),
  });
  const positions = m.positions.map((v, i) => {
    if (i % 3 !== 1) return v;
    const up = Math.max(0, Math.min(1, ((m.positions[i + 1] ?? 0) - 0.098) / 0.05));
    return v * (1 - 0.34 * up);
  });
  return { ...m, positions };
}

/** Where a child's floor and table legs knock the enamel off, on the car as drawn: a point and a reach. */
const KNOCKS: readonly (readonly [Vec3, number])[] = [
  [[0.194, 0.072, 0.036], 0.017],
  [[0.196, 0.03, 0.03], 0.01],
  [[0.194, -0.07, 0.038], 0.014],
  [[-0.194, 0.068, 0.038], 0.016],
  [[-0.194, -0.074, 0.036], 0.017],
  [[-0.196, -0.03, 0.03], 0.009],
  [[0.172, 0.084, 0.032], 0.008],
  [[0.08, 0.086, 0.032], 0.009],
  [[-0.08, 0.086, 0.032], 0.008],
  [[0.055, 0.056, 0.146], 0.009],
  [[-0.078, 0.052, 0.148], 0.008],
];

/** The bare beech that shows there: the body's own surface, a hair out, cut fine enough for a ragged rim. */
export function knocks(body: Mesh): Mesh | null {
  /** The triangles of `m` whose middle lies within `reach` × the radius of a knock. */
  const near = (m: Mesh, reach: (p: Vec3, k: number) => number): number[] =>
    Array.from(m.indices).filter((_, i, all) => {
      const t = i - (i % 3);
      const mid = [0, 1, 2].map(
        (c) =>
          [0, 1, 2].reduce((sum, k) => sum + (m.positions[(all[t + k] ?? 0) * 3 + c] ?? 0), 0) / 3,
      );
      const [x = 0, y = 0, z = 0] = mid;
      return KNOCKS.some(
        ([p, r], k) => dmath.hypot(x - p[0], y - p[1], z - p[2]) < r * reach([x, y, z], k),
      );
    });
  const around = near(body, () => 2);
  if (around.length === 0) return null;
  const fine = tessellate(compact(body, around), 0.0026);
  const ragged = ([x, y, z]: Vec3, k: number): number =>
    1 + 0.22 * dmath.sin(520 * y + 390 * z + k) + 0.16 * dmath.sin(910 * x - 760 * z + 2 * k);
  const out = fine.positions.map((v, i) => v + (fine.normals[i] ?? 0) * 0.0006);
  const colors = fine.colors.map((_, i) => BEECH[(i % 3) as 0 | 1 | 2]);
  return compact({ ...fine, positions: out, colors }, near(fine, ragged));
}

/** The toy car about its own middle, nose to +X, standing on z = 0. */
export function toyCar(cell: number, lod: 0 | 1 | 2): { readonly body: Mesh; readonly gear: Mesh } {
  const body = lod === 2 ? farBody() : hullBody(cell, lod);
  const wheel = (x: number, side: 1 | -1): Mesh => {
    const m = latheSvg(WHEEL, {
      scale: 0.001,
      segments: [32, 16, 8][lod] ?? 8,
      lod,
      axis: 'y',
      color: TYRE,
      at: [0, 0, 0],
    });
    // Drawn with its face up: turned so the face looks out on either side; the hub left bare beech.
    const flip = side === 1 ? m : { ...m, ...turned(m) };
    const colors = new Float32Array(flip.colors);
    for (let v = 0; v < colors.length / 3; v++) {
      const [px, pz] = [flip.positions[v * 3] ?? 0, flip.positions[v * 3 + 2] ?? 0];
      if (dmath.hypot(px, pz) < 0.026) colors.set(BEECH, v * 3);
    }
    return translate({ ...flip, colors }, [x, side * 0.06, WHEEL_R]);
  };
  const axle = (x: number): Mesh =>
    cylinder({
      radius: 0.005,
      length: 0.13,
      axis: 'y',
      segments: [12, 8, 5][lod] ?? 5,
      color: BEECH,
      at: [x, 0, WHEEL_R],
    });
  return {
    body,
    gear: merge([
      // The bearer the axles run through, let into the block between the arches.
      box({ size: [0.32, 0.07, 0.05], at: [0, 0, 0.026], color: BEECH }),
      ...AXLES.flatMap((x) => [axle(x), wheel(x, 1), wheel(x, -1)]),
    ]),
  };
}

/** A half turn about Z: positions and normals. */
const turned = (m: Mesh): Pick<Mesh, 'positions' | 'normals'> => {
  const half = (a: Float32Array): Float32Array => a.map((v, i) => (i % 3 === 2 ? v : -v));
  return { positions: half(m.positions), normals: half(m.normals) };
};

export const svg_showcase = defineAsset({
  name: 'svg_showcase',
  kind: 'prop',
  description:
    'Draw → 3D test card: a bevelled gear, a turned amphora and a wooden toy car cut from three views, each over the inlaid SVG drawing it was made from.',
  tags: ['svg', 'showcase', 'extrude', 'lathe', 'silhouette', 'toy'],
  license: 'CC0-1.0',
  sources: ['recipes/svg_showcase/README.md (design spec; the drawings are in drawings.ts)'],
  budget: { triangles: [22000, 7000, 2000] },
  // From the front quarter, low: every drawing and the solid above it in one picture.
  hero: { azDeg: 16, elDeg: 12, fovDeg: 24 },
  paint: { enamel: { colour: ENAMEL, clearcoat: 0.8, clearcoatRoughness: 0.12 } },
  build(ctx) {
    const lod = ctx.lod;
    ctx.part('plinth', plinth(lod));
    ctx.part('drawings', inlays(lod), {
      connect: { as: 'rest', to: 'plinth', why: 'the inlays are let into the front face' },
    });

    const gear = extrudeSvg(GEAR, {
      scale: GEAR_SCALE,
      origin: 'centre',
      view: 'front',
      depth: 0.06,
      bevel: ctx.pick([0.006, 0.006, 0]),
      tolerance: 0.0006,
      lod,
      at: [0, AT.gear, TOP + GEAR_FOOT * GEAR_SCALE],
      color: STEEL,
      strip: 'aluminium',
    });
    const amphora = throwRings(
      latheSvg(AMPHORA, {
        scale: 0.005,
        segments: ctx.pick([40, 20, 14]),
        lod,
        at: [0, AT.amphora, TOP],
        color: CLAY,
        strip: CLAY_STRIP,
        uv: 'metres',
      }),
      TOP,
    );
    // The amphora has stood on a shelf: dust on the shoulder, a chipped lip, grime at the foot.
    const shelved = weather(
      ctx,
      { amphora },
      {
        name: 'amphora_wear',
        seed: 23,
        age: 0.6,
        resolution: [0.06, 0, 0],
        sun: [0.2, 0.2, 1],
        under: hex('#d9a27c'),
        effects: {
          chips: { where: 'convex-edges', amount: 0.15 },
          dust: { where: 'up-facing', amount: 0.5, strength: 0.6 },
          mud: { where: 'ground-near', amount: 0.25 },
        },
      },
    );
    // Face-weighted normals: the big flat faces stay dead flat (the extrude's chamfer normals bled
    // into the triangulated faces as shading streaks) while the chamfers catch the light.
    ctx.part('gear', oiled(weightedNormals(gear, { hardAngle: 30 })));
    ctx.part('amphora', shelved.amphora);

    const car = toyCar(ctx.pick([0.0075, 0.013, 0]), lod);
    const place = { at: [0, AT.car, TOP] as Vec3, yaw: -1.15 };
    // Far cells cut the corners the field's normals still turn round: take them from the faces.
    const body = lod === 0 ? car.body : weightedNormals(car.body, { hardAngle: 45 });
    ctx.part('car_body', grown(body), { ...place, paint: 'enamel' });
    ctx.part('car_wheels', grown(car.gear), place);
    const bare = lod === 0 ? knocks(car.body) : null;
    if (bare)
      ctx.part('car_bare', grown(bare), {
        ...place,
        connect: { as: 'rest', to: 'car_body', why: 'bare wood where the enamel is knocked off' },
      });
  },
});

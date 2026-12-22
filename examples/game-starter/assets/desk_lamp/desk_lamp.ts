// The starter's one asset: a balanced-arm desk lamp, an original design at real task-lamp sizes.
// Weighted base, two-bar links on brass knuckles, a tension spring, and an enamel shade that nods
// about the wrist. Small enough to read in a minute; replace it with your own.

import {
  beam,
  cylinder,
  defineAsset,
  dmath,
  hex,
  lathe,
  type Mesh,
  merge,
  sweep,
  type Vec3,
} from '@developerz.ai/ts23d';

const ENAMEL = '#1f5a4c';
const STEEL = hex('#c9ccd0');
const BRASS = hex('#f2e6c8');
const DARK = hex('#26282b');
const BULB = hex('#ffe2a8');

// The arm lies in the XZ plane and reaches towards +X; these are its three joints, in metres.
const SHOULDER: Vec3 = [-0.02, 0, 0.07];
const ELBOW: Vec3 = [-0.14, 0, 0.36];
const WRIST: Vec3 = [0.2, 0, 0.52];

/** The point a fraction `t` of the way from the shoulder to the elbow. */
const along = (t: number): Vec3 => [
  SHOULDER[0] + (ELBOW[0] - SHOULDER[0]) * t,
  0,
  SHOULDER[2] + (ELBOW[2] - SHOULDER[2]) * t,
];

/** One link: two steel bars 3 cm apart. */
const link = (from: Vec3, to: Vec3, segments: number): Mesh =>
  merge(
    [-0.015, 0.015].map((y) =>
      beam({
        from: [from[0], y, from[2]],
        to: [to[0], y, to[2]],
        width: 0.009,
        segments,
        color: STEEL,
        strip: 'chrome',
      }),
    ),
  );

/** The tension spring inside the lower link, hooked over two pins between the bars. */
function spring(): Mesh {
  const [start, end, turns, steps] = [0.12, 0.62, 22, 220];
  const path = Array.from({ length: steps + 1 }, (_, i): Vec3 => {
    const at = along(start + (end - start) * (i / steps));
    const angle = (i / steps) * turns * Math.PI * 2;
    return [at[0] + 0.006 * dmath.cos(angle), 0.006 * dmath.sin(angle), at[2]];
  });
  const pin = (t: number): Mesh =>
    cylinder({
      radius: 0.003,
      length: 0.034,
      axis: 'y',
      at: along(t),
      segments: 8,
      color: BRASS,
      strip: 'brass',
    });
  const wire = { radius: 0.0012, segments: 5 };
  return merge([
    pin(start),
    pin(end),
    sweep({ section: wire, path, color: STEEL, strip: 'steel_galvanised' }),
  ]);
}

export const desk_lamp = defineAsset({
  name: 'desk_lamp',
  kind: 'prop',
  description: 'balanced-arm desk lamp with an enamel shade',
  tags: ['lamp', 'office', 'light'],
  budget: { triangles: [6000, 1500, 500] },
  paint: { enamel: { colour: ENAMEL, clearcoat: 1 } },
  glow: [{ parts: ['bulb'] }],
  hero: { azDeg: -35, elDeg: 4 },
  build(ctx) {
    const round = ctx.pick([48, 20, 9]);
    const small = ctx.pick([16, 10, 5]);
    const enamel = { segments: round, color: hex(ENAMEL) };

    ctx.part(
      'base',
      lathe({
        ...enamel,
        profile: [
          [0, 0],
          [0.095, 0],
          [0.1, 0.004],
          [0.1, 0.018],
          [0.092, 0.026],
          [0.03, 0.032],
          [0.022, 0.04],
          [0, 0.04],
        ],
      }),
      { paint: 'enamel' },
    );
    const rod = { segments: small, color: STEEL, strip: 'chrome' } as const;
    ctx.part(
      'post',
      cylinder({ ...rod, radius: 0.012, length: 0.04, at: [SHOULDER[0], 0, 0.052] }),
    );
    ctx.part('arm_lower', link(SHOULDER, ELBOW, small));
    ctx.part('arm_upper', link(ELBOW, WRIST, small));
    const knuckle = {
      radius: 0.016,
      length: 0.046,
      segments: small,
      color: BRASS,
      strip: 'brass',
    } as const;
    ctx.part(
      'joints',
      merge([SHOULDER, ELBOW, WRIST].map((at) => cylinder({ ...knuckle, axis: 'y', at }))),
    );
    if (ctx.lod === 0) ctx.part('spring', spring());
    if (ctx.lod < 2)
      ctx.part(
        'switch',
        cylinder({
          radius: 0.008,
          length: 0.012,
          at: [0.06, 0, 0.032],
          segments: small,
          color: DARK,
          strip: 'plastic',
        }),
      );

    // Everything on the head hangs from the wrist and nods with it.
    ctx.group('head', {
      at: WRIST,
      motion: { kind: 'sway', axis: [0, 1, 0], degrees: 8, hz: 0.25 },
    });
    ctx.part('neck', cylinder({ ...rod, radius: 0.011, length: 0.03, at: [0, 0, -0.022] }), {
      parent: 'head',
    });
    ctx.part(
      'shade',
      lathe({
        ...enamel,
        // The outline of the sheet metal: up the inside, over the rim, down the outside.
        profile: [
          [0.01, -0.022],
          [0.026, -0.034],
          [0.034, -0.068],
          [0.085, -0.153],
          [0.088, -0.152],
          [0.085, -0.149],
          [0.036, -0.064],
          [0.03, -0.03],
          [0.01, -0.022],
        ],
      }),
      { parent: 'head', paint: 'enamel' },
    );
    ctx.part(
      'bulb',
      lathe({
        profile: [
          [0.012, -0.134],
          [0.026, -0.122],
          [0.03, -0.104],
          [0.022, -0.079],
          [0.012, -0.054],
          [0.012, -0.026],
        ],
        segments: small,
        caps: true,
        color: BULB,
        strip: 'glass',
      }),
      { parent: 'head' },
    );
    // About 450 lm in a 50° half-angle cone, in candela: the GLB carries it as a real spot light.
    ctx.socket('light', {
      kind: 'light',
      parent: 'head',
      at: [0, 0, -0.12],
      dir: [0, 0, -1],
      data: { light: 'spot', color: '#ffe2a8', intensity: 200, range: 3, cone: 50 },
    });
  },
});

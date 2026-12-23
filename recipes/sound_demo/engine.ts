// The sound demo's engine: a 90° V10 long block, painted cast iron under bare heads and red covers, with its
// manifolds, plenum, plug leads and a belt that drives pump and alternator. Origin = the deck between the
// bearers, crankshaft along X, front +X.

import {
  box,
  cylinder,
  dmath,
  hex,
  type Lod,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  place,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';

/** Paint on cast iron. The library's `iron_cast` has pits finer than a strip can hold across its width:
 *  they came out eight times as tall as wide, like bark. */
const IRON = hex('#4b4f50');
const HEADS = hex('#b9bcbe');
const RED = hex('#9a2a22');
const RUST = hex('#5a3a2a');
const STEEL = hex('#5d6266');
const LEAD = hex('#1c1c1e');
const FILTER = hex('#b07a24');

/** Length of the block along the crankshaft, m. */
const L = 0.7;

interface Pulley {
  readonly y: number;
  readonly z: number;
  readonly r: number;
}
/** Crankshaft, water pump and alternator, seen from the front. */
const PULLEYS: readonly Pulley[] = [
  { y: 0, z: 0.27, r: 0.085 },
  { y: 0, z: 0.435, r: 0.052 },
  { y: 0.275, z: 0.335, r: 0.034 },
];
const DRIVE = L / 2 + 0.03;

/** The belt pulled tight round all pulleys: in every direction it touches the one that reaches furthest. */
function belt(steps: number): Mesh {
  const b = new MeshBuilder();
  const [half, thick] = [0.011, 0.005];
  const { u0, v0, v1 } = stripRect('rubber');
  const uv = [u0, (v0 + v1) / 2] as const;
  const ring = Array.from({ length: steps }, (_, i) => {
    const t = (i / steps) * 2 * Math.PI;
    const [ny, nz] = [dmath.cos(t), dmath.sin(t)];
    const reach = (q: Pulley): number => q.y * ny + q.z * nz + q.r;
    const q = PULLEYS.reduce((far, one) => (reach(one) > reach(far) ? one : far));
    const at = (x: number, off: number): Vec3 => [
      x,
      q.y + ny * (q.r + off),
      q.z + nz * (q.r + off),
    ];
    const v = (p: Vec3, n: Vec3): number => b.vertex({ p, n, uv, color: LEAD });
    return [
      v(at(DRIVE - half, thick), [0, ny, nz]),
      v(at(DRIVE + half, thick), [0, ny, nz]),
      v(at(DRIVE + half, thick), [1, 0, 0]),
      v(at(DRIVE + half, 0), [1, 0, 0]),
      // Its inner side shows where it runs free.
      v(at(DRIVE + half, 0), [0, -ny, -nz]),
      v(at(DRIVE - half, 0), [0, -ny, -nz]),
    ];
  });
  for (let i = 0; i < steps; i++) {
    const [a = [], c = []] = [ring[i], ring[(i + 1) % steps]];
    for (const [k, l] of [
      [0, 1],
      [2, 3],
      [4, 5],
    ] as const)
      b.quad(a[l] ?? 0, a[k] ?? 0, c[k] ?? 0, c[l] ?? 0);
  }
  return mappedOnto(b.build(), 'rubber');
}

/** What hangs on the front and the sides: pulleys, belt, alternator, oil filter. */
function drive(lod: Lod): Mesh[] {
  const round = (
    o: { r: number; long: number; at: Vec3; axis: 'x' | 'y'; color: Vec3 },
    segments: number,
  ): Mesh =>
    cylinder({
      radius: o.r,
      length: o.long,
      segments,
      axis: o.axis,
      color: o.color,
      strip: 'steel_painted',
      at: o.at,
    });
  const wheels = PULLEYS.map(({ y, z, r }, i) =>
    round(
      { r, long: 0.05, at: [DRIVE - 0.012, y, z], axis: 'x', color: STEEL },
      (lod === 0 ? [20, 14, 12] : [10, 6, 6])[i] ?? 6,
    ),
  );
  const alternator = PULLEYS[2] ?? { y: 0, z: 0, r: 0 };
  return [
    ...wheels,
    belt(lod === 0 ? 32 : 10),
    round(
      { r: 0.058, long: 0.17, at: [0.265, alternator.y, alternator.z], axis: 'x', color: HEADS },
      lod === 0 ? 14 : 6,
    ),
    // Screwed on low at the side that faces the front of the stand.
    ...(lod === 0
      ? [
          round({ r: 0.045, long: 0.1, at: [0.12, 0.215, 0.17], axis: 'y', color: FILTER }, 14),
          // The oil filler's cap, on the cover of the near bank.
          place(
            cylinder({
              radius: 0.024,
              length: 0.03,
              segments: 12,
              color: LEAD,
              strip: 'rubber',
              at: [0.16, 0, 0],
            }),
            { roll: Math.PI / 4, at: [0, -0.283 * Math.SQRT1_2, 0.4 + 0.283 * Math.SQRT1_2] },
          ),
        ]
      : []),
  ];
}

/** The block on its bearers, whose top lies at 0.1 m. */
export function engineBlock(lod: Lod): Mesh {
  const pick = <V>(by: readonly [V, V, V]): V => by[lod];
  const bev = pick([0.006, 0.003, 0]);
  const z0 = 0.1;
  const block: Mesh[] = [
    box({
      size: [L - 0.08, 0.34, 0.13],
      at: [0, 0, z0],
      color: IRON,
      strip: 'steel_painted',
      bevel: bev,
    }),
    box({
      size: [L, 0.42, 0.2],
      at: [0, 0, z0 + 0.12],
      color: IRON,
      strip: 'steel_painted',
      bevel: bev,
    }),
  ];
  const deck = z0 + 0.3;
  for (const s of [-1, 1]) {
    const roll = -s * (Math.PI / 4);
    const out = (d: number): Vec3 => [0, s * d * Math.SQRT1_2, deck + d * Math.SQRT1_2];
    const bank = (
      size: Vec3,
      d: number,
      color = IRON,
      strip: 'steel_painted' | 'aluminium' = 'steel_painted',
    ) => place(box({ size, color, strip, bevel: bev }), { roll, at: out(d) });
    block.push(
      place(box({ size: [L - 0.04, 0.2, 0.2], color: IRON, strip: 'steel_painted', bevel: bev }), {
        roll,
        at: [0, s * 0.1, deck - 0.1],
      }),
      bank([L - 0.02, 0.22, 0.1], 0.12, HEADS, 'aluminium'),
      bank([L - 0.08, 0.17, 0.06], 0.215, RED, 'aluminium'),
    );
    if (lod < 2)
      for (let i = 0; i < 5; i++) {
        const x = -0.228 + i * 0.114;
        const [, py, pz] = out(0.17);
        block.push(
          cylinder({
            radius: 0.022,
            length: 0.12,
            segments: pick([10, 6, 4]),
            axis: 'y',
            color: RUST,
            strip: 'iron_rust',
            at: [x, py + s * 0.11, pz - 0.05],
          }),
        );
      }
  }
  block.push(
    box({
      size: [L - 0.12, 0.16, 0.1],
      at: [0, 0, deck + 0.06],
      color: IRON,
      strip: 'aluminium',
      bevel: bev,
    }),
  );
  if (lod < 2) {
    block.push(...drive(lod));
    // Exhaust collectors under each bank's stubs, and intake runners from the plenum to the heads.
    for (const s of [-1, 1]) {
      const [, py, pz] = [0, s * 0.17 * Math.SQRT1_2, deck + 0.17 * Math.SQRT1_2];
      block.push(
        cylinder({
          radius: 0.03,
          length: L - 0.06,
          segments: pick([10, 6, 4]),
          axis: 'x',
          color: RUST,
          strip: 'iron_rust',
          at: [0, py + s * 0.17, pz - 0.05],
        }),
      );
      if (lod === 0)
        for (let i = 0; i < 5; i++)
          block.push(
            place(
              cylinder({
                radius: 0.014,
                length: 0.1,
                segments: pick([8, 6, 4]),
                axis: 'y',
                color: IRON,
                strip: 'aluminium',
              }),
              { at: [-0.228 + i * 0.114, s * 0.09, deck + 0.13], roll: -s * 0.5 },
            ),
          );
    }
    if (lod === 0)
      // Cover bolts: four along either long edge, their heads on the cover's rim.
      for (const s of [-1, 1])
        for (const e of [-1, 1])
          for (let i = 0; i < 4; i++) {
            const d = 0.247;
            const off = e * 0.068;
            block.push(
              place(
                cylinder({
                  radius: 0.009,
                  length: 0.009,
                  segments: 6,
                  color: STEEL,
                  strip: 'steel_painted',
                  at: [-0.24 + i * 0.16, off, 0.06],
                }),
                {
                  roll: -s * (Math.PI / 4),
                  at: [0, s * (d - 0.032) * Math.SQRT1_2, deck + (d - 0.032) * Math.SQRT1_2],
                },
              ),
            );
          }
    if (lod === 0)
      // Plug leads: one per cylinder, from the coil packs on the plenum to each head.
      for (const s of [-1, 1])
        for (let i = 0; i < 5; i++)
          block.push(
            place(
              cylinder({
                radius: 0.004,
                length: 0.13,
                segments: 5,
                axis: 'y',
                color: LEAD,
                strip: 'rubber',
              }),
              { at: [-0.2 + i * 0.1, s * 0.12, deck + 0.17], roll: -s * 0.9 },
            ),
          );
  }
  return merge(block);
}

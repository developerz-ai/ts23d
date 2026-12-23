// What the station's plain brick carries: segmental arches of brick on end over every window and door
// (the type's windows are segment-headed; a stone lintel box stood here), and the railway's framed
// poster boards on the walls passengers walk past.

import {
  box,
  defineMaterial,
  dmath,
  type Lod,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  type OpeningSide,
  place,
  planar,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

/** One brick length: the depth of the ring. */
const RING = 0.225;

/** Bricks standing on end side by side: a brick long up the band, a brick thick along it. */
export const ARCH_BRICK = defineMaterial({
  id: 'station_arch_brick',
  kind: 'bond',
  scaleMetres: RING,
  spanMetres: 4.5,
  roughness: 0.85,
  params: { course: RING, length: 0.075, mortar: 0.009, stagger: 0, variation: 0.3 },
  description: 'A ring of red facing bricks on end, for arches: joints radial, U along the arch.',
});

const YAW: Record<OpeningSide, number> = {
  front: 0,
  left: Math.PI / 2,
  back: Math.PI,
  right: -Math.PI / 2,
};

export interface Head {
  readonly width: number;
  readonly height: number;
  readonly at: Vec3;
  readonly facing: OpeningSide;
  readonly brick: Vec3;
  /** The board that fills the arch over a square sash or door frame. */
  readonly infill: Vec3;
}

/** How far the arch rises over its springing, and how far it stands off the wall, metres. */
export const RISE = 0.11;
const PROUD = 0.125;

/** A segmental arch over an opening, springing from the heads of its jambs. */
export function archHead(o: Head, lod: Lod): Mesh {
  const half = o.width / 2;
  const radius = (half * half + RISE * RISE) / (2 * RISE);
  const spread = dmath.asin(half / radius);
  const n = lod === 0 ? 5 : 3;
  const at = (i: number, r: number): Vec2 => {
    const a = -spread + (2 * spread * i) / n;
    return [r * dmath.sin(a), o.height + RISE - radius + r * dmath.cos(a)];
  };
  const b = new MeshBuilder();
  const strip = stripRect(ARCH_BRICK);
  const perMetre = (strip.u1 - strip.u0) / strip.metres;
  /** A quad of the ring: `ps` counter-clockwise from outside, U by metres along it. */
  const face = (ps: readonly Vec3[], normal: Vec3, us: readonly number[]): void => {
    const ids = ps.map((p, k) =>
      b.vertex({
        p,
        n: normal,
        uv: [strip.u0 + (us[k] ?? 0) * perMetre, k < 2 ? strip.v0 : strip.v1],
        color: o.brick,
      }),
    );
    b.quad(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0, ids[3] ?? 0);
  };
  const step = (2 * spread * (radius + RING / 2)) / n;
  for (let i = 0; i < n; i++) {
    const [a, c] = [at(i, radius), at(i + 1, radius)];
    const [d, e] = [at(i + 1, radius + RING), at(i, radius + RING)];
    const us = [i * step, (i + 1) * step, (i + 1) * step, i * step];
    face(
      [
        [PROUD, ...a],
        [PROUD, ...c],
        [PROUD, ...d],
        [PROUD, ...e],
      ],
      [1, 0, 0],
      us,
    );
    const mid = -spread + (2 * spread * (i + 0.5)) / n;
    face(
      [
        [PROUD, ...e],
        [PROUD, ...d],
        [0, ...d],
        [0, ...e],
      ],
      [0, dmath.sin(mid), dmath.cos(mid)],
      us,
    );
  }
  for (const [i, s] of [
    [0, -1],
    [n, 1],
  ] as const) {
    const [low, high] = [at(i, radius), at(i, radius + RING)];
    const ends: Vec3[] = [
      [0, ...low],
      [PROUD, ...low],
      [PROUD, ...high],
      [0, ...high],
    ];
    // Square to the ring: the skewback leans out with it.
    face(
      s < 0 ? ends : [1, 0, 3, 2].map((k) => ends[k] ?? [0, 0, 0]),
      [0, s * dmath.cos(spread), -dmath.sin(spread)],
      [0, 0.12, 0.12, 0],
    );
  }
  const under = Array.from({ length: n + 1 }, (_, i): Vec3 => [0.05, ...at(n - i, radius)]);
  return place(
    merge([mappedOnto(b.build(), ARCH_BRICK), planar({ points: under, color: o.infill })]),
    { yaw: YAW[o.facing], at: o.at },
  );
}

/** `m` without its triangles that lie wholly at or over `z`. */
export function below(m: Mesh, z: number): Mesh {
  const kept: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [...m.indices.slice(t, t + 3)];
    if (tri.some((v) => (m.positions[v * 3 + 2] ?? 0) < z - 1e-4)) kept.push(...tri);
  }
  return { ...m, indices: Uint32Array.from(kept) };
}

/** Sky and land of the four posters, as printed and a season in the sun. */
const PICTURES: readonly (readonly [Vec3, Vec3])[] = [
  [
    [0.3, 0.46, 0.58],
    [0.5, 0.42, 0.24],
  ],
  [
    [0.62, 0.5, 0.3],
    [0.12, 0.24, 0.12],
  ],
  [
    [0.2, 0.34, 0.5],
    [0.1, 0.22, 0.2],
  ],
  [
    [0.58, 0.55, 0.46],
    [0.36, 0.09, 0.06],
  ],
];
const PAPER: Vec3 = [0.6, 0.56, 0.46];

/** A framed board 1.1 m wide with two posters on it; `k` picks which. */
export function posterBoard(
  o: { readonly at: Vec3; readonly facing: OpeningSide; readonly frame: Vec3; readonly k: number },
  lod: Lod,
): Mesh {
  const [wide, tall, deep] = [1.1, 0.92, 0.035];
  const sheet = (y: number, w: number, z: number, h: number, x: number, top: Vec3, foot: Vec3) => {
    const b = new MeshBuilder();
    const ids = (
      [
        [y - w / 2, z, foot],
        [y + w / 2, z, foot],
        [y + w / 2, z + h, top],
        [y - w / 2, z + h, top],
      ] as const
    ).map(([py, pz, color]) => b.vertex({ p: [x, py, pz], n: [1, 0, 0], uv: [0.5, 0.004], color }));
    b.quad(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0, ids[3] ?? 0);
    return b.build();
  };
  const parts: Mesh[] = [
    lod === 0
      ? box({
          size: [deep, wide, tall],
          at: [deep / 2 - 0.002, 0, 0],
          color: o.frame,
          omit: ['back', 'bottom'],
        })
      : sheet(0, wide, 0, tall, 0.003, o.frame, o.frame),
  ];
  const face = lod === 0 ? deep - 0.002 : 0.003;
  for (const s of [-1, 1]) {
    const [sky, land] = PICTURES[(o.k * 2 + (s + 1) / 2) % PICTURES.length] ?? [PAPER, PAPER];
    if (lod === 0) parts.push(sheet(s * 0.265, 0.47, 0.07, 0.72, face + 0.002, PAPER, PAPER));
    parts.push(sheet(s * 0.265, 0.41, 0.17, 0.58, face + (lod === 0 ? 0.004 : 0.002), sky, land));
  }
  return place(merge(parts), { yaw: YAW[o.facing], at: o.at });
}

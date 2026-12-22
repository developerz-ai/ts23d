// The T-34's turrets, turret frame (origin on the ring, Z up): the Model 1943 hexagon and the 1941
// casting, both undercut to the ring, with the two rolled cheeks the gun mount moves between, the
// roof fittings, the hand rails and the slogan. Walls are cast: plan corners filleted, wall rolled
// into the roof.

import {
  applyAffine,
  box,
  cross,
  cylinder,
  dmath,
  frame,
  type Lod,
  lathe,
  loft,
  type Mesh,
  merge,
  normalize,
  place,
  planar,
  scale,
  sub,
  text,
  type Vec2,
  type Vec3,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { rayHit } from '../_lib/finish/field.ts';
import { CHEEK_R, STRIP_HALF } from './gun.ts';
import { black, cable, greenDark, steel, weldDark, white } from './plan.ts';

export type TurretKind = 'cast1941' | 'hex1943';

/** Matching plan rings, CCW from above, starting at the front right corner. */
export interface Shell {
  /** On the turret ring, drawn in under the wall. */
  readonly base: readonly Vec3[];
  /** The wall's foot, the turret's widest line. */
  readonly belt: readonly Vec3[];
  readonly top: readonly Vec3[];
  /** Wall faces (index of their first corner) that carry a rail: left side, right side, rear. */
  readonly rails: readonly [number, number, number];
}

const between = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Cuts the wall plane off at `belt` metres and draws the ring in to `inset` of the plan. */
function undercut(
  bottom: readonly Vec3[],
  top: readonly Vec3[],
  belt: number,
  inset: number,
  rails: Shell['rails'],
): Shell {
  const h = top[0]?.[2] ?? 1;
  return {
    base: bottom.map(([x, y]): Vec3 => [x * inset, y * inset, 0]),
    belt: bottom.map((p, i) => between(p, top[i] as Vec3, belt / h)),
    top,
    rails,
  };
}

export function turretShell(kind: TurretKind): Shell {
  if (kind === 'hex1943')
    return undercut(
      [
        [1.0, -0.62, 0],
        [1.0, 0.62, 0],
        [0.15, 1.0, 0],
        [-1.1, 0.72, 0],
        [-1.1, -0.72, 0],
        [0.15, -1.0, 0],
      ],
      [
        [0.78, -0.46, 0.72],
        [0.78, 0.46, 0.72],
        [0.1, 0.76, 0.72],
        [-0.92, 0.56, 0.72],
        [-0.92, -0.56, 0.72],
        [0.1, -0.76, 0.72],
      ],
      0.13,
      0.84,
      [2, 4, 3],
    );
  // Cast 1941 turret: narrow nose, rounded sides, long rear overhang.
  const ring = (rx: number, ry: number, z: number, front: number, rear: number): Vec3[] =>
    [
      [front, -ry * 0.62],
      [front, ry * 0.62],
      [front - 0.35, ry * 0.92],
      [0.0, ry],
      [-0.55, ry * 0.95],
      [rear + 0.25, ry * 0.7],
      [rear, ry * 0.3],
      [rear, -ry * 0.3],
      [rear + 0.25, -ry * 0.7],
      [-0.55, -ry * 0.95],
      [0.0, -ry],
      [front - 0.35, -ry * 0.92],
    ].map(([x = 0, y = 0]): Vec3 => [x * rx, y, z]);
  return undercut(
    ring(1, 0.92, 0, 0.98, -1.2),
    ring(0.92, 0.7, 0.72, 0.85, -1.08),
    0.09,
    0.88,
    [3, 9, 6],
  );
}

/** x of the turret's front plate at height z. */
export function frontX(shell: Shell, z: number): number {
  const a = shell.belt[0] as Vec3;
  const b = shell.top[0] as Vec3;
  return a[0] + ((b[0] - a[0]) * (z - a[2])) / (b[2] - a[2]);
}

/** Round a plan polygon's corners: each becomes an arc of `n` segments reaching `d` m along both
 *  of its edges (a quadratic through the corner). n = 0 keeps the polygon. */
function fillet(poly: readonly Vec3[], d: number, n: number): Vec3[] {
  if (n === 0) return [...poly];
  const out: Vec3[] = [];
  poly.forEach((p, i) => {
    const a = sub(poly[(i + poly.length - 1) % poly.length] as Vec3, p);
    const b = sub(poly[(i + 1) % poly.length] as Vec3, p);
    const la = dmath.norm(a);
    const lb = dmath.norm(b);
    const k = Math.min(d, 0.42 * la, 0.42 * lb);
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      const wa = ((1 - t) * (1 - t) * k) / la;
      const wb = (t * t * k) / lb;
      out.push([p[0] + a[0] * wa + b[0] * wb, p[1] + a[1] * wa + b[1] * wb, p[2]]);
    }
  });
  return out;
}

/** Flat plates between two matching rings, facing out. */
const band = (low: readonly Vec3[], high: readonly Vec3[], color: Vec3): Mesh =>
  merge(
    low.map((a, i) => {
      const j = (i + 1) % low.length;
      return planar({
        points: [a, low[j] as Vec3, high[j] as Vec3, high[i] as Vec3],
        color,
        strip: 'iron',
      });
    }),
  );

/**
 * The turret as a casting: the plan's corners are rounded and the wall rolls into the roof over a
 * `c` m radius (LOD0: arcs; LOD1: one chamfer; LOD2: the sharp tapered solid). Flat plates keep
 * flat shading (`weightedNormals`), only the radii bend the light.
 */
export function castShell(shell: Shell, lod: Lod, color: Vec3): Mesh {
  if (lod === 2)
    return merge([
      band(shell.base, shell.belt, color),
      band(shell.belt, shell.top, color),
      planar({ points: shell.top, color, strip: 'iron' }),
    ]);
  const n = lod === 0 ? 3 : 1;
  const c = 0.075;
  const base = fillet(shell.base, 0.12, n);
  const b = fillet(shell.belt, 0.1, n);
  const t = fillet(shell.top, 0.08, n);
  const h = t[0]?.[2] ?? 0.7;
  const foot = b[0]?.[2] ?? 0;
  const cen: Vec3 = [
    t.reduce((x, q) => x + q[0], 0) / t.length,
    t.reduce((x, q) => x + q[1], 0) / t.length,
    h,
  ];
  /** Wall point `c` below the roof edge, the edge itself, and the roof point `c` in from it. */
  const wall = t.map((q, i) => between(q, b[i] as Vec3, c / (h - foot)));
  const roof = t.map((q): Vec3 => {
    const l = dmath.hypot(q[0] - cen[0], q[1] - cen[1]) || 1;
    return [q[0] + ((cen[0] - q[0]) * c) / l, q[1] + ((cen[1] - q[1]) * c) / l, h];
  });
  const arc = (u: number): Vec3[] =>
    t.map((q, i): Vec3 => {
      const s0 = wall[i] as Vec3;
      const s1 = roof[i] as Vec3;
      const w = [(1 - u) * (1 - u), 2 * u * (1 - u), u * u] as const;
      return [
        s0[0] * w[0] + q[0] * w[1] + s1[0] * w[2],
        s0[1] * w[0] + q[1] * w[1] + s1[1] * w[2],
        s0[2] * w[0] + q[2] * w[1] + s1[2] * w[2],
      ];
    });
  const rings = lod === 0 ? [base, b, wall, arc(1 / 3), arc(2 / 3), roof] : [base, b, wall, roof];
  return weightedNormals(loft({ rings, color, strip: 'iron', capStart: true, capEnd: true }), {
    hardAngle: 38,
  });
}

/** Mesh authored flat (x along the wall, y up it, z out) → onto wall face `i`, centred at `up` m
 *  above the belt, `along` m from the face's middle. */
function onWall(shell: Shell, i: number, up: number, along = 0): (m: Mesh) => Mesh {
  const a = shell.belt[i] as Vec3;
  const b = shell.belt[(i + 1) % shell.belt.length] as Vec3;
  const u = normalize(sub(b, a));
  const raw = sub(
    between(shell.top[i] as Vec3, shell.top[(i + 1) % shell.top.length] as Vec3, 0.5),
    between(a, b, 0.5),
  );
  const v = normalize(sub(raw, scale(u, raw[0] * u[0] + raw[1] * u[1] + raw[2] * u[2])));
  const n = cross(u, v);
  const at = between(a, b, 0.5);
  const origin: Vec3 = [
    at[0] + u[0] * along + v[0] * up,
    at[1] + u[1] * along + v[1] * up,
    at[2] + u[2] * along + v[2] * up,
  ];
  return (m) => applyAffine(m, frame(u, v, n, origin));
}

const faceLength = (shell: Shell, i: number): number =>
  dmath.norm(sub(shell.top[(i + 1) % shell.top.length] as Vec3, shell.top[i] as Vec3));

/**
 * White lettering on wall face `i`: smooth strokes, every vertex dropped onto the casting itself
 * and standing 2 mm proud of it. An armour plate is rarely flat (the hexagon's sides warp 2.6 cm
 * corner to corner), and paint must not stand off it like a board.
 */
export function slogan(words: string, shell: Shell, i: number, armour: Mesh, lod: Lod): Mesh {
  const letters = text(words, {
    font: 'sans',
    weight: 0.17,
    cap: 'square',
    height: 0.155,
    segments: lod === 0 ? 3 : 1,
    maxWidth: faceLength(shell, i) * 0.94,
    origin: [0, 0, 0],
    along: [1, 0, 0],
    up: [0, 1, 0],
    align: 'centre',
    color: white,
  });
  const lift = onWall(shell, i, 0.33);
  const flat = lift(letters);
  const far = lift(place(letters, { at: [0, 0, 1] }));
  const positions = new Float32Array(flat.positions);
  for (let k = 0; k < positions.length; k += 3) {
    const p: Vec3 = [positions[k] ?? 0, positions[k + 1] ?? 0, positions[k + 2] ?? 0];
    const n: Vec3 = [
      (far.positions[k] ?? 0) - p[0],
      (far.positions[k + 1] ?? 0) - p[1],
      (far.positions[k + 2] ?? 0) - p[2],
    ];
    const from: Vec3 = [p[0] + n[0] * 0.1, p[1] + n[1] * 0.1, p[2] + n[2] * 0.1];
    const hit = rayHit(armour, from, [-n[0], -n[1], -n[2]]) ?? p;
    for (let c = 0; c < 3; c++) positions[k + c] = (hit[c] ?? 0) + (n[c] ?? 0) * 0.002;
  }
  return { ...flat, positions };
}

/** The two fixed cheeks either side of the gun's strip: barrels of cast armour, shoulders rolled. */
export function cheeks(shell: Shell, z: number, lod: Lod, color: Vec3): Mesh {
  const x = frontX(shell, z);
  const inner = STRIP_HALF + 0.012;
  const profile: Vec2[] =
    lod === 0
      ? [
          [0, inner],
          [CHEEK_R, inner],
          [CHEEK_R, inner + 0.1],
          [CHEEK_R * 0.94, inner + 0.17],
          [CHEEK_R * 0.76, inner + 0.23],
          [CHEEK_R * 0.45, inner + 0.262],
          [0, inner + 0.27],
        ]
      : lod === 1
        ? [
            [0, inner],
            [CHEEK_R, inner],
            [CHEEK_R, inner + 0.13],
            [CHEEK_R * 0.6, inner + 0.25],
            [0, inner + 0.27],
          ]
        : [
            [CHEEK_R, inner],
            [CHEEK_R * 0.93, inner + 0.19],
            [0, inner + 0.26],
          ];
  const segments = ([32, 14, 8] as const)[lod];
  const left = lathe({ profile, segments, axis: 'y', color, caps: false });
  return merge([place(left, { at: [x, 0, z] }), place(left, { at: [x, 0, z], scale: [1, -1, 1] })]);
}

/** The commander's cupola: a drum with five framed vision slits under a two-leaf hatch. */
export function cupola(at: Vec2, roof: number, lod: Lod, segments: number, paint: Vec3): Mesh {
  const drum = lathe({
    profile:
      lod === 0
        ? [
            [0.36, roof - 0.02],
            [0.36, roof + 0.025],
            [0.33, roof + 0.035],
            [0.325, roof + 0.19],
            [0.3, roof + 0.225],
            [0.27, roof + 0.235],
            [0.265, roof + 0.262],
            [0.25, roof + 0.28],
            [0, roof + 0.28],
          ]
        : [
            [0.34, roof - 0.02],
            [0.33, roof + 0.18],
            [0.25, roof + 0.28],
            [0, roof + 0.28],
          ],
    segments: lod === 0 ? 28 : segments,
    color: paint,
  });
  const parts = [drum];
  if (lod === 0) {
    for (let i = 0; i < 5; i++) {
      const slit = merge([
        box({ size: [0.02, 0.2, 0.075], at: [0.326, 0, roof + 0.075], color: paint, bevel: 0.006 }),
        box({ size: [0.004, 0.14, 0.024], at: [0.3365, 0, roof + 0.1], color: black }),
      ]);
      parts.push(place(slit, { yaw: (i / 5) * Math.PI * 2 }));
    }
    parts.push(
      // The split between the hatch leaves, their hinges and the pistol grip handle.
      box({ size: [0.008, 0.48, 0.003], at: [0, 0, roof + 0.28], color: black }),
      ...[1, -1].map((s) =>
        cylinder({
          radius: 0.014,
          length: 0.09,
          segments: 6,
          axis: 'y',
          at: [s * 0.235, 0, roof + 0.284],
          color: greenDark,
        }),
      ),
      cable(
        [
          [0.05, 0.06, roof + 0.278],
          [0.05, 0.06, roof + 0.31],
          [0.05, 0.17, roof + 0.31],
          [0.05, 0.17, roof + 0.278],
        ],
        0.014,
        steel,
      ),
    );
  }
  return place(merge(parts), { at: [at[0], at[1], 0] });
}

/** A lifting eye: a ring of bar standing on the roof edge. */
const liftingEye = (at: Vec3, yaw: number): Mesh =>
  place(
    cable(
      Array.from({ length: 7 }, (_, i): Vec3 => {
        const a = (-0.25 + (i / 6) * 1.5) * Math.PI;
        return [0.034 * dmath.cos(a), 0, 0.03 + 0.034 * dmath.sin(a)];
      }),
      0.016,
      steel,
    ),
    { at, yaw },
  );

/** Hatches, periscopes, lifting eyes and rails, by model. LOD0 and LOD1 only. */
export function turretKit(
  kind: TurretKind,
  shell: Shell,
  lod: Lod,
  segments: number,
  paint: Vec3,
): Mesh {
  const roof = shell.top[0]?.[2] ?? 0.7;
  const parts: Mesh[] = [];
  /** A round roof lid: a rim, a dished plate, its hinge at the front. */
  const lid = (x: number, y: number, r: number): Mesh =>
    lathe({
      profile: [
        [r, roof - 0.02],
        [r, roof + 0.022],
        [r * 0.94, roof + 0.034],
        [r * 0.8, roof + 0.05],
        [0, roof + 0.062],
      ],
      segments: lod === 0 ? 24 : segments,
      at: [x, y, 0],
      color: paint,
    });
  /** A periscope head: a stub drum under a turning hood (the 1941 PT-4-7 stands taller). */
  const tall = kind === 'cast1941' ? 0.13 : 0.08;
  const periscope = (x: number, y: number): Mesh =>
    merge([
      lathe({
        profile: [
          [0.07, roof - 0.02],
          [0.07, roof + 0.03],
          [0.055, roof + 0.045],
          [0, roof + 0.045],
        ],
        segments: lod === 0 ? 12 : 8,
        at: [x, y, 0],
        color: paint,
      }),
      box({
        size: [0.075, 0.085, tall],
        at: [x, y, roof + 0.035],
        color: paint,
        ...(lod === 0 ? { bevel: 0.015 } : {}),
      }),
      ...(lod === 0
        ? [
            box({
              size: [0.004, 0.06, 0.03],
              at: [x + 0.038, y, roof + tall - 0.015],
              color: black,
            }),
          ]
        : []),
    ]);
  if (kind === 'hex1943') {
    parts.push(lid(-0.33, -0.34, 0.27), periscope(0.36, -0.28));
    if (lod === 0)
      parts.push(
        box({
          size: [0.09, 0.16, 0.04],
          at: [-0.04, -0.34, roof - 0.005],
          color: greenDark,
          bevel: 0.008,
        }),
        // The fan's dome behind the hatches.
        lathe({
          profile: [
            [0.13, roof - 0.01],
            [0.125, roof + 0.02],
            [0.08, roof + 0.05],
            [0, roof + 0.06],
          ],
          segments: 16,
          at: [-0.74, 0, 0],
          color: paint,
        }),
      );
  } else {
    // The 1941 turret's single big hatch, hinged at the front.
    parts.push(
      box({
        size: [0.9, 0.82, 0.05],
        at: [-0.35, 0, roof - 0.01],
        color: paint,
        ...(lod === 0 ? { bevel: 0.016 } : {}),
      }),
      periscope(0.42, 0.28),
      periscope(0.42, -0.28),
    );
    if (lod === 0)
      parts.push(
        box({ size: [0.93, 0.85, 0.012], at: [-0.35, 0, roof - 0.004], color: weldDark }),
        ...[1, -1].map((s) =>
          cylinder({
            radius: 0.026,
            length: 0.16,
            segments: 8,
            axis: 'y',
            at: [0.115, s * 0.26, roof + 0.022],
            color: greenDark,
          }),
        ),
        lathe({
          profile: [
            [0.08, roof + 0.038],
            [0.07, roof + 0.052],
            [0, roof + 0.056],
          ],
          segments: 14,
          at: [-0.35, 0, 0],
          color: greenDark,
          caps: false,
        }),
      );
  }
  if (lod > 0) return merge(parts);
  for (const [k, i] of shell.rails.entries()) {
    const half = Math.min(0.3, faceLength(shell, i) * 0.36);
    const y = k === 2 ? 0.36 : 0.42;
    parts.push(
      onWall(
        shell,
        i,
        y,
      )(
        cable(
          // Feet run 1.5 cm into the wall they are welded to.
          [
            [-half, 0, -0.015],
            [-half, 0, 0.055],
            [half, 0, 0.055],
            [half, 0, -0.015],
          ],
          0.024,
          steel,
          6,
        ),
      ),
    );
  }
  for (const s of [1, -1])
    parts.push(
      liftingEye([0.6, s * 0.4, roof - 0.012], 0.5 * s),
      liftingEye([-0.72, s * 0.46, roof - 0.012], -0.5 * s),
    );
  // Vision slit and pistol port, forward and aft on each side; the rear port's plug.
  const slit = merge([
    box({ size: [0.13, 0.05, 0.012], at: [0, 0, -0.004], color: paint, bevel: 0.004 }),
    box({ size: [0.095, 0.014, 0.004], at: [0, 0, 0.0065], color: black }),
  ]);
  const plug = lathe({
    profile: [
      [0.05, -0.01],
      [0.046, 0.022],
      [0.022, 0.034],
      [0, 0.036],
    ],
    segments: 12,
    color: greenDark,
  });
  const [left, right, rear] = shell.rails;
  const face = faceLength(shell, left);
  parts.push(
    onWall(shell, left, 0.2, -face * 0.3)(slit),
    onWall(shell, right, 0.2, face * 0.3)(slit),
    onWall(shell, left, 0.16, face * 0.12)(plug),
    onWall(shell, right, 0.16, -face * 0.12)(plug),
    onWall(shell, rear, 0.17)(plug),
  );
  return merge(parts);
}

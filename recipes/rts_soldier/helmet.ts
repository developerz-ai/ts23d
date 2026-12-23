// The Warden's helmet: a sallet drawn as outlines whose lower edge is not level. Over the brow it
// sits above the visor, at the temples it drops to cover the ears and behind it sweeps out into a
// neck guard; a curved dark visor band with its amber slit follows the face, and the team crest is
// a fin on the helmet's own midline, leaning forward.

import {
  dmath,
  type Lod,
  lathe,
  loft,
  type Mesh,
  MeshBuilder,
  merge,
  place,
  prism,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { without } from '../_lib/rts/far-marks.ts';
import { HEAD, HEAD_R, headAlong, headOn } from '../_lib/rts/head.ts';
import { panel, spotOn } from '../_lib/rts/panel.ts';
import { plate } from '../_lib/rts/plate.ts';
import { BONE, BONE_DARK, BONE_EDGE, BRASS, GLOW, IRON, SEG, TEAM } from '../_lib/rts/style.ts';

/** The shell stands this far off the skull. */
const AIR = 0.026;
/** Crown of the shell. */
const TOP = HEAD[2] + HEAD_R[2] + AIR;
const CENTRE: Vec3 = [HEAD[0] - 0.008, 0, HEAD[2]];

const step = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The shell's lower edge at angle `a` from the front: brow, temple, nape. */
const rim = (a: number): number => {
  const d = Math.abs((a * 180) / Math.PI);
  return 0.044 - 0.112 * step(48, 82, d) - 0.03 * step(110, 180, d);
};

/** The shell's reach at angle `a`, `up` 0 at the rim … 1 at the crown; the neck guard flares. */
function shellAt(a: number, up: number): Vec3 {
  const [c, s] = [dmath.cos(a), dmath.sin(a)];
  const behind = step(100, 180, Math.abs((a * 180) / Math.PI));
  const flare = 0.034 * behind * (1 - step(0, 0.35, up)) + 0.006 * (1 - step(0, 0.1, up));
  // A quarter circle in height gives a round crown from few outlines.
  const lie = up * (Math.PI / 2);
  const k = dmath.pow(dmath.cos(lie), 0.62);
  const rx = (c > 0 ? HEAD_R[0] + 0.01 : HEAD_R[0] + 0.012) + AIR;
  const ry = HEAD_R[1] + AIR;
  const z0 = CENTRE[2] + rim(a);
  return [CENTRE[0] + c * (rx * k + flare), s * (ry * k + flare), z0 + (TOP - z0) * dmath.sin(lie)];
}

export function helmetShell(lod: Lod): Mesh {
  const n = SEG(lod, 20, 12, 6);
  const ups =
    lod === 0 ? [0, 0.12, 0.34, 0.56, 0.76, 0.92] : lod === 1 ? [0, 0.3, 0.6, 0.88] : [0, 0.62];
  const ring = (up: number, k = 1): Vec3[] =>
    Array.from({ length: n }, (_, i): Vec3 => {
      // Far: a flat to the front, so the visor lies on it.
      const a = ((i + (lod === 2 ? 0.5 : 0)) / n) * Math.PI * 2;
      const p = shellAt(a > Math.PI ? a - Math.PI * 2 : a, up);
      return [CENTRE[0] + (p[0] - CENTRE[0]) * k, p[1] * k, p[2]];
    });
  // The rim turns in under itself, so the shell has a thickness from below.
  const rings = [...(lod < 2 ? [ring(0, 0.86)] : []), ...ups.map((u) => ring(u))];
  const shell = loft({ rings, color: BONE, capEnd: true });
  return lod === 2 ? merge([shell, lining(ring(0))]) : shell;
}

/** The far helmet's dark inside, from the brow back down to the nape, behind the face: without it one
 *  looked through the neck guard on either side of the cheeks. */
function lining(rim: readonly Vec3[]): Mesh {
  const b = new MeshBuilder();
  const { u0, v0, v1 } = stripRect('plain');
  const n: Vec3 = [0.6, 0, -0.8];
  const ids = rim.map((p) => b.vertex({ p, n, uv: [u0, (v0 + v1) / 2], color: IRON }));
  const quad = (...q: readonly [number, number, number, number]): void => {
    const [i, j, k, l] = q.map((c) => ids[c] ?? 0) as [number, number, number, number];
    b.quad(i, j, k, l);
  };
  // The rim runs counter-clockwise from above; from below that is backwards.
  quad(0, 5, 4, 1);
  quad(1, 4, 3, 2);
  return b.build();
}

/** Dark visor band and, prouder, its lit slit. */
export function visor(lod: Lod): { frame: Mesh | null; slit: Mesh } {
  const band = (z0: number, z1: number, half: number, lift: number, color: Vec3): Mesh =>
    panel({
      lod,
      on: headOn(lod),
      from: headAlong(lod, z0),
      to: headAlong(lod, z1),
      half: [half, half],
      lift,
      rows: 1,
      cols: SEG(lod, 10, 6, 2),
      color,
    });
  return {
    // Deep enough that the nose stays behind it; far away the slit alone.
    frame: lod < 2 ? band(-0.026, 0.05, 1.12, 0.029, IRON) : null,
    slit: band(-0.004, 0.022, 0.92, 0.034, GLOW),
  };
}

/** The band riveted round the shell over the visor, the crest's rail, and a guard on each cheek. */
export const helmetTrim = (lod: Lod): Mesh =>
  merge([
    panel({
      lod,
      on: headOn(lod),
      from: headAlong(lod, 0.046),
      to: headAlong(lod, 0.066),
      half: [1.16, 1.0],
      lift: [0.05, 0.044],
      rows: 1,
      cols: SEG(lod, 10, 6, 2),
      color: BONE_DARK,
    }),
    fin(lod, 0.012, [0.016, 0.014], 0.05, BONE_DARK),
    ...(lod === 0 ? [cheek(lod, 1), cheek(lod, -1), rolledRim(), seam(), ...rivets()] : []),
  ]);

/** `p` on the shell, `off` metres out from its axis. */
const proud = (a: number, up: number, off: number): Vec3 => {
  const p = shellAt(a, up);
  return [p[0] + dmath.cos(a) * off, p[1] + dmath.sin(a) * off, p[2]];
};
/** Angles of the shell's own sides, so what lies on it lies on its flats. */
const SIDES = 20;
const turn = (i: number): number => {
  const a = (i / SIDES) * Math.PI * 2;
  return a > Math.PI ? a - Math.PI * 2 : a;
};

/** The shell's edge, rolled outward: a bead all round, paler where hands and hatches rub it. */
function rolledRim(): Mesh {
  const ring = (up: number, off: number, down = 0): Vec3[] =>
    Array.from({ length: SIDES }, (_, i): Vec3 => {
      const [x, y, z] = proud(turn(i), up, off);
      return [x, y, z - down];
    });
  return loft({
    rings: [ring(0, -0.002, 0.003), ring(0.015, 0.0065), ring(0.07, -0.001)],
    color: BONE_EDGE,
  });
}

/** Where the skull piece laps the skirt: a dark line from one end of the brow band round the back. */
function seam(): Mesh {
  const b = new MeshBuilder();
  const { u0, v0, v1 } = stripRect('plain');
  const at = Array.from({ length: 13 }, (_, i) => 4 + i);
  const rows = at.map((i) =>
    [0.395, 0.425].map((up) => {
      const a = turn(i);
      return b.vertex({
        p: proud(a, up, 0.0012),
        n: [dmath.cos(a), dmath.sin(a), 0],
        uv: [u0, (v0 + v1) / 2],
        color: IRON,
      });
    }),
  );
  for (let i = 1; i < rows.length; i++) {
    const [[p = 0, q = 0] = [], [r = 0, s = 0] = []] = [rows[i - 1], rows[i]];
    b.quad(p, r, s, q);
  }
  return b.build();
}

/** Rivets under the seam, three a side. */
const rivets = (): Mesh[] =>
  [5, 7, 9, 11, 13, 15].map((i) => {
    const a = turn(i);
    const head = lathe({
      profile: [
        [0.0085, -0.002],
        [0, 0.006],
      ],
      segments: 6,
      color: BRASS,
    });
    return place(place(head, { pitch: Math.PI / 2 }), { yaw: a, at: proud(a, 0.3, 0) });
  });

/** The cheek guard: a keeled plate hung over the shell's side, on the rivet it swings from. */
function cheek(lod: Lod, side: 1 | -1): Mesh {
  const on = headOn(lod);
  const hung = side * 1.5;
  const at = spotOn(on, headAlong(lod, 0.026), hung, 0.05);
  const rivet = lathe({
    profile: [
      [0.01, -0.01],
      [0.01, 0.004],
      [0.006, 0.007],
      [0, 0.007],
    ],
    segments: 6,
    faceted: true,
    color: BRASS,
  });
  return merge([
    plate({
      lod,
      on,
      from: headAlong(lod, -0.078),
      to: headAlong(lod, 0.044),
      half: [0.3, 0.46],
      centre: hung,
      lift: [0.04, 0.036],
      keel: 0.01,
      rows: 1,
      cols: 4,
      color: BONE,
    }),
    place(place(rivet, { pitch: Math.PI / 2 }), { yaw: at.yaw, at: at.at }),
  ]);
}

/** A fin standing on the shell's midline, `rise` tall in front and behind, `sink` m into it; `lean`
 *  moves its outline before it is cut from the plate, so its edges are lit as they stand. */
function fin(
  lod: Lod,
  sink: number,
  rise: readonly [number, number],
  depth: number,
  color: Vec3,
  lean: (p: Vec2) => Vec2 = (p) => p,
): Mesh {
  const n = SEG(lod, 9, 5, 3);
  // Along the midline from over the brow (0) across the crown to the back of the skull (1).
  const mid = (t: number, h: number): Vec2 => {
    const th = 0.95 + (2.62 - 0.95) * t;
    const up = 1 - Math.abs(th - Math.PI / 2) / (Math.PI / 2);
    const p = shellAt(th < Math.PI / 2 ? 0 : Math.PI, up);
    const l = dmath.hypot(p[0] - CENTRE[0], p[2] - CENTRE[2]);
    const k = 1 + h / l;
    return [CENTRE[0] + (p[0] - CENTRE[0]) * k, CENTRE[2] + (p[2] - CENTRE[2]) * k];
  };
  const at = Array.from({ length: n + 1 }, (_, i) => i / n);
  const profile = [
    ...at.map((t) => mid(t, rise[0] + (rise[1] - rise[0]) * t)),
    // Far away its foot is one straight line, down inside the shell.
    ...(lod === 2 ? [1, 0] : at.toReversed()).map((t) => mid(t, -sink)),
  ];
  return prism({ profile: profile.map(lean), depth, plane: 'xz', color });
}

/** The team crest: a forward-raked fin whose tail sweeps off the back of the helmet. */
export const crest = (lod: Lod): Mesh => {
  const whole = fin(lod, lod === 2 ? 0.035 : 0.01, [0.085, 0.045], 0.03, TEAM, ([x, z]) => {
    // Rake: the taller it stands, the further forward it leans.
    const h = dmath.hypot(x - CENTRE[0], z - CENTRE[2]) - (HEAD_R[2] + AIR);
    return h > 0.02 && z > CENTRE[2] ? [x + 0.5 * h * (x > CENTRE[0] ? 1 : -0.6), z] : [x, z];
  });
  // Far away its foot, which rises forward inside the helmet, pays for the front of the carbine.
  return lod === 2 ? without(whole, ({ n }) => n[2] < -0.8 && n[0] > 0) : whole;
};

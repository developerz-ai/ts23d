// What makes the Warden Hall a hall from afar. At LOD2 it is a plain shell of 554 triangles, and the scene
// is looked at from where the hall is the picture: without its coursed stone, its piers, its timbered gable,
// its round window and its two beacons it was a barn. All of it is drawn here as flat faces a few
// centimetres off the shell, each in front of the last: stone, timber and surrounds, light, glazing bars.
// Sizes and places are the hall's own (rts_barracks), so that nothing moves when the LOD switches.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { HALL_LAMPLIGHT, HALL_PLAN, HALL_TIMBER } from '../_lib/rts/hall-plan.ts';
import { BONE, BONE_DARK, GLOW, IRON } from '../_lib/rts/style.ts';

const { half: HALF, course: COURSE, plinth: PLINTH, eaves: EAVES, ridge: RIDGE } = HALL_PLAN;
const { gate: GATE, tower: TOWER, window: WINDOW, round: ROUND } = HALL_PLAN;
/** Sides of the round window, and the width of a glazing bar, m. */
const ROUND_SIDES = 8;
const BAR = 0.07;

/** How far each layer stands off the shell, m. */
const OFF = { stone: 0.015, dark: 0.03, light: 0.045, bar: 0.06 } as const;
/** One row of the brick strip, laid so large that its six courses are the hall's: 0.5 m each, of blocks a
 * metre long. (The stone strip is rubble: the hall is dressed.) */
const BAND = 6 * COURSE;
const BLOCK = { painted: 0.225, laid: 1 } as const;
/** The panes near by have a glow of their own; these are that much lighter. */
const LAMPLIT: Vec3 = [HALL_LAMPLIGHT[0] * 1.4, HALL_LAMPLIGHT[1] * 1.4, HALL_LAMPLIGHT[2] * 1.4];
/** Piers and surrounds are the darker stone, stained by what runs down them. */
const STAINED: Vec3 = [BONE_DARK[0] * 0.62, BONE_DARK[1] * 0.62, BONE_DARK[2] * 0.6];

/** A wall to draw on: where it starts at the plinth's top, the way along it, and the way out of it. */
interface Face {
  readonly from: Vec3;
  readonly along: Vec3;
  readonly out: Vec3;
}

const on = (f: Face, t: number, z: number, off: number): Vec3 => [
  f.from[0] + f.along[0] * t + f.out[0] * off,
  f.from[1] + f.along[1] * t + f.out[1] * off,
  z,
];

/** A flat polygon on a wall, its corners (metres along, height) counter-clockwise as seen from outside. */
function flat(
  mb: MeshBuilder,
  f: Face,
  off: number,
  corners: readonly Vec2[],
  color: Vec3,
  uv: (t: number, z: number) => Vec2,
): void {
  // Along some walls one goes to the left as seen from outside.
  const right = f.along[1] * f.out[0] - f.along[0] * f.out[1] > 0;
  const ids = (right ? corners : [...corners].reverse()).map(([t, z]) =>
    mb.vertex({ p: on(f, t, z, off), n: f.out, uv: uv(t, z), color }),
  );
  for (let k = 1; k + 1 < ids.length; k++) mb.tri(ids[0] ?? 0, ids[k] ?? 0, ids[k + 1] ?? 0);
}

const rect = (t0: number, t1: number, z0: number, z1: number): Vec2[] => [
  [t0, z0],
  [t1, z0],
  [t1, z1],
  [t0, z1],
];

/** The brick strip's UV along a wall, and up it over a band that starts at `foot`. */
function laid(foot: number): (t: number, z: number) => Vec2 {
  const r = stripRect('brick');
  const long = (r.metres * BLOCK.laid) / BLOCK.painted;
  return (t, z) => [
    r.u0 + (t / long) * (r.u1 - r.u0),
    r.v0 + (r.v1 - r.v0) * Math.min(1, Math.max(0, (z - foot) / BAND)),
  ];
}

const plain = (): Vec2 => {
  const r = stripRect('plain');
  return [(r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2];
};

/** The four walls' outer faces, from the plinth to the eaves. */
const T = HALL_PLAN.wall / 2;
const [X, Y] = [HALF.x + T, HALF.y + T];
const FRONT: Face = { from: [X, -Y, 0], along: [0, 1, 0], out: [1, 0, 0] };
const BACK: Face = { from: [-X, Y, 0], along: [0, -1, 0], out: [-1, 0, 0] };
const LEFT: Face = { from: [X, Y, 0], along: [-1, 0, 0], out: [0, 1, 0] };
const RIGHT: Face = { from: [-X, -Y, 0], along: [1, 0, 0], out: [0, -1, 0] };

/** Heights from `z0` to `z1` cut where a row of the strip ends. */
const bands = (z0: number, z1: number): (readonly [number, number])[] =>
  Array.from({ length: Math.ceil((z1 - z0) / BAND) }, (_, k) => [
    z0 + k * BAND,
    Math.min(z1, z0 + (k + 1) * BAND),
  ]);

function stone(): Mesh {
  const mb = new MeshBuilder();
  const wall = (f: Face, t0: number, t1: number, foot: number): void => {
    for (const [z0, z1] of bands(PLINTH, EAVES)) {
      if (z1 <= foot) continue;
      flat(mb, f, OFF.stone, rect(t0, t1, Math.max(z0, foot), z1), BONE, laid(z0));
    }
  };
  const [gate0, gate1] = [Y - GATE.half, Y + GATE.half];
  wall(FRONT, 0, gate0, PLINTH);
  wall(FRONT, gate0, gate1, GATE.top);
  wall(FRONT, gate1, 2 * Y, PLINTH);
  wall(BACK, 0, 2 * Y, PLINTH);
  wall(LEFT, 0, 2 * X, PLINTH);
  wall(RIGHT, 0, 2 * X, PLINTH);
  return mappedOnto(mb.build(), 'brick');
}

/** Coursed stone round a tower's drum, but for what stands inside the hall. */
function drum(s: 1 | -1): Mesh {
  const mb = new MeshBuilder();
  const SIDES = 8;
  const r = TOWER.r + OFF.stone / dmath.cos(Math.PI / SIDES);
  const at = (k: number): Vec2 => [
    TOWER.x + r * dmath.cos((2 * Math.PI * k) / SIDES),
    s * TOWER.y + r * dmath.sin((2 * Math.PI * k) / SIDES),
  ];
  const inside = ([x, y]: Vec2): boolean => x > -X - 0.01 && s * y < Y + 0.01;
  for (let k = 0; k < SIDES; k++) {
    const [a, b] = [at(k), at(k + 1)];
    if (inside(a) && inside(b)) continue;
    const long = dmath.hypot(b[0] - a[0], b[1] - a[1]);
    const along: Vec3 = [(b[0] - a[0]) / long, (b[1] - a[1]) / long, 0];
    const face: Face = { from: [a[0], a[1], 0], along, out: [along[1], -along[0], 0] };
    for (const [z0, z1] of bands(1, TOWER.height - 0.02)) {
      const uv = laid(z0);
      flat(mb, face, 0, rect(0, long, z0, z1), BONE, (t, z) => uv(t + k * long, z));
    }
  }
  return mappedOnto(mb.build(), 'brick');
}

/** Piers at the bays, and the windows between them: surround, light, and the bars across it. */
function bayWork(): { readonly piers: Mesh; readonly surrounds: Mesh; readonly lights: Mesh } {
  const [piers, surrounds, lights] = [new MeshBuilder(), new MeshBuilder(), new MeshBuilder()];
  const { front, side } = HALL_PLAN.bays;
  // Counted as the hall counts them, from where each wall's first bay begins: on the sides that is the
  // far end of the face as it is drawn here.
  for (const { face, first, step, count } of [
    { face: FRONT, first: T, step: (2 * HALF.y) / front, count: front },
    { face: BACK, first: T, step: (2 * HALF.y) / front, count: front },
    { face: LEFT, first: 2 * HALF.x, step: -(2 * HALF.x - 2 * T) / side, count: side },
    { face: RIGHT, first: 2 * HALF.x, step: -(2 * HALF.x - 2 * T) / side, count: side },
  ])
    for (let k = 0; k < count; k++) {
      const start = first + k * step;
      const m = start + step / 2;
      /** Whether a place on the front, `t` along it, lies in the gate or hard by it. */
      const gated = (t: number): boolean => face === FRONT && Math.abs(t - Y) < GATE.half + 0.01;
      if (!gated(start))
        flat(piers, face, OFF.dark, rect(start - 0.2, start + 0.2, PLINTH, EAVES), STAINED, plain);
      // A bay the gate reaches into has no window.
      if (gated(m - step / 4) || gated(m + step / 4)) continue;
      const [w, s, bar] = [WINDOW.wide / 2, WINDOW.surround, BAR / 2];
      const [z0, z1] = [WINDOW.foot, WINDOW.foot + WINDOW.high];
      const across = z0 + WINDOW.high / 2;
      flat(surrounds, face, OFF.dark, rect(m - w - s, m + w + s, z0 - s, z1 + s), STAINED, plain);
      flat(lights, face, OFF.light, rect(m - w, m + w, z0, z1), LAMPLIT, plain);
      flat(surrounds, face, OFF.bar, rect(m - bar, m + bar, z0, z1), HALL_TIMBER, plain);
      flat(
        surrounds,
        face,
        OFF.bar,
        rect(m - w, m + w, across - bar, across + bar),
        HALL_TIMBER,
        plain,
      );
    }
  const done = (mb: MeshBuilder): Mesh => mappedOnto(mb.build(), 'plain');
  return { piers: done(piers), surrounds: done(surrounds), lights: done(lights) };
}

/** The beams of the two gables, as the hall lays them (rts_barracks/roof.ts `gables`). */
function gableFrame(): Mesh {
  const mb = new MeshBuilder();
  const [foot, h] = [EAVES + 0.14, RIDGE - EAVES];
  for (const f of [FRONT, BACK]) {
    const beam = (a: Vec2, b: Vec2): void => {
      const long = dmath.hypot(b[0] - a[0], b[1] - a[1]);
      const [dx, dz] = [((b[0] - a[0]) / long) * 0.13, ((b[1] - a[1]) / long) * 0.13];
      const corners: Vec2[] = [
        [a[0] + dz, a[1] - dx],
        [b[0] + dz, b[1] - dx],
        [b[0] - dz, b[1] + dx],
        [a[0] - dz, a[1] + dx],
      ];
      flat(mb, f, OFF.dark, corners, HALL_TIMBER, plain);
    };
    beam([0.45, foot], [2 * Y - 0.45, foot]);
    beam([Y, foot + 0.13], [Y, RIDGE - 0.35]);
    beam([Y - HALF.y * 0.55, foot], [Y - 0.12, EAVES + h * 0.62]);
    beam([Y + 0.12, EAVES + h * 0.62], [Y + HALF.y * 0.55, foot]);
  }
  return mappedOnto(mb.build(), 'plain');
}

/** The round window over the gate: its stone ring with the bars across, and its light. */
function roundWindow(): { readonly ring: Mesh; readonly light: Mesh } {
  const [ring, light] = [new MeshBuilder(), new MeshBuilder()];
  const disc = (r: number): Vec2[] =>
    Array.from({ length: ROUND_SIDES }, (_, k) => {
      const a = (2 * Math.PI * (k + 0.5)) / ROUND_SIDES;
      return [Y + r * dmath.cos(a), ROUND.z + r * dmath.sin(a)];
    });
  flat(ring, FRONT, OFF.dark, disc(ROUND.ring), BONE_DARK, plain);
  flat(light, FRONT, OFF.light, disc(ROUND.glass), HALL_LAMPLIGHT, plain);
  const [g, b] = [ROUND.glass * 0.94, BAR / 2];
  flat(ring, FRONT, OFF.bar, rect(Y - b, Y + b, ROUND.z - g, ROUND.z + g), HALL_TIMBER, plain);
  flat(ring, FRONT, OFF.bar, rect(Y - g, Y + g, ROUND.z - b, ROUND.z + b), HALL_TIMBER, plain);
  return { ring: mappedOnto(ring.build(), 'plain'), light: mappedOnto(light.build(), 'plain') };
}

/** A beacon on its mast over a tower's cone: three flat sides of mast, a light of eight faces. */
function beacon(s: 1 | -1): Mesh {
  const mb = new MeshBuilder();
  const [x, y, top] = [TOWER.x, s * TOWER.y, TOWER.height];
  const tri = (a: Vec3, b: Vec3, c: Vec3, color: Vec3): void => {
    const [u, v] = [
      [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
    ] as const;
    const n: Vec3 = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    const l = dmath.norm(n) || 1;
    const ids = [a, b, c].map((p) =>
      mb.vertex({ p, n: [n[0] / l, n[1] / l, n[2] / l], uv: plain(), color }),
    );
    mb.tri(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0);
  };
  const round = (r: number, n: number, z: number): Vec3[] =>
    Array.from({ length: n }, (_, k) => {
      const a = (2 * Math.PI * k) / n;
      return [x + r * dmath.cos(a), y + r * dmath.sin(a), z];
    });
  const [low, high] = [round(0.07, 3, top + 2.3), round(0.07, 3, top + 3.45)];
  low.forEach((a, k) => {
    const [b, c, d] = [low[(k + 1) % 3] ?? a, high[(k + 1) % 3] ?? a, high[k] ?? a];
    tri(a, b, c, IRON);
    tri(a, c, d, IRON);
  });
  const middle = round(0.27, 4, top + 3.56);
  middle.forEach((a, k) => {
    const b = middle[(k + 1) % 4] ?? a;
    tri(a, b, [x, y, top + 3.9], GLOW);
    tri(b, a, [x, y, top + 3.25], GLOW);
  });
  return mappedOnto(mb.build(), 'plain');
}

/** The hall's far dressing in the hall's own frame, each piece under the name the hall gives it near by:
 * so it glows where that does. The stone, and the light in front of the shell's own panes, have none. */
export function farHall(): Readonly<Record<string, Mesh>> {
  const { piers, surrounds, lights } = bayWork();
  const { ring, light } = roundWindow();
  return {
    far_stone: merge([stone(), drum(1), drum(-1)]),
    far_lights: lights,
    pilasters: piers,
    window_frames: surrounds,
    gable_frame: gableFrame(),
    oculus_ring: ring,
    oculus: light,
    beacon_l: beacon(1),
    beacon_r: beacon(-1),
  };
}

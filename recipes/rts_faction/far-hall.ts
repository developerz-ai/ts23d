// What makes the Warden Hall a hall from afar. At LOD2 it is a plain shell of 554 triangles, and the scene
// is looked at from where the hall is the picture: without its piers, the bars of its windows and its two
// beacons it was a barn. (Its laid stone, its timbered gable and its round window it draws itself.) All of it
// is drawn here as flat faces a few centimetres off the shell, each in front of the last: timber and
// surrounds, light, glazing bars.
// Sizes and places are the hall's own (rts_barracks), so that nothing moves when the LOD switches.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { HALL_LAMPLIGHT, HALL_PLAN, HALL_TIMBER } from '../_lib/rts/hall-plan.ts';
import { BONE_DARK, GLOW, IRON } from '../_lib/rts/style.ts';

const { half: HALF, plinth: PLINTH, eaves: EAVES } = HALL_PLAN;
const { gate: GATE, tower: TOWER, window: WINDOW, round: ROUND } = HALL_PLAN;
/** Width of a glazing bar, m. */
const BAR = 0.07;

/** How far each layer stands off the shell, m. */
const OFF = { dark: 0.03, light: 0.045, bar: 0.065 } as const;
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

/** The bars across the round window over the gate. Its frame, ring and light are the hall's own (rts_barracks
 *  far-gable.ts): drawn here too, they lay twice in one place. */
function roundBars(): Mesh {
  const mb = new MeshBuilder();
  const [g, b] = [ROUND.glass * 0.94, BAR / 2];
  flat(mb, FRONT, OFF.bar, rect(Y - b, Y + b, ROUND.z - g, ROUND.z + g), HALL_TIMBER, plain);
  flat(mb, FRONT, OFF.bar, rect(Y - g, Y + g, ROUND.z - b, ROUND.z + b), HALL_TIMBER, plain);
  return mappedOnto(mb.build(), 'plain');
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
 * so it glows where that does. The light in front of the shell's own panes has none. */
export function farHall(): Readonly<Record<string, Mesh>> {
  const { piers, surrounds, lights } = bayWork();
  return {
    far_lights: lights,
    pilasters: piers,
    window_frames: surrounds,
    oculus_ring: roundBars(),
    beacon_l: beacon(1),
    beacon_r: beacon(-1),
  };
}

// The baked clips: the hasps swing off their staples, the lid goes up and leans back, the hasps flop
// over its edge as the loose iron they are. The lid follows an eased curve; each hasp is a damped
// pendulum on the moving edge, solved once at build time. Close is the way back, faster.

import { type Clip, dmath, quatFromAxisAngle } from '@developerz.ai/ts23d';
import { HASP, HINGE } from './plan.ts';

/** How far the lid opens before its straps bind against the back. */
export const OPEN_DEG = 100;
const OPEN_SECONDS = 1.8;
const CLOSE_SECONDS = 1.3;
const FPS = 30;
/**
 * Per hasp: how far its centre of mass hangs below the knuckle, and how far the hand swings it in
 * degrees. Two are only lifted off their staples and come up with the lid; two are thrown right over
 * onto the straps, as the museum's photo of the open chest shows them.
 */
const HASP_SWINGS = {
  hasp_l: { arm: 0.075, thrown: 24 },
  hasp_c: { arm: 0.115, thrown: 236 },
  hasp_r: { arm: 0.075, thrown: 236 },
  hasp_lock: { arm: 0.068, thrown: 24 },
} as const;
/** Seconds the hand stays on the hasps. */
const HAND = 0.45;

const RAD = Math.PI / 180;
const ease = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * c * (10 - 15 * c + 6 * c * c);
};

/** Lid angle in radians at `t` seconds of the open clip: waits for the hasps, lifts, settles. */
export function lidAngle(t: number): number {
  const up = ease((t - 0.3) / 0.95);
  const after = t - 1.25;
  // It falls back from the stop and knocks against it again, never past it.
  const settle = after > 0 ? -0.045 * dmath.exp(-6 * after) * Math.abs(dmath.sin(16 * after)) : 0;
  return OPEN_DEG * RAD * (up + settle * (after > 0 ? 1 : 0));
}

/** The hasp's angle to the world's vertical, + outwards from the chest, sampled at FPS. */
function swing(arm: number, thrown: number): number[] {
  const sub = 40;
  const dt = 1 / (FPS * sub);
  const reach = [HASP.x - HINGE[0], HASP.z - HINGE[2]] as const;
  const pivot = (t: number): readonly [number, number] => {
    const a = lidAngle(t);
    const [c, s] = [dmath.cos(a), dmath.sin(a)];
    return [reach[0] * c - reach[1] * s, reach[0] * s + reach[1] * c];
  };
  let angle = 0;
  let speed = 0;
  const out: number[] = [0];
  const steps = Math.round(OPEN_SECONDS * FPS) * sub;
  for (let i = 1; i <= steps; i++) {
    const t = i * dt;
    const h = 0.004;
    const [p, q, r] = [pivot(Math.max(0, t - h)), pivot(t), pivot(t + h)];
    const ax = (p[0] - 2 * q[0] + r[0]) / (h * h);
    const az = (p[1] - 2 * q[1] + r[1]) / (h * h);
    if (t < HAND) {
      // Led by the hand, then let go with the speed it has.
      const at = thrown * RAD * ease(t / HAND);
      speed = (at - angle) / dt;
    } else {
      const gravity = -((9.81 + az) * dmath.sin(angle) + ax * dmath.cos(angle)) / arm;
      speed += (gravity - 3.2 * speed) * dt;
    }
    angle += speed * dt;
    // Stops: closed, it lies on the edge of the lid; thrown right back, on the straps on top.
    const lid = lidAngle(t);
    const [lo, hi] = [lid, lid + 236 * RAD];
    if (angle < lo || angle > hi) {
      angle = Math.min(hi, Math.max(lo, angle));
      speed *= -0.25;
    }
    if (i % sub === 0) out.push(angle);
  }
  return out;
}

/** Turn about −Y: positive opens the lid and swings a hasp outwards. */
const turn = (a: number): readonly number[] => quatFromAxisAngle([0, -1, 0], a);

interface Poses {
  readonly times: readonly number[];
  readonly lid: readonly number[];
  readonly hasps: Readonly<Record<string, readonly number[]>>;
}

let baked: Poses | undefined;
/** Angles of the lid and, relative to it, of every hasp, at each frame of the open clip: solved once. */
export const openPoses = (): Poses => {
  baked ??= solve();
  return baked;
};

function solve(): Poses {
  const frames = Math.round(OPEN_SECONDS * FPS);
  const times = Array.from({ length: frames + 1 }, (_, i) => i / FPS);
  const lid = times.map(lidAngle);
  const hasps = Object.fromEntries(
    Object.entries(HASP_SWINGS).map(([name, h]) => [
      name,
      swing(h.arm, h.thrown).map((a, i) => a - (lid[i] ?? 0)),
    ]),
  );
  return { times, lid, hasps };
}

/** Radians a hasp stands at, relative to the lid, when the chest has come to rest open. */
export const restOpen = (name: string): number => openPoses().hasps[name]?.at(-1) ?? 0;

export function chestClips(): Clip[] {
  const { times, lid, hasps } = openPoses();
  const track = (part: string, angles: readonly number[], at: readonly number[]) => ({
    part,
    path: 'rotation' as const,
    times: new Float32Array(at),
    values: new Float32Array(angles.flatMap(turn)),
  });
  const parts: [string, readonly number[]][] = [['lid', lid], ...Object.entries(hasps)];
  const k = CLOSE_SECONDS / OPEN_SECONDS;
  return [
    {
      name: 'open',
      seconds: OPEN_SECONDS,
      loop: false,
      tracks: parts.map(([p, a]) => track(p, a, times)),
    },
    {
      name: 'close',
      seconds: CLOSE_SECONDS,
      loop: false,
      tracks: parts.map(([p, a]) =>
        track(
          p,
          [...a].reverse(),
          times.map((t) => Math.min(CLOSE_SECONDS, t * k)),
        ),
      ),
    },
  ];
}

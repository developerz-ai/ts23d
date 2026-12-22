// At port arms both hands hold the carbine and no arm is stretched to it. The two grip joints (QA
// `joints`) prove the fists close at every LOD; here: the left one is on the shroud, clear of the
// receiver and the cooling ribs, and the bones keep their length. Failure first: a hold out
// behind the stock must fail.
import { describe, expect, it } from 'bun:test';
import {
  compile,
  cross,
  dmath,
  type Lod,
  type Mesh,
  normalize,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { assertOutward } from '@developerz.ai/ts23d/testing';
import { clearance, frontAt } from '../_lib/rts/clearance.ts';
import { HEAD } from '../_lib/rts/head.ts';
import { armOf } from '../_lib/rts/skeleton.ts';
import { carbine, HANDLE_R, HOLD_X, SHROUD } from './carbine.ts';
import { HOLDS, onPort, rts_soldier } from './rts_soldier.ts';

const len = (p: Vec3, q: Vec3): number => dmath.hypot(...sub(p, q));
const forearm = (at: Vec3): number => {
  const a = armOf(1, { ...HOLDS.l, at });
  return len(a.elbow, a.wrist);
};
/** A point against the barrel: `along` it (carbine-local x, signed) and `off` its axis (m). */
function onBarrel(p: Vec3): { along: number; off: number } {
  const [root, ahead] = [onPort([0, 0, SHROUD.z]), onPort([1, 0, SHROUD.z])];
  const [axis, r] = [sub(ahead, root), sub(p, root)];
  const along = r[0] * axis[0] + r[1] * axis[1] + r[2] * axis[2];
  return { along, off: len(r, [axis[0] * along, axis[1] * along, axis[2] * along]) };
}
/** A 9 cm hand centred there closes round the shroud, clear of the receiver. */
const holdsShroud = (p: Vec3): boolean => {
  const { along, off } = onBarrel(p);
  return along - 0.045 > SHROUD.x0 && along + 0.045 < SHROUD.x1 && off < 1e-3;
};

describe('rts_soldier port arms', () => {
  it('fails a hold behind the stock: the left arm cannot reach it', () => {
    expect(forearm(onPort([-0.5, 0, SHROUD.z]))).toBeGreaterThan(0.3);
  });

  it('both forearms keep their length', () => {
    expect(forearm(HOLDS.l.at)).toBeCloseTo(0.255, 3);
    const r = armOf(-1, HOLDS.r);
    expect(len(r.elbow, r.wrist)).toBeCloseTo(0.255, 3);
  });

  it('fails a hold beside the shroud, and one as far behind the grip as it is ahead', () => {
    const x = onBarrel(HOLDS.l.at).along;
    expect(holdsShroud(onPort([x, 0, SHROUD.z - 0.05]))).toBe(false);
    expect(holdsShroud(onPort([x, 0.05, SHROUD.z]))).toBe(false);
    expect(holdsShroud(onPort([-x, 0, SHROUD.z]))).toBe(false);
  });

  it('the left hand (9 cm wide) is on the shroud, not on the receiver', () => {
    expect(holdsShroud(HOLDS.l.at)).toBe(true);
  });

  it('the gun lies across him: its +Y side is the one against the chest', () => {
    expect(onPort([0, 1, 0])[0] - onPort([0, 0, 0])[0]).toBeCloseTo(-1, 6);
  });
});

describe('rts_soldier carbine', () => {
  /** Radius of the shroud where the left hand holds it: it tapers straight from end to end. */
  const held = (lod: Lod): number => {
    const p = carbine(lod).shroud.positions;
    const ends = new Map<number, number>();
    for (let i = 0; i < p.length; i += 3) {
      const r = dmath.hypot(p[i + 1] ?? 0, (p[i + 2] ?? 0) - SHROUD.z);
      if (r > 1e-3) ends.set(p[i] ?? 0, r);
    }
    const [[x0, r0], [x1, r1]] = [...ends].sort((a, b) => a[0] - b[0]) as [Pair, Pair];
    return r0 + ((r1 - r0) * (HOLD_X - x0)) / (x1 - x0);
  };
  type Pair = [number, number];

  it('is as thick in the left fist at every LOD as the fist was closed for', () => {
    for (const lod of [0, 1, 2] as const) expect(held(lod)).toBeCloseTo(HOLDS.l.r, 4);
  });

  it('the trigger guard runs into the grip', () => {
    const p = carbine(0).body.positions;
    let back = 1;
    for (let i = 0; i < p.length; i += 3)
      // Below the receiver, on the gun's midline, ahead of the grip's axis: the guard alone.
      if (Math.abs(p[i + 2] ?? 0) < 0.02 && (p[i] ?? 0) > 0) back = Math.min(back, p[i] ?? 0);
    expect(back).toBeLessThan(HANDLE_R - 0.002);
  });
});

it('no face of the Warden is turned inward', () => {
  for (const lod of [0, 1, 2] as const) assertOutward(compile(rts_soldier, { lod }));
});

describe('rts_soldier armour', () => {
  // Bone plates on a bone shell were one smooth lump: nothing told plate from body.
  it('stands out from the dark jacket it is strapped over', () => {
    for (const lod of [0, 1] as const) {
      const parts = compile(rts_soldier, { lod }).parts;
      /** The part's light at a share of its vertices, darkest first: 0.5 its median. */
      const luma = (name: string, share: number): number => {
        const c = parts.find((p) => p.name === name)?.mesh?.colors ?? [];
        // (No part has no light: it would pass for a black one.)
        if (c.length === 0) throw new Error(`no ${name} at LOD${lod}`);
        const all = Array.from(
          { length: c.length / 3 },
          (_, i) =>
            0.2126 * (c[i * 3] ?? 0) + 0.7152 * (c[i * 3 + 1] ?? 0) + 0.0722 * (c[i * 3 + 2] ?? 0),
        ).sort((x, y) => x - y);
        return all[Math.floor(share * (all.length - 1))] ?? 0;
      };
      // (A quarter of a plate's vertices are its shaded return and the mud: its face is above.)
      expect(luma('torso', 0.5)).toBeLessThan(0.6 * luma('chest_plates', 0.75));
    }
  });

  // The cop was cut into eight flat sides: the palest thing on the arm, and it read as a block-out.
  it('rounds the elbow cop: the light turns across it without a step', () => {
    for (const lod of [0, 1] as const) {
      const m = compile(rts_soldier, { lod }).parts.find((p) => p.name === 'elbow_r')?.mesh;
      const lit = new Map<string, number[][]>();
      for (let i = 0; m && i < m.positions.length; i += 3) {
        const key = [0, 1, 2].map((c) => (m.positions[i + c] ?? 0).toFixed(5)).join();
        const n = [0, 1, 2].map((c) => m.normals[i + c] ?? 0);
        lit.set(key, [...(lit.get(key) ?? []), n]);
      }
      const steps = [...lit.values()].flatMap((l) =>
        l.map((n) => n.reduce((sum, x, c) => sum + x * (l[0]?.[c] ?? 0), 0)),
      );
      expect(steps.length).toBeGreaterThan(8);
      expect(Math.min(...steps)).toBeGreaterThan(0.95);
    }
  });

  // The far breastplate stopped at mid-chest, and one quad across the breast's ring sinks into it.
  it('wears the breastplate to the collar far away, outside the body all the way up', () => {
    const parts = compile(rts_soldier, { lod: 2 }).parts;
    const front = (name: string, z: number): number =>
      frontAt(parts.find((p) => p.name === name)?.mesh, 0, z);
    for (const z of [1.05, 1.15, 1.25, 1.3, 1.35, 1.4])
      expect(front('chest_stripe', z)).toBeGreaterThan(front('torso', z));
  });

  // Each was two quads that met on one ring at two heights over it, a slit between them.
  it('closes the far breastplate and straps across the ring their halves meet on', () => {
    const parts = compile(rts_soldier, { lod: 2 }).parts;
    for (const [name, corners] of [
      ['chest_stripe', 2],
      ['webbing', 4],
    ] as const) {
      const p = parts.find((x) => x.name === name)?.mesh?.positions ?? [];
      const met = new Set<string>();
      for (let i = 0; i < p.length; i += 3)
        if (Math.abs((p[i + 2] ?? 0) - 1.31) < 0.02)
          met.add([0, 1, 2].map((c) => (p[i + c] ?? 0).toFixed(5)).join());
      expect([name, met.size]).toEqual([name, corners]);
    }
  });

  it('wears belt and straps outside the far cuirass over their whole width', () => {
    const { parts } = compile(rts_soldier, { lod: 2 });
    const body = parts.flatMap((p) => (p.name === 'torso' && p.mesh ? [p.mesh] : []));
    for (const name of ['belt', 'webbing']) {
      const m = parts.find((p) => p.name === name)?.mesh;
      if (!m) throw new Error(`no far ${name}`);
      const { least, looked } = clearance(m, body, 1.44);
      expect(looked).toBeGreaterThan(50);
      expect([name, least > 0.004]).toEqual([name, true]);
    }
  });

  // The far shins were bare trousers: near, that is where the brightest plates are.
  it('keeps the greaves far away, as the pale front of the shin', () => {
    const shin = compile(rts_soldier, { lod: 2 }).parts.find((p) => p.name === 'shin_l')?.mesh;
    expect(light(shin, (n) => n > 0.4)).toBeGreaterThan(1.8 * light(shin, (n) => n < -0.2));
  });
});

it('lights the crest as it stands: every face by its own direction, raked or not', () => {
  // The rake moved the finished fin, and its top was lit as if it still stood upright.
  for (const lod of [0, 1, 2] as const) {
    const m = compile(rts_soldier, { lod }).parts.find((p) => p.name === 'crest')?.mesh;
    const at = (from: ArrayLike<number>, i: number): Vec3 => [
      from[i * 3] ?? 0,
      from[i * 3 + 1] ?? 0,
      from[i * 3 + 2] ?? 0,
    ];
    let [worst, faces] = [1, 0];
    for (let t = 0; m && t < m.indices.length; t += 3) {
      const [i, j, k] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
      const face = cross(
        sub(at(m.positions, j), at(m.positions, i)),
        sub(at(m.positions, k), at(m.positions, i)),
      );
      if (len(face, [0, 0, 0]) < 1e-9) continue;
      faces++;
      const n = normalize(face);
      for (const v of [i, j, k])
        worst = Math.min(worst, 1 - (len(n, at(m.normals, v)) * len(n, at(m.normals, v))) / 2);
    }
    // (No crest, or one of slivers, has no face to be lit wrong.)
    expect(faces).toBeGreaterThan(9);
    expect(worst).toBeGreaterThan(0.98);
  }
});

it('has a face under the visor: in its shade at the top, lit at the chin', () => {
  // It was one blank tone from the visor to the jaw.
  const head = compile(rts_soldier, { lod: 0 }).parts.find((p) => p.name === 'head')?.mesh;
  const at = (lo: number, hi: number) =>
    light(head, (n, z) => n > 0.3 && z > HEAD[2] + lo && z < HEAD[2] + hi);
  expect(at(-0.05, -0.025)).toBeLessThan(0.6 * at(-0.11, -0.085));
});

/** Mean light of a mesh's vertices whose normal's X and height `pick` takes. */
function light(m: Mesh | null | undefined, pick: (nx: number, z: number) => boolean): number {
  let [sum, n] = [0, 0];
  for (let i = 0; m && i < m.positions.length; i += 3) {
    if (!pick(m.normals[i] ?? 0, m.positions[i + 2] ?? 0)) continue;
    sum +=
      0.2126 * (m.colors[i] ?? 0) +
      0.7152 * (m.colors[i + 1] ?? 0) +
      0.0722 * (m.colors[i + 2] ?? 0);
    n++;
  }
  return sum / n;
}

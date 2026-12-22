// At port arms both hands hold the carbine and no arm is stretched to it. The two grip joints (QA
// `joints`) prove the fists close at every LOD; here: the left one is on the shroud, clear of the
// receiver and the cooling ribs, and the bones keep their length. Failure first: a hold out
// behind the stock must fail.
import { describe, expect, it } from 'bun:test';
import { compile, dmath, sub, type Vec3 } from '@developerz.ai/ts23d';
import { armOf } from '../_lib/rts/skeleton.ts';
import { SHROUD } from './carbine.ts';
import { HOLDS, onPort, rts_soldier } from './rts_soldier.ts';

const len = (p: Vec3, q: Vec3): number => dmath.hypot(...sub(p, q));
const forearm = (at: Vec3): number => {
  const a = armOf(1, { ...HOLDS.l, at });
  return len(a.elbow, a.wrist);
};
/** Carbine-local x of a point on the barrel's line. */
const alongBarrel = (p: Vec3): number => len(p, onPort([0, 0, SHROUD.z]));

describe('rts_soldier port arms', () => {
  it('fails a hold behind the stock: the left arm cannot reach it', () => {
    expect(forearm(onPort([-0.5, 0, SHROUD.z]))).toBeGreaterThan(0.3);
  });

  it('both forearms keep their length', () => {
    expect(forearm(HOLDS.l.at)).toBeCloseTo(0.255, 3);
    const r = armOf(-1, HOLDS.r);
    expect(len(r.elbow, r.wrist)).toBeCloseTo(0.255, 3);
  });

  it('the left hand (9 cm wide) is on the shroud, not on the receiver', () => {
    expect(alongBarrel(HOLDS.l.at) - 0.045).toBeGreaterThan(SHROUD.x0);
    expect(alongBarrel(HOLDS.l.at) + 0.045).toBeLessThan(SHROUD.x1);
  });
});

describe('rts_soldier armour', () => {
  // Bone plates on a bone shell were one smooth lump: nothing told plate from body.
  it('stands out from the dark jacket it is strapped over', () => {
    for (const lod of [0, 1] as const) {
      const parts = compile(rts_soldier, { lod }).parts;
      /** The part's light at a share of its vertices, darkest first: 0.5 its median. */
      const luma = (name: string, share: number): number => {
        const c = parts.find((p) => p.name === name)?.mesh?.colors ?? [];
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
});

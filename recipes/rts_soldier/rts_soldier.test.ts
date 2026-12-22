// At port arms both hands hold the carbine and no arm is stretched to it. The two grip joints (QA
// `joints`) prove the fists close at every LOD; here: the left one is on the shroud, clear of the
// receiver and the cooling ribs, and the bones keep their length. Failure first: a hold out
// behind the stock must fail.
import { describe, expect, it } from 'bun:test';
import { dmath, sub, type Vec3 } from '@developerz.ai/ts23d';
import { armOf } from '../_lib/rts/skeleton.ts';
import { SHROUD } from './carbine.ts';
import { HOLDS, onPort } from './rts_soldier.ts';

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

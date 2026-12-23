import { describe, expect, it } from 'bun:test';
import { createRng, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { CHARACTERS } from '../../face_demo/characters.ts';
import { bodySurface } from '../../orc_head/build.ts';
import { farBeard } from '../../orc_head/far.ts';
import { farLocks } from './far-locks.ts';
import { hairSculpt } from './hair.ts';
import { faceHead } from './head.ts';

/** How many separate pieces of `m` the plane z cuts, along y: 1 for a block, one a point. */
function points(m: Mesh, z: number, front: number): number {
  const spans: [number, number][] = [];
  const at = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => at(m.indices[t + k] ?? 0));
    const ys: number[] = [];
    v.forEach((a, k) => {
      const b = v[(k + 1) % 3] ?? a;
      if (a[2] > z === b[2] > z) return;
      const u = (z - a[2]) / (b[2] - a[2]);
      if (a[0] + (b[0] - a[0]) * u > front) ys.push(a[1] + (b[1] - a[1]) * u);
    });
    if (ys.length === 2) spans.push([Math.min(...ys), Math.max(...ys)]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let n = 0;
  let end = Number.NEGATIVE_INFINITY;
  for (const [a, b] of spans) {
    if (a > end + 1e-4) n++;
    end = Math.max(end, b);
  }
  return n;
}

/** The most points any level of the lowest 4 cm of `m`'s front ends in. */
function split(m: Mesh, front: number): number {
  let low = Number.POSITIVE_INFINITY;
  for (let i = 0; i < m.positions.length; i += 3)
    if ((m.positions[i] ?? 0) > front) low = Math.min(low, m.positions[i + 2] ?? 0);
  let most = 0;
  for (let up = 0.004; up < 0.04; up += 0.004) most = Math.max(most, points(m, low + up, front));
  return most;
}

const LOCK = { from: [0.1, 0, 0.3], to: [0.1, 0, 0.2], r: 0.02 } as const;

describe('far beard', () => {
  it('a lock tapers to a point and gets lighter toward it', () => {
    const m = farLocks([LOCK], [0.1, 0.05, 0.02], [0.5, 0.3, 0.1]);
    const wide = (z: number): number => {
      const ys: number[] = [];
      for (let i = 0; i < m.positions.length; i += 3)
        if (Math.abs((m.positions[i + 2] ?? 0) - z) < 0.012) ys.push(m.positions[i + 1] ?? 0);
      // (No vertex there is no point: the lock ends short of it.)
      expect(ys.length).toBeGreaterThan(0);
      return Math.max(...ys) - Math.min(...ys);
    };
    /** The lightest and the darkest red of the vertices from z0 up to z1. */
    const reds = (z0: number, z1: number): [number, number] => {
      const at: number[] = [];
      for (let i = 0; i < m.positions.length; i += 3) {
        const z = m.positions[i + 2] ?? 0;
        if (z >= z0 && z <= z1) at.push(m.colors[i] ?? 0);
      }
      expect(at.length).toBeGreaterThan(0);
      return [Math.max(...at), Math.min(...at)];
    };
    expect(wide(0.262)).toBeGreaterThan(0.025);
    expect(wide(0.2)).toBeLessThan(0.002);
    // (Root colour all the way down, its darkest tip is no lighter than its lightest root.)
    expect(reds(0.19, 0.205)[1]).toBeGreaterThan(reds(0.28, 0.32)[0] + 0.2);
    expect(m.indices.length / 3).toBeLessThanOrEqual(24);
  });

  it('fails on a wooden block: the dwarf’s beard ends in three points or more', () => {
    const { dwarf } = CHARACTERS;
    const head = faceHead(dwarf.character, createRng(1));
    const mesh = hairSculpt(head, dwarf.hair, 2)?.mesh;
    if (!mesh) throw new Error('no hair');
    expect(split(mesh, 0.05)).toBeGreaterThanOrEqual(3);
  });

  it('fails on a wooden block: the orc’s beard ends in three points or more', () => {
    const face = bodySurface(2).field;
    expect(split(farBeard(face), 0)).toBeGreaterThanOrEqual(3);
  }, 120_000);

  it('a beard with one lock ends in one', () => {
    expect(split(farLocks([LOCK], [0, 0, 0], [1, 1, 1]), 0)).toBe(1);
  });
});

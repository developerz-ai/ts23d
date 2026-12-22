// Per-bone hitboxes: a capsule holds the flesh its bone dominates and lies along the bone; flesh
// much wider than it is long (a paw, a disc) gives a sphere, because KHR_implicit_shapes forbids a
// capsule of height 0.

import { describe, expect, it } from 'bun:test';
import { type Asset, compile, defineAsset, type Vec3 } from '../core/index.ts';
import { bindRigid } from '../passes/index.ts';
import { cylinder } from '../primitives/index.ts';
import { readGlbChunks } from './finish-glb.ts';
import { toGlb } from './glb.ts';
import { fitHitboxes, HITBOX_COVERAGE } from './physics-hitbox.ts';

const c: [number, number, number] = [0.6, 0.5, 0.4];
const WRIST: Vec3 = [0, 0, 1];

/** A 1 m limb on `limb` and a flat pad, 0.3 m across, on `pad`. */
const leg: Asset = defineAsset({
  name: 'leg',
  kind: 'creature',
  budget: { triangles: [9999, 9999, 9999] },
  build(ctx) {
    ctx.bone('limb', { head: [0, 0, 0], tail: WRIST });
    ctx.bone('pad', { parent: 'limb', head: WRIST, tail: [0, 0, 1.1] });
    const limb = cylinder({ radius: 0.05, length: 1, segments: 16, at: [0, 0, 0.5], color: c });
    ctx.part('limb_flesh', bindRigid(limb, 0));
    const pad = cylinder({ radius: 0.15, length: 0.06, segments: 16, at: [0, 0, 1.05], color: c });
    ctx.part('pad_flesh', bindRigid(pad, 1));
  },
});

describe('per-bone hitboxes', () => {
  it('writes flat flesh as a sphere: a capsule of height 0 is not a legal shape', () => {
    const { json } = readGlbChunks(toGlb(compile(leg), { physics: true }));
    const nodes = json['nodes'] as {
      name: string;
      extensions?: Record<string, { trigger?: { geometry: { shape: number } } }>;
    }[];
    const { shapes } = (
      json['extensions'] as Record<string, { shapes: Record<string, unknown>[] }>
    )['KHR_implicit_shapes'] ?? { shapes: [] };
    const shapeOf = (bone: string) => {
      const node = nodes.find((n) => n.name === `${bone}_hitbox`);
      return shapes[node?.extensions?.['KHR_physics_rigid_bodies']?.trigger?.geometry.shape ?? -1];
    };
    expect(shapeOf('pad')).toEqual({ type: 'sphere', sphere: { radius: expect.any(Number) } });
    const limb = shapeOf('limb') as { type: string; capsule: { height: number } };
    expect(limb.type).toBe('capsule');
    expect(limb.capsule.height).toBeGreaterThan(0.8);
  });

  it('covers its flesh, along the bone, in the joint frame', () => {
    const [limb, pad] = fitHitboxes(compile(leg));
    expect(limb?.coverage).toBeGreaterThanOrEqual(HITBOX_COVERAGE);
    expect(pad?.coverage).toBeGreaterThanOrEqual(HITBOX_COVERAGE);
    expect(limb?.radius).toBeGreaterThanOrEqual(0.05);
    expect(limb?.radius).toBeLessThan(0.07);
    expect(limb?.center[2]).toBeCloseTo(0.5, 2);
    // +Y of the capsule onto +Z of the bone: a quarter turn about X.
    [Math.SQRT1_2, 0, 0, Math.SQRT1_2].forEach((q, i) => {
      expect(limb?.rotation[i]).toBeCloseTo(q, 5);
    });
    expect(pad?.center[2]).toBeCloseTo(0.05, 2);
  });
});

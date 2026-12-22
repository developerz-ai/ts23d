// Godot renames, retypes or deletes nodes by the end of their name; the godot profile says so.

import { describe, expect, it } from 'bun:test';
import { type Clip, compile, defineAsset } from '../core/index.ts';
import { box, cylinder } from '../primitives/index.ts';
import { exportGlb } from './glb.ts';

const c: [number, number, number] = [0.6, 0.5, 0.4];
const cart = (wheel: string, clip = 'roll') => {
  const roll: Clip = {
    name: clip,
    seconds: 1,
    loop: true,
    tracks: [
      {
        part: wheel,
        path: 'rotation',
        times: new Float32Array([0, 1]),
        values: new Float32Array([0, 0, 0, 1, 0, 1, 0, 0]),
      },
    ],
  };
  return compile(
    defineAsset({
      name: 'cart_vehicle',
      kind: 'vehicle',
      budget: { triangles: [999, 999, 999] },
      clips: [roll],
      build(ctx) {
        ctx.part('bed', box({ size: [2, 1, 0.3], at: [0, 0, 0.4], color: c }));
        ctx.group(wheel, { at: [0.6, 0.6, 0.3] });
        const tyre = cylinder({ radius: 0.3, length: 0.1, segments: 12, axis: 'y', color: c });
        ctx.part('tyre', tyre, { parent: wheel });
      },
    }),
  );
};
const godot = { profile: 'godot', physics: true, animations: true } as const;

describe('Godot import hints', () => {
  it('warns about a node and a clip the importer would rename, and how to name them', () => {
    const { warnings } = exportGlb(cart('front_wheel_2', 'roll_loop'), godot);
    expect(warnings?.map((w) => w.message)).toEqual([
      expect.stringMatching(/node name 'front_wheel_2'.*VehicleWheel3D/),
      expect.stringMatching(/clip name 'roll_loop'.*loops the clip/),
    ]);
    expect(warnings?.[0]?.fix).toContain('wheel_front');
  });

  it('accepts names that only contain a hint, its own collider nodes and the asset root', () => {
    expect(exportGlb(cart('wheel_front'), godot).warnings).toBeUndefined();
    expect(exportGlb(cart('collar'), godot).warnings).toBeUndefined();
  });

  it('says nothing to other engines', () => {
    expect(exportGlb(cart('front_wheel'), { animations: true }).warnings).toBeUndefined();
  });
});

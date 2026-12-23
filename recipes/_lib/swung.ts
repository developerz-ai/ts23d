// An asset in the pose its motion clips reach, for a recipe's own test: the gates look at the baked
// pose, so a lid that is shut there may swing open in the engine and have no inside.

import {
  type CompiledAsset,
  LOOP_SECONDS,
  motionPose,
  type Part,
  quatFromAxisAngle,
  quatRotate,
  type Vec3,
} from '@developerz.ai/ts23d';

/** Every part where its clip and its parents' clips put it `seconds` into the loop, moved to the
 *  asset frame. Half a loop is where one-way swings of one cycle stand wide open; belts stay put. */
export function swung(asset: CompiledAsset, seconds = LOOP_SECONDS / 2): CompiledAsset {
  const byName = new Map(asset.parts.map((p) => [p.name, p]));
  /** `v` out of the frame of `part` into the asset's; a direction when `free`. */
  const out = (part: Part, v: Vec3, free: boolean): Vec3 => {
    const { motion, at, yaw, parent } = part;
    const pose = motion && motion.kind !== 'tread' ? motionPose(motion, seconds) : null;
    const turned = pose ? quatRotate(pose.rotation, v) : v;
    const moved: Vec3 =
      pose && !free
        ? [turned[0] + pose.offset[0], turned[1] + pose.offset[1], turned[2] + pose.offset[2]]
        : turned;
    const [x, y, z] = quatRotate(quatFromAxisAngle([0, 0, 1], yaw), moved);
    const here: Vec3 = free ? [x, y, z] : [x + at[0], y + at[1], z + at[2]];
    const up = parent === null ? undefined : byName.get(parent);
    return up ? out(up, here, free) : here;
  };
  const parts = asset.parts.map((p): Part => {
    const still = { ...p, at: [0, 0, 0] as const, yaw: 0, parent: null, motion: null };
    if (!p.mesh) return still;
    const through = (from: Float32Array, free: boolean): Float32Array => {
      const to = new Float32Array(from.length);
      for (let i = 0; i < from.length; i += 3)
        to.set(out(p, [from[i] ?? 0, from[i + 1] ?? 0, from[i + 2] ?? 0], free), i);
      return to;
    };
    const { positions, normals } = p.mesh;
    const mesh = {
      ...p.mesh,
      positions: through(positions, false),
      normals: through(normals, true),
    };
    return { ...still, mesh };
  });
  return { ...asset, parts };
}

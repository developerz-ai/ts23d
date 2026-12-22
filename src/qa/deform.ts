// QA `deform` (ADR 013, plan 101 slice 10): a skinned body keeps its shape at every joint limit.
// For each bone with a `limit`, the rest pose is turned to `min` and to `max` about the limit axis
// (a `<bone>_mid` helper to half) and every opaque skinned part is linear-blend skinned on the CPU
// (what every engine evaluates). Round the joint, the blend band (triangles whose vertices straddle
// the 2–98 % share the bone moves: a smooth blend's ring, or the seam of a hard 0/1 split):
//   volume  — Σ signed tetrahedra (band triangle + joint centre) posed ÷ rest ≥ 0.6
//             (T3D_DEFORM_VOLUME; a rigid split or an unhelped 120° fold drops below ½)
//   stretch — the 99th-percentile band edge posed ÷ rest ≤ 4 (T3D_DEFORM_STRETCH; a vertex on the
//             wrong bone tears 10×+, a smooth blend smears ≤ 3.5× at a limb root), or ≤ the
//             limit's declared `stretch` (core limit-tolerance.ts: ≤ ×6, with a `why`)
//   surface — triangles within 1.5 band radii of the joint that newly cross ≤ 6 % of them
//             (T3D_DEFORM_INTERSECT; a limb swung through the body crosses far more)
// Thresholds were set on the wolf's working range (worst: shoulder 0.63, hip ×3.5, hip 5 % at
// LOD2) and the failing fixtures in deform.test.ts. A `limit.twist` is posed both ways about the
// bone; twist along chains is held to its own limit (chain-twist.ts, T3D_DEFORM_TWIST).

import {
  type Armature,
  type CompiledAsset,
  type Mesh,
  type Quat,
  quatFromAxisAngle,
  STRETCH_TOLERANCE,
  toWorld,
  type Vec3,
  worldTransforms,
} from '../core/index.ts';
import { boneLength, MID_SUFFIX } from './chain-bones.ts';
import { chainTwistFindings } from './chain-twist.ts';
import { JointBand, type PoseDeform, RestSkin } from './deform-band.ts';
import { weldIds } from './self-intersect.ts';
import type { Finding, Gate } from './types.ts';

export const VOLUME_MIN = 0.6;
export const STRETCH_MAX = STRETCH_TOLERANCE.default;
export const INTERSECT_SHARE = 0.06;

export interface RomPose {
  readonly bone: string;
  readonly label: string;
  readonly degrees: number;
  readonly rotation: ReadonlyMap<string, Quat>;
  /** The limit's stretch tolerance, and its `why` when it was raised. */
  readonly stretch: number;
  readonly why?: string;
}

export { MID_SUFFIX };

/** One pose per joint-limit extreme (zero extremes skipped), bone order; helpers at half. */
export function romPoses(sk: Armature): RomPose[] {
  const names = new Set(sk.bones.map((b) => b.name));
  return sk.bones.flatMap((b) => {
    const l = b.limit;
    if (!l) return [];
    const mid = `${b.name}${MID_SUFFIX}`;
    const pose = (axis: Vec3, d: number, label: string): RomPose => {
      const rad = (d * Math.PI) / 180;
      const rotation = new Map([[b.name, quatFromAxisAngle(axis, rad)]]);
      if (names.has(mid)) rotation.set(mid, quatFromAxisAngle(axis, rad / 2));
      const why = (l.stretch ?? STRETCH_MAX) > STRETCH_MAX ? { why: l.why ?? '' } : {};
      return {
        bone: b.name,
        label,
        degrees: d,
        rotation,
        stretch: l.stretch ?? STRETCH_MAX,
        ...why,
      };
    };
    const sign = (d: number): string => `${d > 0 ? '+' : ''}${d}°`;
    const hinge = [l.min, l.max]
      .filter((d) => d !== 0)
      .map((d) => pose(l.axis, d, `${b.name} ${sign(d)}`));
    const len = boneLength(b);
    if (!l.twist || len === 0) return hinge;
    const along: Vec3 = [
      (b.tail[0] - b.head[0]) / len,
      (b.tail[1] - b.head[1]) / len,
      (b.tail[2] - b.head[2]) / len,
    ];
    return [
      ...hinge,
      ...[l.twist, -l.twist].map((d) => pose(along, d, `${b.name} twist ${sign(d)}`)),
    ];
  });
}

/** Measures of one pose on one mesh (rest positions in the asset frame); null when nothing
 *  deforms (`JointBand.of`). */
export const poseDeform = (
  m: Mesh,
  sk: Armature,
  pose: RomPose,
  weld: Int32Array,
): PoseDeform | null =>
  JointBand.of(new RestSkin(m, sk, weld), pose.bone)?.pose(pose.rotation) ?? null;

/** Opaque skinned parts in the asset frame. */
export function skinned(asset: CompiledAsset): { name: string; mesh: Mesh }[] {
  const xf = worldTransforms(asset.parts);
  return asset.parts.flatMap((p) => {
    const m = p.mesh;
    const t = xf.get(p.name);
    if (!m?.joints || !t || (p.surface && p.surface !== 'opaque') || m.indices.length === 0)
      return [];
    const positions = new Float32Array(m.positions.length);
    for (let i = 0; i < positions.length; i += 3)
      positions.set(
        toWorld(t, [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0]),
        i,
      );
    return [{ name: p.name, mesh: { ...m, positions } }];
  });
}

export function deformFindings(asset: CompiledAsset): Finding[] {
  const sk = asset.skeleton;
  if (!sk) return [];
  const out = chainTwistFindings(asset);
  const poses = romPoses(sk);
  if (poses.length === 0) return out;
  for (const { name, mesh } of skinned(asset)) {
    const skin = new RestSkin(mesh, sk, weldIds(mesh.positions));
    let band: JointBand | null = null;
    let bone: string | null = null;
    for (const pose of poses) {
      // The extremes of one joint follow each other and share its band.
      if (pose.bone !== bone) [bone, band] = [pose.bone, JointBand.of(skin, pose.bone)];
      const d = band?.pose(pose.rotation);
      if (!d) continue;
      const where = `LOD${asset.lod} part '${name}' at ${pose.label}`;
      const add = (code: string, what: string, fix: string): void => {
        out.push({ gate: 'deform', code, part: name, message: `${code} ${where}: ${what}`, fix });
      };
      if (d.volume < VOLUME_MIN)
        add(
          'T3D_DEFORM_VOLUME',
          `the joint keeps ${(d.volume * 100).toFixed(0)} % of its volume (≥ ${VOLUME_MIN * 100} %)`,
          'add a helper (half-angle) bone at the joint, or move the pivot to the anatomical centre of rotation',
        );
      if (d.stretch > pose.stretch)
        add(
          'T3D_DEFORM_STRETCH',
          `an edge stretches ×${d.stretch.toFixed(2)} (≤ ×${pose.stretch}${pose.why ? `, declared: ${pose.why}` : ''})`,
          'add a helper bone or edge loops across the joint, or move the pivot',
        );
      if (d.crossings > Math.max(4, d.zone * INTERSECT_SHARE))
        add(
          'T3D_DEFORM_INTERSECT',
          `${d.crossings} triangle pairs pass through each other (of ${d.zone} round the joint)`,
          'add a helper bone, move the pivot, or narrow the joint limit to the real range',
        );
    }
  }
  return out;
}

export const deform: Gate = (asset) => deformFindings(asset);

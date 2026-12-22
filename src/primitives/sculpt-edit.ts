// What a sculpt is made of: the edit types (shape, ready-made field, group, stroke, stamp) and the
// world bounds each one can reach. A shape edit's distance field is sculpt-shape.ts.

import type { Vec3 } from '../core/index.ts';
import { shapeSphere } from './sculpt-shape.ts';
import { type SculptStroke, strokeBounds } from './sculpt-stroke.ts';
import type { BlendKernel, Field } from './sdf-ops.ts';
import { type SculptVdm, vdmBounds } from './vdm.ts';

export type SculptShape =
  | 'sphere'
  | 'ellipsoid'
  | 'capsule'
  | 'roundCone'
  | 'roundBox'
  | 'superellipsoid'
  | 'cone'
  | 'torus';

/**
 * An edit: one shape, a ready-made field, a group folded on its own first (local trims), or a
 * brush stroke / VDM stamp that pushes everything folded before it (sculpt-stroke.ts, vdm.ts).
 */
export type SculptEdit = SculptShapeEdit | SculptGroup | SculptFieldEdit | SculptStroke | SculptVdm;

/**
 * A ready-made 1-Lipschitz field inside `bounds` as one edit, e.g. a visual hull from drawings:
 * `{ ...visualHull({ front, side, scale }), blend: 0.01 }` (sculpt-field.ts clamps it to bounds).
 */
export interface SculptFieldEdit {
  readonly field: Field;
  readonly bounds: readonly [Vec3, Vec3];
  /**
   * A proven upper bound on |∇field|: 1 for an exact distance, a plane `n · p − d` with |n| = 1 (else
   * |n|) or a min/max of those.
   * Declared, the sculpt skips this field wherever that proves it cannot change the result;
   * without it only `bounds` can. The mesher trusts it as well: too low cuts pieces off the shape.
   */
  readonly lipschitz?: number;
  readonly op?: 'add' | 'subtract' | 'intersect' | 'paint';
  readonly blend?: number;
  /** Blend kernel (default: the group's, then the sculpt's, then 'quad'). */
  readonly kernel?: BlendKernel;
  readonly color?: Vec3;
  readonly mirror?: boolean;
}

/**
 * Edits folded on their own (from nothing), then applied to the sculpt as ONE edit with this
 * op/blend/colour: subtract or intersect inside the group trims only the group's shapes (a
 * half-sphere eyelid, a hair cap stopped at the hairline) and leaves earlier edits alone.
 */
export interface SculptGroup {
  readonly group: readonly SculptEdit[];
  readonly op?: 'add' | 'subtract' | 'intersect';
  readonly blend?: number;
  /** Kernel of this group's blend and default for its own edits. */
  readonly kernel?: BlendKernel;
  /** Default colour of the group's own edits (and its colour when it carves). */
  readonly color?: Vec3;
  /** Default mirror for the group's edits. */
  readonly mirror?: boolean;
}

export interface SculptShapeEdit {
  readonly shape: SculptShape;
  /**
   * Centre (sphere, ellipsoid, superellipsoid, roundBox, torus), base centre (cone) or start
   * (capsule, roundCone).
   */
  readonly at: Vec3;
  /**
   * sphere: radius · ellipsoid / superellipsoid: semi-axes [rx, ry, rz] · roundBox: full
   * [x, y, z] · cone: [base radius, top radius, height] along local +Z · torus: [ring radius, tube
   * radius] in local XY · capsule: radius (segment `at` → `to`) · roundCone: [radius at `at`,
   * radius at `to`] (exact tapered limb, snout, horn segment).
   */
  readonly size: number | readonly [number, number] | Vec3;
  /** Capsule / roundCone end point. */
  readonly to?: Vec3;
  /** superellipsoid exponent n ≥ 2 (2 = ellipsoid, 4 = rounded box, larger = boxier). Default 4. */
  readonly power?: number;
  /** Degrees about X, then Y, then Z (world axes), around `at`. */
  readonly rotate?: Vec3;
  /** roundBox edge radius, metres. */
  readonly round?: number;
  readonly op?: 'add' | 'subtract' | 'intersect' | 'paint';
  /** Smooth-blend radius in metres (0 = hard edge). For paint: the colour falloff width. */
  readonly blend?: number;
  /** 'cubic' = C2 join (no highlight kink at the blend's edge). Default: group's, sculpt's, 'quad'. */
  readonly kernel?: BlendKernel;
  readonly color?: Vec3;
  /** Override the sculpt's `mirror` for this edit (e.g. one scar). */
  readonly mirror?: boolean;
}

/** Conservative world bounds of an add edit (bounding sphere), grown by its blend radius. */
export function editBounds(e: SculptEdit, mirrorAll: boolean): [Vec3, Vec3] {
  if ('group' in e) return groupBounds(e, mirrorAll);
  if ('stroke' in e) return strokeBounds(e, mirrorAll);
  if ('vdm' in e) return vdmBounds(e, mirrorAll);
  let k = e.blend ?? 0;
  let [b0, b1]: readonly [Vec3, Vec3] = 'field' in e ? e.bounds : [e.at, e.at];
  // A field's surface can lie ON its bounds (a visual hull's flat faces): pad so the meshing
  // grid's border never coincides with it.
  if ('field' in e) k += 0.03 * Math.max(b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]);
  if (!('field' in e)) {
    const { c, r } = shapeSphere(e);
    b0 = [c[0] - r, c[1] - r, c[2] - r];
    b1 = [c[0] + r, c[1] + r, c[2] + r];
  }
  const lo: [number, number, number] = [b0[0] - k, b0[1] - k, b0[2] - k];
  const hi: [number, number, number] = [b1[0] + k, b1[1] + k, b1[2] + k];
  if (e.mirror ?? mirrorAll) {
    const [l, h] = [lo[1], hi[1]];
    lo[1] = Math.min(l, -h);
    hi[1] = Math.max(h, -l);
  }
  return [lo, hi];
}

function groupBounds(g: SculptGroup, mirrorAll: boolean): [Vec3, Vec3] {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const k = g.blend ?? 0;
  for (const e of g.group) {
    if (!isAdd(e)) continue;
    const [a, b] = editBounds(e, g.mirror ?? mirrorAll);
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i] ?? 0, (a[i] ?? 0) - k);
      hi[i] = Math.max(hi[i] ?? 0, (b[i] ?? 0) + k);
    }
  }
  return [lo, hi];
}

/** Edits that grow the shape (and set bounds): adds, strokes and stamps (they push out `depth`). */
export const isAdd = (e: SculptEdit): boolean =>
  'stroke' in e || 'vdm' in e || (e.op ?? 'add') === 'add';
/** Displacements (strokes, stamps): they push what is there, so cannot start a sculpt. */
export const isPush = (e: SculptEdit): boolean => 'stroke' in e || 'vdm' in e;

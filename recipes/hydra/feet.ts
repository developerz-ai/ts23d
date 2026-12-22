// The feet: a sculpted pad with five toes (a monitor's count) carrying curved claws, flat on the
// ground and rigid on the leg's last bone.

import {
  type BodyPlanDefinition,
  type BuildContext,
  dmath,
  type Mesh,
  merge,
  type SculptEdit,
  sculpt,
  type Vec3,
} from '@developerz.ai/ts23d';
import { clawHorn, hornTube } from '../_lib/creature/horn.ts';
import { pinKeratin } from './material.ts';
import { C, lerp, muddy } from './skin.ts';

type Kit = Parameters<NonNullable<BodyPlanDefinition['detail']>>[2];

interface FootDef {
  readonly chain: string;
  readonly bone: string;
  readonly at: Vec3;
  /** Heading of the foot, radians from +X toward +Y. */
  readonly yaw: number;
  readonly size: number;
}

const FEET: readonly FootDef[] = [
  { chain: 'fore_l', bone: 'fore_l_2', at: [1.2, 0.89, 0], yaw: 0.24, size: 1.22 },
  { chain: 'fore_r', bone: 'fore_r_2', at: [1.2, -0.89, 0], yaw: -0.24, size: 1.22 },
  { chain: 'hind_l', bone: 'hind_l_2', at: [-0.92, 1.05, 0], yaw: 0.3, size: 1.34 },
  { chain: 'hind_r', bone: 'hind_r_2', at: [-0.92, -1.05, 0], yaw: -0.3, size: 1.34 },
];

const TOES = [-0.72, -0.34, 0.02, 0.36, 0.78];

function footMesh(f: FootDef, lod: number): { foot: Mesh; claws: Mesh } {
  const res = [0.024, 0.036, 0.08][lod] ?? 0.08;
  const skin = lerp(C.back, C.ochre, 0.45);
  const k = f.size;
  const dir = (a: number): Vec3 => [dmath.cos(f.yaw + a), dmath.sin(f.yaw + a), 0];
  const add = (a: Vec3, d: Vec3, l: number, z: number): Vec3 => [
    a[0] + d[0] * l,
    a[1] + d[1] * l,
    z,
  ];
  const palm: Vec3 = [f.at[0] - 0.05 * dmath.cos(f.yaw), f.at[1] - 0.05 * dmath.sin(f.yaw), 0];
  const edits: SculptEdit[] = [
    {
      shape: 'ellipsoid',
      at: [palm[0], palm[1], 0.075 * k],
      size: [0.21 * k, 0.185 * k, 0.095 * k],
      rotate: [0, 0, (f.yaw * 180) / Math.PI],
      color: skin,
      blend: 0,
    },
  ];
  const clawParts: Mesh[] = [];
  TOES.forEach((a, i) => {
    const d = dir(a);
    const len = (0.3 - Math.abs(a) * 0.09) * k * (i === 2 ? 1.08 : 1);
    const root = add(palm, d, 0.1 * k, 0.05 * k);
    const knuckle = add(palm, d, 0.1 * k + len * 0.55, 0.06 * k);
    const tip = add(palm, d, 0.1 * k + len, 0.038 * k);
    edits.push(
      {
        shape: 'roundCone',
        at: root,
        to: knuckle,
        size: [0.058 * k, 0.048 * k],
        color: skin,
        // Webbed toe roots: a soft cleft between neighbours, not a fold.
        blend: 0.14,
      },
      {
        shape: 'roundCone',
        at: knuckle,
        to: tip,
        size: [0.048 * k, 0.041 * k],
        color: skin,
        blend: 0.1,
      },
    );
    const base: Vec3 = [tip[0] - d[0] * 0.03 * k, tip[1] - d[1] * 0.03 * k, 0.044 * k];
    const claw = hornTube(
      clawHorn({
        base,
        dir: [d[0], d[1], 0.3],
        down: [0, 0, -1],
        // A digging claw that carries weight: as thick at the root as the toe it grows from.
        length: 0.135 * k,
        radius: 0.041 * k,
        segments: [8, 4, 2][lod] ?? 2,
        curl: 62,
        colors: [C.claw, C.horn, C.hornMid],
      }),
      [8, 5, 3][lod] ?? 3,
    );
    // Claws dig: mud packed at the root, the tips scraped back to bare keratin.
    clawParts.push(
      pinKeratin(
        recolour(claw, (c, p) => muddy(c, [p[0], p[1], p[2] + 0.05], 0)),
        base,
        d,
        0.135 * k,
      ),
    );
  });
  // A flat sole on the ground.
  edits.push({
    shape: 'roundBox',
    at: [f.at[0], f.at[1], -0.25],
    size: [2, 2, 0.5],
    round: 0.005,
    op: 'subtract',
    // Wide enough that the toes roll onto the sole, not fold into it, at the 2.4 cm cell.
    blend: 0.055,
  });
  return {
    foot: recolour(sculpt({ edits, resolution: res, color: skin }), (c, p) => muddy(c, p, 0)),
    claws: merge(clawParts),
  };
}

/** A mesh with each vertex colour passed through `f` (colour, position). */
function recolour(m: Mesh, f: (c: Vec3, p: Vec3) => Vec3): Mesh {
  const colors = new Float32Array(m.colors);
  for (let i = 0; i < colors.length / 3; i++) {
    const c = f(
      [m.colors[i * 3] ?? 0, m.colors[i * 3 + 1] ?? 0, m.colors[i * 3 + 2] ?? 0],
      [m.positions[i * 3] ?? 0, m.positions[i * 3 + 1] ?? 0, m.positions[i * 3 + 2] ?? 0],
    );
    [colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]] = c;
  }
  return { ...m, colors };
}

export function hydraFeet(ctx: BuildContext, kit: Kit): void {
  const feet: Mesh[] = [];
  const claws: Mesh[] = [];
  for (const f of FEET) {
    const m = footMesh(f, ctx.lod);
    feet.push(kit.bindBone(m.foot, f.bone));
    claws.push(kit.bindBone(m.claws, f.bone));
  }
  ctx.part('feet', merge(feet), { paint: 'skin' });
  ctx.part('claws', merge(claws));
}

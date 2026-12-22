// Joint declarations: validate `ctx.joint(name, …)` and re-frame a child's joints when it is
// instanced with `ctx.use` (prefixed names, the instance's offset and yaw).

import * as dmath from './dmath.ts';
import { Ts23dError } from './errors.ts';
import type { Joint, JointKind, JointOptions } from './part.ts';
import { checkKeys, checkWord, type Keys } from './suggest.ts';
import { checkPoint, show } from './units-check.ts';
import { NAME, snakeCase } from './validate-part.ts';
import { checkTolerance, TOLERANCE } from './validate-real.ts';
import { toWorld, type WorldTransform } from './world.ts';

const KEYS: Keys<JointOptions> = {
  from: true,
  to: true,
  at: true,
  axis: true,
  tolerance: true,
  why: true,
  kind: true,
};
const KINDS: Readonly<Record<JointKind, true>> = { flush: true, socket: true, grip: true };

export function jointOf(asset: string, name: string, o: JointOptions): Joint {
  const where = `joint '${name}' in '${asset}'`;
  const bad = (cause: string, fix: string): never => {
    throw new Ts23dError('T3D_RECIPE_INVALID', { cause: `${where}: ${cause}`, fix });
  };
  if (typeof name !== 'string' || !NAME.test(name))
    bad('name is not snake_case', `rename it, e.g. ${snakeCase(name) || 'wrist_l'}`);
  if (typeof o !== 'object' || o === null || !o.from || !o.to || o.from === o.to)
    bad(
      `needs two different parts, got from ${show(o?.from)} to ${show(o?.to)}`,
      "name both sides: { from: 'forearm', to: 'hand', at: [0.3, 0, 1.1], axis: [1, 0, 0] }",
    );
  checkKeys(where, o, KEYS, { type: 'kind', position: 'at', dir: 'axis', direction: 'axis' });
  if (o.kind !== undefined) checkWord(`${where} kind`, o.kind, KINDS);
  checkPoint(`${where} at`, o.at, 'the joint centre in metres, at: [0.3, 0, 1.1]');
  checkPoint(`${where} axis`, o.axis, 'the direction from `from` to `to`, axis: [1, 0, 0]');
  const len = dmath.norm(o.axis);
  if (len < 1e-9)
    bad('`axis` is zero', 'pass the direction from `from` to `to`, e.g. axis: [1, 0, 0]');
  checkTolerance(o.tolerance, TOLERANCE.joint, o.why, where);
  return {
    name,
    from: o.from,
    to: o.to,
    at: [o.at[0], o.at[1], o.at[2]],
    axis: [o.axis[0] / len, o.axis[1] / len, o.axis[2] / len],
    ...(o.tolerance !== undefined ? { tolerance: o.tolerance } : {}),
    ...(o.kind ? { kind: o.kind } : {}),
  };
}

/** A child asset's joint seen from the parent: prefixed names, moved by the instance transform. */
export function useJoint(j: Joint, prefix: string, xf: WorldTransform): Joint {
  const dir = toWorld({ origin: [0, 0, 0], yaw: xf.yaw }, j.axis);
  return {
    ...j,
    name: `${prefix}_${j.name}`,
    from: `${prefix}_${j.from}`,
    to: `${prefix}_${j.to}`,
    at: toWorld(xf, j.at),
    axis: dir,
  };
}

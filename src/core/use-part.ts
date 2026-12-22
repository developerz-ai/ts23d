// One part of a `ctx.use` child as the parent holds it: names prefixed, joint indices moved past
// the parent's bones, paint and finish kept only where the parent declares the slot. The child's
// compile has checked the part already.

import type { Part } from './part.ts';
import { rebaseJoints, useSocket } from './use-skin.ts';

/** What the instance changes about the child's parts. */
export interface UseFrame {
  readonly prefix: string;
  /** Bones the parent had before this child's. */
  readonly bones: number;
  /** Slots the parent declares; a child's other slots fall back to plain vertex colour. */
  readonly paint: object;
  readonly finishes: object;
}

export function usedPart(p: Part, f: UseFrame): Part {
  const named = (name: string): string => `${f.prefix}_${name}`;
  const { paint, finish, clearOf, connect, socket, ...same } = p;
  return {
    ...same,
    name: named(p.name),
    mesh: rebaseJoints(p.mesh, f.bones),
    parent: p.parent === null ? f.prefix : named(p.parent),
    ...(clearOf ? { clearOf: clearOf.map(named) } : {}),
    ...(paint !== undefined && Object.hasOwn(f.paint, paint) ? { paint } : {}),
    ...(finish !== undefined && Object.hasOwn(f.finishes, finish) ? { finish } : {}),
    ...(connect ? { connect: connect.to ? { ...connect, to: named(connect.to) } : connect } : {}),
    ...(socket ? { socket: useSocket(socket, f.prefix) } : {}),
  };
}

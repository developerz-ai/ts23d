// The surface strand cards and groom guides root on: a scalp field meshed once, then tinted per
// caller. A groomed head asks for the same one twice (the guides, then the layers kept as cards),
// and meshing a whole dressed bust at 4 mm is the largest single cost of its hair.

import type { Mesh, Vec3 } from '../core/index.ts';
import { type Field, sdf } from '../primitives/index.ts';

const meshed = new WeakMap<Field, { readonly key: string; readonly mesh: Mesh }>();

/**
 * `field` meshed in `bounds` at `cell` metres, all one `color`. A field keeps its last meshing, so
 * it must be pure: another shape is another function, never this one with its captures changed.
 * `lipschitz`: its declared slope bound, as `sdf` takes it.
 */
export function rootSurface(
  field: Field,
  bounds: readonly [Vec3, Vec3],
  cell: number,
  color: Vec3,
  lipschitz?: number,
): Mesh {
  const key = `${bounds.join()} @ ${cell} / ${lipschitz}`;
  const held = meshed.get(field);
  const mesh =
    held?.key === key
      ? held.mesh
      : sdf({
          field,
          bounds,
          resolution: cell,
          color: () => [1, 1, 1],
          ...(lipschitz === undefined ? {} : { lipschitz }),
        });
  meshed.set(field, { key, mesh });
  // Copies: the kept meshing answers the next caller, whatever this one does to its own.
  return {
    positions: mesh.positions.slice(),
    normals: mesh.normals.slice(),
    uvs: mesh.uvs.slice(),
    colors: mesh.colors.map((_, i) => color[(i % 3) as 0 | 1 | 2]),
    indices: mesh.indices.slice(),
  };
}

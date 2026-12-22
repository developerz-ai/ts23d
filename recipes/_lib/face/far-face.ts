// Thinning an imported head for the far LOD, face first. The face's relief — brow, nose, lips, the
// sockets — is nearly all along +x, and it is a few millimetres deep on a form 20 cm across: an even
// error budget spends as much on the back of the skull and the neck, and the mouth and the eyes cave
// in. So the face is drawn out along x while the caller thins the mesh, and set back after. The
// thinning itself stays beside the import it is allowed for (ADR 011): base-lod.ts, import_demo.

import type { Mesh } from '@developerz.ai/ts23d';

/** How far out the face is drawn. (At 3 and more the lips tear along their corners.) */
const STRETCH = 2;

function drawn(m: Mesh, from: number, k: number): Mesh {
  const positions = new Float32Array(m.positions);
  for (let i = 0; i < positions.length; i += 3) {
    const d = (positions[i] ?? 0) - from;
    if (d > 0) positions[i] = from + d * k;
  }
  return { ...m, positions };
}

/** `head` (+x front) as `thin` leaves it when the face, all that lies past x = `from`, counts more. */
export function faceFirst(head: Mesh, from: number, thin: (m: Mesh) => Mesh): Mesh {
  return drawn(thin(drawn(head, from, STRETCH)), from, 1 / STRETCH);
}

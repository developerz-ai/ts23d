// Leaves, fur and hair stand on cards most of which is cut away by a mask. A pass that draws the scene in
// one material of its own (three's ambient occlusion does, for depth and normals) knows no mask and sees
// solid cards: hair stood under a rectangle of shade. Such a pass is drawn without them.

import { type Material, Mesh, type Object3D } from 'three';

const isCut = (m: Material): boolean => m.alphaTest > 0;

/** Runs `draw` with every masked mesh under `root` out of sight, and puts them back whatever happens. */
export function withoutCutouts(root: Object3D, draw: () => void): void {
  const hidden: [Object3D, number][] = [];
  root.traverse((node) => {
    if (!(node instanceof Mesh) || ![node.material].flat().some(isCut)) return;
    // By its layers: `visible` would take everything that hangs from it away as well.
    hidden.push([node, node.layers.mask]);
    node.layers.mask = 0;
  });
  try {
    draw();
  } finally {
    for (const [node, mask] of hidden) node.layers.mask = mask;
  }
}

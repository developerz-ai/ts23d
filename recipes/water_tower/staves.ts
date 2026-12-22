// The tub's staves: one 14 ft cypress board each, so their strip has no butt joints, only long
// grain and a dark seam between boards. (On the library's pine strip every stave showed the ends
// of metre-long boards and the smear at the strip's edges: a tub built of offcuts.)

import { defineMaterial, type MaterialPainter } from '@developerz.ai/ts23d';

/** Boards to the strip; staves use the two in the middle, clear of the strip's smeared edges. */
export const STAVE_BAND = 4;
/** Painted board width, metres (22 ft tub, 120 staves). */
const WIDTH = 0.1755;

const cypress: MaterialPainter = (s, kit) => {
  kit.each((i, xm, ym) => {
    const board = Math.floor(ym / WIDTH);
    const y = ym - board * WIDTH;
    // Wide enough to darken a whole texel row (11 mm) each side of the joint.
    const seam = kit.smooth(0.004, 0.02, Math.min(y, WIDTH - y));
    // Growth rings sawn lengthwise: long streaks, finer fibre over them.
    const ring = kit.noise(xm, ym, 1.8, 0.022, 3 + board, 2);
    const fibre = kit.noise(xm, ym, 0.35, 0.011, 9, 2);
    s.tone[i] = (0.8 + 0.16 * ring + 0.1 * fibre) * (0.3 + 0.7 * seam);
    s.height[i] = -0.005 * (1 - seam) + 0.0006 * ring + 0.0004 * fibre;
  });
};

export const STAVES_MAT = defineMaterial({
  id: 'water_tower_staves',
  kind: 'flat',
  scaleMetres: STAVE_BAND * WIDTH,
  roughness: 0.78,
  paint: cypress,
  description: 'Oiled cypress tank staves (vertex colour = wood): full-length boards, long grain.',
});

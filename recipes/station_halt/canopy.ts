// The platform canopy's roof (platform photo): corrugated sheets on the outer part of the slope,
// ribs down the fall, and a band of patent glazing against the wall. Near, the glazing bars, the
// lap rolls and the lead flashing are solids; far, only glass and sheets are left, a quad of each on
// both skins, with the four edges that close the slab.

import {
  applyAffine,
  box,
  frame,
  hex,
  type Lod,
  type Mesh,
  merge,
  planar,
  type StripId,
  tiled,
  type Vec3,
} from '@developerz.ai/ts23d';
import { CANOPY, SHEET } from './materials.ts';

export interface CanopyRoof {
  /** Wall face and front edge (x), and the deck's top there (z). */
  readonly wall: readonly [x: number, z: number];
  readonly front: readonly [x: number, z: number];
  /** Half the canopy's length along the platform. */
  readonly halfY: number;
  readonly thick: number;
}

const IRON = hex('#8b8f90');
const GLAZING = hex('#3d5058');
const BAR = hex('#d8cdb2');
const LEAD = hex('#5d6267');
/** Share of the slope, from the wall, that is glazed. */
const GLAZED = 0.36;

/** Deck height at x. */
const deckZ = (o: CanopyRoof, x: number): number =>
  o.wall[1] + ((o.front[1] - o.wall[1]) * (x - o.wall[0])) / (o.front[0] - o.wall[0]);

export function canopyRoof(o: CanopyRoof, lod: Lod): { deck: Mesh; glass: Mesh } {
  const mid = o.wall[0] + (o.front[0] - o.wall[0]) * GLAZED;
  const out: Mesh[] = [];
  const skin = (x0: number, x1: number, up: boolean, color: Vec3, strip: StripId): Mesh => {
    const drop = up ? 0 : o.thick;
    const [z0, z1] = [deckZ(o, x0) - drop, deckZ(o, x1) - drop];
    // U along the platform, V along the fall: the ribs run down the slope.
    return tiled({
      origin: [x0, up ? o.halfY : -o.halfY, z0],
      u: [0, up ? -2 * o.halfY : 2 * o.halfY, 0],
      v: [x1 - x0, 0, z1 - z0],
      color,
      strip,
      vMetres: 4,
      // The underside runs the other way: start it where its laps lie under those on top.
      uOffset: up ? 0 : -2 * o.halfY,
      // Vertices for the soot to fade over.
      segments: lod === 0 ? 12 : 1,
    });
  };
  const glass = merge([true, false].map((up) => skin(o.wall[0], mid, up, GLAZING, 'glass')));
  for (const up of [true, false]) out.push(skin(mid, o.front[0], up, IRON, CANOPY));
  // Slab edges: the four sides that close it.
  const [xw, zw] = o.wall;
  const [xf, zf] = o.front;
  for (const s of [-1, 1]) {
    const y = s * o.halfY;
    const pts: Vec3[] = [
      [xw, y, zw - o.thick],
      [mid, y, deckZ(o, mid) - o.thick],
      [xf, y, zf - o.thick],
      [xf, y, zf],
      [mid, y, deckZ(o, mid)],
      [xw, y, zw],
    ];
    out.push(planar({ points: s < 0 ? pts : pts.reverse(), color: LEAD }));
  }
  // Its ends, and the sheets' heads, seen through the glass.
  for (const [x, z, s] of [
    [xw, zw, -1],
    [mid, deckZ(o, mid), -1],
    [xf, zf, 1],
  ] as const) {
    const pts: Vec3[] = [
      [x, -o.halfY, z - o.thick],
      [x, o.halfY, z - o.thick],
      [x, o.halfY, z],
      [x, -o.halfY, z],
    ];
    out.push(planar({ points: s > 0 ? pts : pts.reverse(), color: LEAD }));
  }
  if (lod === 2) return { deck: merge(out), glass };
  // Glazing bars at the sheets' width, seated 1 cm in the glass, top and underside.
  const bars = Math.round((2 * o.halfY) / (SHEET * (lod === 0 ? 1 : 2)));
  const fall = (o.front[1] - o.wall[1]) / (o.front[0] - o.wall[0]);
  for (let i = 0; i <= bars; i++) {
    const y = -o.halfY + 0.03 + (i * (2 * o.halfY - 0.06)) / bars;
    out.push(slopedBar(xw, mid, y, 0.045, deckZ(o, xw) - 0.01, fall, 0.04, BAR));
    if (lod === 0)
      out.push(slopedBar(xw, mid, y, 0.045, deckZ(o, xw) - o.thick - 0.03, fall, 0.04, BAR));
  }
  // Lead flashing where the glass meets the wall, and the sill roll over the sheets' heads.
  out.push(
    box({
      size: [0.14, 2 * o.halfY, 0.05],
      at: [xw + 0.07, 0, zw - 0.02],
      color: LEAD,
    }),
    slopedBar(
      mid - 0.05,
      mid + 0.09,
      0,
      2 * o.halfY,
      deckZ(o, mid - 0.05) - 0.01,
      fall,
      0.045,
      LEAD,
    ),
  );
  return { deck: merge(out), glass };
}

/** A bar lying down the slope from x0 to x1, `w` wide about y, its foot at z0 over x0. */
function slopedBar(
  x0: number,
  x1: number,
  y: number,
  w: number,
  z0: number,
  fall: number,
  h: number,
  color: Vec3,
): Mesh {
  const m = box({ size: [x1 - x0, w, h], at: [(x0 + x1) / 2, y, 0], color });
  // Sheared down the slope: its ends stay upright.
  return applyAffine(m, frame([1, 0, fall], [0, 1, 0], [0, 0, 1], [0, 0, z0 - fall * x0]));
}

// The station's own strips (its brick: brickwork.ts).
// Canopy: galvanised corrugated sheets, ribs running down the slope, a lap every sheet. Joinery:
// GWR chocolate and cream on a sound film. Name board: the far LOD's running-in board as one quad,
// its lettering rasterised from the same letters the near board carries.

import { defineMaterial, dmath, type MaterialPainter, type Mesh, text } from '@developerz.ai/ts23d';

/** Painted joinery and ironwork: the library's painted wood sheds a third of its film. */
export const JOINERY = defineMaterial({
  id: 'station_joinery',
  kind: 'planks',
  scaleMetres: 0.6,
  roughness: 0.8,
  albedo: '#ededed',
  albedo2: '#8f7c66',
  params: {
    width: 0.15,
    length: 4,
    gap: 0.004,
    paint: 1,
    paintRough: 0.55,
    chips: 0.015,
    knots: 0.1,
    grain: 0.4,
    film: 0.0006,
  },
  description: 'Painted station joinery (vertex colour = paint): maintained, nearly no flakes.',
});

/** Corrugation pitch (3 in), and the cover width of one sheet: eight corrugations. */
const RIB = 0.076;
export const SHEET = 8 * RIB;

const corrugated: MaterialPainter = (s, kit) => {
  kit.each((i, xm, ym) => {
    const wave = dmath.cos((2 * Math.PI * xm) / RIB);
    s.height[i] = 0.009 * wave;
    const sheet = Math.floor(xm / SHEET);
    // Troughs hold dirt; every sheet has weathered a little apart; the lap throws a line.
    const lap = kit.smooth(0, 0.02, xm - sheet * SHEET);
    const own = 1 + 0.16 * (kit.hash(sheet, 5) - 0.5);
    const run = 0.08 * kit.noise(xm, ym, 0.12, 3, 5, 2);
    s.tone[i] = (0.86 + 0.12 * wave + run) * own * (0.62 + 0.38 * lap);
  });
};

export const CANOPY = defineMaterial({
  id: 'station_canopy_iron',
  kind: 'flat',
  scaleMetres: 3.5,
  spanMetres: SHEET * 8,
  roughness: 0.62,
  paint: corrugated,
  row: 9,
  description: 'Galvanised corrugated iron, weathered: 3 in ribs down the slope, a lap per sheet.',
});

/** The running-in board's name, as painted. */
export const BOARD_NAME = 'TODDINGTON';
/** Board face the far quad covers: 4.6 m of lettering along U, one 0.86 m band (the letters keep
 *  clear of the band's first and last sixth, which every strip smears against its neighbours). */
export const BOARD_SPAN = 4.6;
export const BOARD_BAND = 0.86;
/** GWR running-in boards: heavy white sans capitals on black. */
export const LETTERS = { font: 'sans', weight: 0.19 } as const;
/** Cap height between stroke centres: the strokes add a fifth, 0.56 m over all. */
export const LETTER_H = 0.47;

/** The name as a flat mesh: Y from the board's left edge, Z up from the band's foot. */
function nameMesh(): Mesh {
  return text(BOARD_NAME, {
    origin: [0, BOARD_SPAN / 2, (BOARD_BAND - LETTER_H) / 2],
    height: LETTER_H,
    color: [1, 1, 1],
    align: 'centre',
    ...LETTERS,
    segments: 2,
    maxWidth: BOARD_SPAN - 0.1,
  });
}

const lettering: MaterialPainter = (s) => {
  s.colours = null;
  const rgba = new Uint8Array(s.w * s.h * 4);
  for (let i = 0; i < rgba.length; i += 4) rgba.set([22, 22, 22, 255], i);
  const m = nameMesh();
  const px = (k: number): number => ((m.positions[k * 3 + 1] ?? 0) / s.metresU) * s.w;
  const py = (k: number): number => ((m.positions[k * 3 + 2] ?? 0) / BOARD_BAND) * s.h;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const [ax, ay, bx, by, cx, cy] = [px(a), py(a), px(b), py(b), px(c), py(c)];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area === 0) continue;
    for (let y = Math.floor(Math.min(ay, by, cy)); y <= Math.max(ay, by, cy); y++)
      for (let x = Math.floor(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx); x++) {
        const [qx, qy] = [x + 0.5, y + 0.5];
        const u = ((bx - ax) * (qy - ay) - (by - ay) * (qx - ax)) / area;
        const v = ((cx - bx) * (qy - by) - (cy - by) * (qx - bx)) / area;
        const w = ((ax - cx) * (qy - cy) - (ay - cy) * (qx - cx)) / area;
        if (u < 0 || v < 0 || w < 0 || x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
        rgba.set([236, 236, 236, 255], (y * s.w + x) * 4);
      }
  }
  s.rgba = rgba;
};

export const BOARD = defineMaterial({
  id: 'station_board_name',
  kind: 'flat',
  scaleMetres: BOARD_BAND,
  spanMetres: BOARD_SPAN,
  roughness: 0.6,
  paint: lettering,
  row: 10,
  description: `The running-in board lettering "${BOARD_NAME}" (white sans capitals on black), one quad.`,
});

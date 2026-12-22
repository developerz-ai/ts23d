// The four surfaces of the set, as project strips. Black street enamel on cast iron: the library's
// `steel_painted` chips a fifth of the face, which reads as black dashes on a post, so this film is
// whole and lets the casting's sand grain through. Aluminium paint for the hydrant bonnet.
// Cumaru slats: one board per band, so a 2½ in slat never shows a seam. Perforated sheet: round
// holes in the strip's alpha (`surface: 'cutout'`), staggered, tiling along U and band to band.

import { defineMaterial, dmath, hex, type MaterialPainter } from '@developerz.ai/ts23d';

const MAKER = 'recipes/street_furniture/README.md';

/** Vertex colour is the paint: FS 27038 black, DSNY green, stencil white. */
export const ENAMEL = defineMaterial({
  id: 'street_enamel',
  row: 1,
  kind: 'metal',
  // 2.5 mm texels across against 1 mm along: at the library's 0.5 m they are 8 : 1, and every
  // speck of casting grain draws as a dash round the post.
  scaleMetres: 0.16,
  roughness: 0.5,
  metalness: 1,
  albedo: '#f2f2f2',
  albedo2: '#6b4a38',
  params: {
    cast: 0.25,
    paint: 1,
    paintRough: 0.33,
    chips: -0.5,
    relief: 0.5,
    film: 0.0003,
    grime: 0.15,
    cavity: 0.5,
    cavityRough: 0.12,
  },
  description:
    'Gloss street enamel over sand-cast iron: a whole film (chips below 0: at 0 the painter still breaks a few), soft casting grain.',
  sources: [MAKER],
});

export const ALUMINIUM_PAINT = defineMaterial({
  id: 'street_alu_paint',
  row: 2,
  kind: 'metal',
  scaleMetres: 0.16,
  roughness: 0.52,
  metalness: 1,
  albedo: '#c6c9ca',
  albedo2: '#7a6a58',
  params: { cast: 0.22, oxide: 0.05, relief: 0.35, grime: 0.2, cavity: 0.4, cavityRough: 0.1 },
  description: 'Bright aluminium paint on a cast bonnet: satin leaf, dull in the hollows.',
  sources: [MAKER],
});

/** Two 2 m boards along U; a slat picks one and may run it mirrored either way (eight looks). */
export const SLAT_BOARDS = 2;
export const SLAT_SPAN = 4;

/** New cumaru, its dark growth lines, and the silver-brown it weathers to. Linear RGB. */
const WOOD = { fresh: hex('#a06d45'), late: hex('#5f3b24'), silver: hex('#99907f') } as const;

const slatPainter: MaterialPainter = (s, kit) => {
  const linear = new Float32Array(s.w * s.h * 3);
  kit.each((i, xm, ym) => {
    const board = Math.floor((xm / s.metresU) * SLAT_BOARDS);
    const v = ym / s.metresV;
    const h = kit.hash(board, 3);
    // Flat-sawn figure: long, slow wander of the growth lines, five lines across the face.
    const wander = kit.noise(xm, ym, 0.8, 0.05, 1, 2);
    const ring = dmath.sin((v * 4.5 + wander * 1.4 + h * 5) * Math.PI * 2);
    const late = kit.smooth(0.1, 0.95, ring);
    const fibre = kit.noise(xm, ym, 0.09, 0.0025, 2, 2);
    const pore = kit.smooth(0.35, 0.7, kit.noise(xm, ym, 0.035, 0.002, 4, 2));
    // Checks: hairline splits a few decimetres long that follow the grain.
    const check = kit.smooth(0.7, 0.84, kit.noise(xm, ym, 0.45, 0.004, 5, 1));
    // The oil finish has gone in streaks along the grain: silver wood between them.
    const bare = kit.smooth(-0.12, 0.32, kit.noise(xm, ym, 0.42, 0.014, 6, 4) + 0.16 * fibre);
    const tone = (0.92 + 0.16 * h) * (1 + 0.12 * fibre) * (1 - 0.22 * pore) * (1 - 0.65 * check);
    const dark = Math.min(1, 0.6 * late + 0.2 * pore);
    for (let k = 0; k < 3; k++) {
      const wood = (WOOD.fresh[k] ?? 0) * (1 - dark) + (WOOD.late[k] ?? 0) * dark;
      const worn = (WOOD.silver[k] ?? 0) * (1 - 0.45 * dark);
      linear[i * 3 + k] = Math.min(1, (wood + (worn - wood) * 0.62 * bare) * tone);
    }
    s.tone[i] = 1;
    s.rough[i] = 0.58 + 0.2 * bare + 0.05 * fibre + 0.1 * check;
    s.height[i] = 0.0003 * ring + 0.00025 * fibre - 0.0003 * pore - 0.0012 * check;
  });
  s.linear = linear;
};

export const SLAT = defineMaterial({
  id: 'street_cumaru',
  row: 3,
  kind: 'flat',
  scaleMetres: 0.0635,
  spanMetres: SLAT_SPAN,
  roughness: 0.7,
  paint: slatPainter,
  description: 'Weathered cumaru bench slat: one board across the band, oil finish worn silver.',
  sources: ['https://klynchandsons.com/central-park-settee/'],
});

/** Hole pitch and diameter, metres. The street basket's sheet is nearer 5 mm; at that pitch a
 *  hole is under three texels and shimmers, so the pattern is enlarged and stays round. */
export const HOLE = { pitch: 0.008, diameter: 0.0051 } as const;
/** The painted rows between the strip's padded edges hold exactly eight rows of holes. */
const ROWS = 8;
const PAD = 1 / 8;
export const PERF_BAND = ROWS * HOLE.pitch * dmath.sin(Math.PI / 3);
const PERF_SPAN = 590 * HOLE.pitch;

const perfPainter: MaterialPainter = (s, kit) => {
  const { w, h } = s;
  const rgba = new Uint8Array(w * h * 4);
  const steel = hex('#f0f0f0').map((v) => Math.round(255 * dmath.pow(v, 1 / 2.2)));
  const dy = HOLE.pitch * dmath.sin(Math.PI / 3);
  for (let y = 0; y < h; y++) {
    const ym = (((y + 0.5) / h - PAD) / (1 - 2 * PAD)) * PERF_BAND;
    const row = Math.floor(ym / dy);
    const cy = (row + 0.5) * dy;
    for (let x = 0; x < w; x++) {
      const xm = ((x + 0.5) / w) * PERF_SPAN;
      const u = xm / HOLE.pitch + (row % 2 === 0 ? 0 : 0.5);
      const cx = (u - Math.floor(u) - 0.5) * HOLE.pitch;
      const d = dmath.hypot(cx, ym - cy) - HOLE.diameter / 2;
      const i = y * w + x;
      const texel = PERF_SPAN / w;
      const a = Math.min(1, Math.max(0, d / texel + 0.5));
      rgba.set([...steel, Math.round(a * 255)], i * 4);
      // The punched edge rolls over: a soft shoulder round each hole for the normal map.
      s.height[i] = 0.0006 * kit.smooth(0, 0.0014, d);
      s.rough[i] = 0.42 + 0.05 * kit.noise(xm, ym, 0.03, 0.03, 1);
      s.metal[i] = 0;
    }
  }
  s.rgba = rgba;
};

export const PERFORATED = defineMaterial({
  id: 'street_perforated',
  row: 4,
  kind: 'flat',
  scaleMetres: PERF_BAND / (1 - 2 * PAD),
  spanMetres: PERF_SPAN,
  roughness: 0.42,
  paint: perfPainter,
  description: 'Perforated painted sheet: staggered round holes in alpha (use on cutout parts).',
  sources: ['https://commons.wikimedia.org/wiki/File:Trash_Can_DSNY.JPG'],
});

/** Paint and metal tints, linear. */
export const BLACK = hex('#2a2d30');
export const GREEN = hex('#1f4a38');
export const WHITE = hex('#e9e7df');
export const ALUMINIUM = hex('#f4f4f2');
export const TIMBER = hex('#f6eee4');
export const ZINC = hex('#d8dadb');

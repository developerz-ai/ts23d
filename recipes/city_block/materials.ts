// The block's own strips: square concrete sidewalk flags (1.5 m, NYC DOT standard 5 ft) instead
// of the stretched concrete strip, and the house brick and brownstone bonds painted over a 2.7 m
// band, so side walls near by and the street faces at LOD1 take a third of the bands (and triangles)
// without stretching the courses; from further off `FAR_WALL`, lying courses alone. Same painters and params
// as the house rows, and one mean value for all: the wall does not change tone at the LOD switch.

import {
  DEFAULT_SHEET,
  defineMaterial,
  type Mesh,
  type StripId,
  stripRect,
  tex,
  type Vec3,
} from '@developerz.ai/ts23d';
import { hash, smooth, Tile } from '../_lib/surface/noise.ts';
import { MARGIN } from '../_lib/surface/sheet-map.ts';
import { sheetRow } from '../_lib/surface/sheet-row.ts';

/** One band of the far bonds, metres: a 3.2 m storey takes about one band. */
export const FAR_BAND = 2.7;
/** About how tall a band of a far wall is, metres. */
const FAR_ROW = 2.5 * FAR_BAND;

/** Stucco in tall bands, on the plain strip: its colour with the pits of its concrete in it. On the
 *  concrete strip, a metre high, they were as large as windows. */
export const stuccoFar = (c: Vec3): Vec3 => [c[0] * 0.66, c[1] * 0.66, c[2] * 0.66];

/** Bands a far wall `h` metres high is cut into: `open` ones as many as keep the courses' height, those
 *  against a neighbour one. */
export const farRows = (h: number, open: boolean): number =>
  open ? Math.max(1, Math.ceil(h / FAR_ROW - 0.2)) : 1;

/** `m`, whose bands of `FAR_WALL` are `tall` metres high, with the pattern as much longer along it: a band
 *  stretched up a wall alone turns courses into patches. */
export const evenly = (m: Mesh, tall: number): Mesh => ({
  ...m,
  uvs: m.uvs.map((c, i) => (i % 2 ? c : (c * FAR_ROW) / tall)),
});
/** One band of the sidewalk strip: two flags. */
export const SIDEWALK_BAND = 3;

export const SIDEWALK = defineMaterial({
  id: 'city_sidewalk_flags',
  kind: 'bond',
  scaleMetres: SIDEWALK_BAND,
  spanMetres: 6,
  roughness: 0.9,
  params: {
    course: 1.5,
    length: 1.5,
    mortar: 0.02,
    depth: 0.004,
    bevel: 0.006,
    stagger: 0,
    relief: 0.0015,
    variation: 0.3,
    grime: 0.65,
  },
  description:
    'NYC concrete sidewalk flags, 5 ft square with tooled joints, each flag its own tone and stains.',
  sources: ['https://www.nyc.gov/html/dot/downloads/pdf/sidewalk-standard-details.pdf'],
});

export const FAR_BRICK = defineMaterial({
  id: 'city_brick_far',
  kind: 'bond',
  scaleMetres: FAR_BAND,
  roughness: 0.85,
  params: { grime: 0.2 },
  description: 'The house brick bond over a 2.7 m band: side walls, rear walls and LOD1 facades.',
});

export const FAR_STONE = defineMaterial({
  id: 'city_stone_far',
  row: 11,
  kind: 'bond',
  scaleMetres: FAR_BAND,
  roughness: 0.9,
  params: {
    course: 0.22,
    length: 0.4,
    mortar: 0.016,
    depth: 0.012,
    bevel: 0.025,
    irregular: 0.5,
    relief: 0.004,
    variation: 0.3,
    grime: 0.2,
  },
  description: 'The house stone bond over a 2.7 m band (brownstone side and rear walls, LOD1).',
});

/** Oil drips: dark blots ~1–2 m across in about one 3 m cell in two (seen at a grazing angle
 *  from the sidewalk, a smaller blot foreshortens to a hairline). */
const oilCell = tex.cells({ size: 3, jitter: 1, out: 'id', seed: 71 }).smoothstep(0.47, 0.53);
const oil = tex
  .cells({ size: 3, jitter: 1, out: 'f1', seed: 71 })
  .smoothstep(0.45, 0.15)
  .mul(oilCell)
  .add(tex.noise({ size: 0.5, seed: 72 }).smoothstep(0.55, 0.75).mul(oilCell).mul(0.4))
  .clamp();
/** Patched asphalt: utility-cut patches ~4 m, each laid at its own time (its own grey). */
const patches = tex.cells({ size: 4.5, jitter: 0.6, out: 'id', seed: 73 });

/**
 * Street asphalt at the scale wear reads at (a 4 m band, laid by `../_lib/trees/flat-ground.ts`):
 * worn binder with pale aggregate in the noise, patches in their own greys, and oil blots. The
 * library strip's 0.5 m band holds the aggregate but cannot hold a stain a metre wide. Patches and
 * blots stay faint: the band comes back every 4 m, and strong ones march down the street in a row.
 */
export const STREET_ASPHALT = defineMaterial({
  id: 'city_asphalt_worn',
  scaleMetres: 4,
  spanMetres: 16,
  roughness: 0.88,
  graph: tex.material({
    height: tex.noise({ size: 0.3, seed: 74 }).mul(0.6).add(patches.mul(0.4)),
    depth: 0.003,
    albedo: tex
      .noise({ size: 0.7, octaves: 3, seed: 75 })
      .ramp([
        [0.2, '#4c4a47'],
        [0.8, '#66635e'],
      ])
      .mix('#242322', patches.smoothstep(0.55, 0.6).mul(0.45))
      .mix('#6a6761', patches.smoothstep(0.2, 0.15).mul(0.35))
      .mix('#141312', oil.mul(0.5)),
    roughness: oil.lerp(0.9, 0.78),
  }),
  description:
    'NYC street asphalt: worn binder, utility-cut patches in their own greys, oil blots.',
});

/** Of a bay the window takes this much, and of a storey; under it and over it `SURROUND` of a storey is
 *  painted too, for its sill and its lintel. */
export const PANE = { wide: 0.48, high: 0.56, foot: 0.26 } as const;
export const SURROUND = 0.06;
/** Bays before the painted row comes back, and the metres of strip one takes. */
const BAYS = 8;
export const BAY = 0.5;
/** Tone of the wall between two windows: `WALL_MEAN` of white, the mean of the brick bond, so that a pier
 *  has the colour of the wall over it. */
const WALL = 0.8;
const WALL_MEAN = 0.657;
const STONE_MEAN = 0.619;
const PLAIN_MEAN = 0.93;

const masonry = new Tile(27, FAR_ROW);

/**
 * Masonry too far off to count its bricks: lying courses, each its own tone, under lying bands of soot and rain.
 * The bond itself has 36 courses to a band and a strip 32 rows of texels: none of its bed joints was left,
 * only the upright ones, and a wall showed bricks on end.
 */
export const FAR_WALL = sheetRow({
  id: 'city_wall_far',
  row: 13,
  span: 27,
  band: FAR_ROW,
  depth: 0.004,
  ramp: [
    [0, '#8f8f8f'],
    [0.5, '#d4d4d4'],
    [1, '#ffffff'],
  ],
  stains: ['#4a4540', '#000000'],
  description:
    'A brick or stone wall from afar: lying courses and weather (vertex colour = the wall).',
  at: (x, y) => {
    const course = Math.floor((y / FAR_ROW) * 16);
    const own = hash(course, 1, 61) - 0.5;
    const laid = masonry.fbm(x, y, 3.4, 0.42, 62, 2);
    const rain = masonry.fbm(x, y, 9, 1.7, 63, 2);
    return {
      h: 0.5 + 0.2 * own,
      tone: 0.515 + 0.25 * own + 0.25 * laid + 0.25 * rain,
      a: 0,
      b: 0,
      rough: 0.88,
    };
  },
});

/** Vertex colour that gives `FAR_WALL` the mean colour of a wall of `wall` in the bond of `strip`. */
export const farMasonry = (wall: Vec3, strip: StripId): Vec3 => {
  const k = strip === FAR_STONE ? STONE_MEAN / WALL_MEAN : 1;
  return [wall[0] * k, wall[1] * k, wall[2] * k];
};

/**
 * A row of windows for walls seen from afar, a quad to a storey: pane, frame, sill, lintel and the pier to
 * the next, in the wall's vertex colour. One dark band to a storey was as cheap and made offices of tenements.
 */
export const FAR_WINDOWS = sheetRow({
  id: 'city_windows_far',
  row: 5,
  span: BAYS * BAY,
  band: 1,
  depth: 0.004,
  ramp: [
    [0, '#101316'],
    [0.4, '#5b5a55'],
    [WALL, '#d4d4d4'],
    [1, '#ffffff'],
  ],
  stains: ['#000000', '#000000'],
  description:
    'A far storey: eight sash windows and the wall between them (vertex colour = the wall).',
  at: (x, y) => {
    const bay = Math.floor(x / BAY);
    const across = Math.abs(x / BAY - bay - 0.5);
    const tall = PANE.high + 2 * SURROUND;
    const up = (y * tall - SURROUND) / PANE.high;
    const half = PANE.wide / 2;
    const flat = { a: 0, b: 0 };
    if (across > half + 0.03) return { ...flat, h: 0.6, tone: WALL, rough: 0.88 };
    // Stone over and under, a little wider than the window.
    if (up > 1 || up < 0)
      return up > 1.09 || up < -0.07
        ? { ...flat, h: 0.6, tone: WALL, rough: 0.88 }
        : { ...flat, h: 1, tone: 0.93, rough: 0.8 };
    if (across > half) return { ...flat, h: 0.6, tone: WALL, rough: 0.88 };
    const frame = across > half - 0.035 || up > 0.965 || up < 0.04 || Math.abs(up - 0.5) < 0.02;
    if (frame) return { ...flat, h: 0.45, tone: 0.95, rough: 0.6 };
    // Behind some panes a blind is down, further in one than in the next.
    const blind = hash(bay, 3, 61) < 0.55 ? 1 : 1 - 0.75 * hash(bay, 4, 61);
    return { ...flat, h: 0, tone: 0.34 * smooth(blind - 0.01, blind + 0.01, up), rough: 0.22 };
  },
});

/** `row`, one quad of `FAR_WINDOWS`, with a painted window to each of its `count` bays, from `first` on. */
export function glazed(row: Mesh, count: number, first: number): Mesh {
  const { u0, u1, v0, v1 } = stripRect(FAR_WINDOWS);
  const across = row.uvs.filter((_, i) => i % 2 === 0);
  const up = row.uvs.filter((_, i) => i % 2 === 1);
  const [a, b] = [Math.min(...across), Math.max(...across)];
  const [c, d] = [Math.min(...up), Math.max(...up)];
  const margin = MARGIN * (v1 - v0);
  return {
    ...row,
    uvs: row.uvs.map((x, i) =>
      i % 2 === 0
        ? u0 + (((first % BAYS) + ((x - a) / (b - a)) * count) / BAYS) * (u1 - u0)
        : v0 + margin + ((x - c) / (d - c)) * (v1 - v0 - 2 * margin),
    ),
  };
}

/** Vertex colour that gives the piers of `FAR_WINDOWS` the mean colour of a wall of `wall` on `strip`. */
export const farWall = (wall: Vec3, strip: StripId): Vec3 => {
  const mean =
    strip === 'concrete' ? 0.66 * PLAIN_MEAN : strip === FAR_STONE ? STONE_MEAN : WALL_MEAN;
  const k = mean / WALL_MEAN;
  return [wall[0] * k, wall[1] * k, wall[2] * k];
};

/** How a far strip is mapped at true scale: metres to its band, and a course of its bond. */
export const bondOf = (strip: StripId): { band: number; course: number } =>
  strip === FAR_STONE
    ? { band: FAR_BAND, course: 0.22 }
    : strip === FAR_BRICK
      ? { band: FAR_BAND, course: 0.075 }
      : { band: DEFAULT_SHEET.strips[strip]?.scaleMetres ?? 1, course: 0.1 };

// Material swatches: the library as a sample wall, to choose a material from by eye. Every one of
// the 42 trim-sheet strips has one tile: a flat sample 1 m square and a domed column beside it (a
// highlight, a grain and a course all read differently on a curve), both at true scale under one
// light, over a plate that carries the strip's id exactly as code spells it (`strip: 'oak'`). The
// tab on the plate says what the strip needs: classic strips are greyscale and take their colour
// from the vertices, library and nature strips bring their own. The back of the wall shows the
// decal and foliage cells the same way. README.md.

import {
  box,
  type CellId,
  CLASSIC_STRIPS,
  cellRect,
  DECAL_CELLS,
  DEFAULT_SHEET,
  defineAsset,
  dmath,
  FOLIAGE_CELLS,
  hex,
  type Lod,
  lathe,
  MATERIAL_STRIPS,
  type Mesh,
  MeshBuilder,
  measureText,
  merge,
  NATURAL,
  NATURE_STRIPS,
  type StripId,
  text,
  tiled,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

/** The wall: mid grey, so a sample is judged against neither black nor white. */
const WALL = hex('#8b8d90');
export const PLATE = hex('#eeebe4');
const INK = hex('#17181a');

/** One vertex colour per classic strip that a recipe would really use. */
const TINT: Readonly<Partial<Record<StripId, Vec3>>> = {
  plain: hex('#e8e4dc'),
  brick: hex('#9a4a32'),
  stone: hex('#c8bba0'),
  slate: hex('#5a626b'),
  iron: hex('#4c5847'),
  wood: hex('#8a6440'),
  glass: hex('#9fc0d0'),
  concrete: hex('#a7a39b'),
};

export const FAMILIES = [
  { ids: CLASSIC_STRIPS, tab: hex('#c23b2e'), says: 'classic: tint with vertex colour' },
  { ids: MATERIAL_STRIPS, tab: hex('#d39a2d'), says: 'library: brings its own colour' },
  { ids: NATURE_STRIPS, tab: hex('#4c8a3f'), says: 'nature: brings its own colour' },
] as const;

/** Tile grid of the front: seven across, six down, in sheet order. Metres. */
export const TILE = { w: 1.94, h: 1.3, across: 7 } as const;
const FLAT = 1;
const COLUMN = { r: 0.31, h: 1 } as const;
export const PLATE_H = 0.215;
/** Capital height every label is set in, front and back: one size, so none reads as less. */
export const CAP = 0.14;
const DEEP = 0.3;
/** The plinth under the tiles, which carries the legend. */
const FOOT = 0.42;

const FRONT: readonly { id: StripId; tab: Vec3 }[] = FAMILIES.flatMap((f) =>
  (f.ids as readonly StripId[]).map((id) => ({ id, tab: f.tab })),
);
const ROWS = Math.ceil(FRONT.length / TILE.across);
const WIDE = TILE.across * TILE.w + 0.16;
const TALL = FOOT + ROWS * TILE.h + 0.1;

/** A tile's lower left corner (seen from the front: +Y runs right) and bottom, m. */
export const tileAt = (i: number): readonly [number, number] => [
  -(TILE.across * TILE.w) / 2 + (i % TILE.across) * TILE.w,
  FOOT + (ROWS - 1 - Math.floor(i / TILE.across)) * TILE.h,
];

/** The half of a mesh in front of the wall's face, its unused vertices dropped. */
function frontHalf(m: Mesh): Mesh {
  const b = new MeshBuilder();
  const ids = new Map<number, number>();
  const at = (v: number): number => {
    const seen = ids.get(v);
    if (seen !== undefined) return seen;
    const [p, n, c] = [m.positions, m.normals, m.colors].map(
      (a): Vec3 => [a[v * 3] ?? 0, a[v * 3 + 1] ?? 0, a[v * 3 + 2] ?? 0],
    );
    const id = b.vertex({
      p: p ?? [0, 0, 0],
      n: n ?? [1, 0, 0],
      uv: [m.uvs[v * 2] ?? 0, m.uvs[v * 2 + 1] ?? 0],
      color: c ?? [1, 1, 1],
    });
    ids.set(v, id);
    return id;
  };
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0] as const;
    if (v.every((k) => (m.positions[k * 3] ?? 0) < 1e-4)) continue;
    b.tri(at(v[0]), at(v[1]), at(v[2]));
  }
  return b.build();
}

/** A half-round column with a domed head, standing out of the wall at y, its foot at z. */
function column(id: StripId, color: Vec3, y: number, z: number, lod: Lod): Mesh {
  const { r, h } = COLUMN;
  const dome = [5, 1, 1][lod] ?? 1;
  const band = DEFAULT_SHEET.strips[id]?.scaleMetres ?? 1;
  const shaft = h - r;
  // A ring at every edge of a strip band, so a course never slides across one.
  const cuts =
    lod === 2
      ? []
      : Array.from({ length: Math.floor((shaft - 1e-6) / band) }, (_, k) => (k + 1) * band);
  const profile: Vec2[] = [
    [r, 0],
    ...cuts.map((c): Vec2 => [r, c]),
    ...Array.from({ length: dome + 1 }, (_, k): Vec2 => {
      const a = (k / dome) * (Math.PI / 2);
      return [r * dmath.cos(a), shaft + r * dmath.sin(a)];
    }),
  ];
  const half = frontHalf(
    lathe({
      profile,
      segments: [28, 8, 6][lod] ?? 6,
      color,
      strip: id,
      uv: 'metres',
      at: [0, y, z],
    }),
  );
  if (lod < 2) return half;
  // Far, one band runs from the foot to the crown: the pattern as much longer round it as it is higher,
  // or gravel turns into upright blades.
  const tall = Math.max(1, (shaft + r * Math.SQRT2) / band);
  return { ...half, uvs: half.uvs.map((c, i) => (i % 2 ? c : c / tall)) };
}

/** Text on a plate: set in the CAP height, squeezed only if it would not fit; a bar at LOD1, 4 mm clear
 *  of the plate as the tab is (in its plane, depth testing hatches it); nothing at LOD2. */
function words(s: string, at: Vec3, along: Vec3, span: number, lod: Lod): Mesh[] {
  if (lod === 2) return [];
  if (lod === 0)
    return [
      text(s, {
        origin: at,
        along,
        height: CAP,
        color: INK,
        font: 'sans',
        weight: 0.15,
        segments: 1,
        maxWidth: span,
      }),
    ];
  const w = Math.min(span, measureText(s, { height: CAP, font: 'sans' }));
  return [
    tiled({
      // Outward is along × up.
      origin: [at[0] + along[1] * 0.004, at[1], at[2]],
      u: [along[0] * w, along[1] * w, 0],
      v: [0, 0, CAP * 0.8],
      color: hex('#6a6862'),
    }),
  ];
}

/** A cell's picture as an upright square, seen from −X. */
function picture(id: CellId, y: number, z: number, size: number): Mesh {
  const r = cellRect(id);
  const b = new MeshBuilder();
  const white = id.startsWith('foliage_') ? NATURAL : (TINT.plain ?? NATURAL);
  const v = (dy: number, dz: number, u: number, w: number): number =>
    b.vertex({ p: [-0.02, y + dy, z + dz], n: [-1, 0, 0], uv: [u, w], color: white });
  b.quad(
    v(0, 0, r.u0, r.v0),
    v(-size, 0, r.u1, r.v0),
    v(-size, size, r.u1, r.v1),
    v(0, size, r.u0, r.v1),
  );
  return b.build();
}

export const material_swatches = defineAsset({
  name: 'material_swatches',
  kind: 'prop',
  tags: ['material', 'test-card'],
  description:
    'The material library as a sample wall: all 42 trim-sheet strips, each on a flat metre and a domed column over its id, decal and foliage cells on the back.',
  budget: { triangles: [30000, 1500, 1000] },
  // Nearly square on, from a person's eye height: every tile and label in one picture, the light
  // across the columns, and the mirror metals showing sky instead of the horizon.
  hero: { azDeg: 10, elDeg: -3, fovDeg: 14.5 },
  build(ctx) {
    const { lod } = ctx;
    ctx.part(
      'wall',
      merge([
        box({ size: [DEEP, WIDE, TALL], at: [-DEEP / 2, 0, 0], color: WALL }),
        box({ size: [DEEP + 0.5, WIDE + 0.2, 0.08], at: [-DEEP / 2, 0, 0], color: WALL }),
      ]),
    );
    FRONT.forEach(({ id, tab }, i) => {
      const [y, z] = tileAt(i);
      const color = TINT[id] ?? NATURAL;
      const glass = id === 'glass' ? ({ surface: 'glass' } as const) : {};
      const up = z + PLATE_H + 0.03;
      ctx.part(
        `strip_${id}`,
        merge([
          tiled({
            origin: [0.02, y + 0.09, up],
            u: [0, FLAT, 0],
            v: [0, 0, FLAT],
            color,
            strip: id,
          }),
          column(id, color, y + 0.09 + FLAT + 0.09 + COLUMN.r, up, lod),
        ]),
        { ...glass, connect: { as: 'rest', to: 'wall', why: 'samples are glued to the wall' } },
      );
      const sheet = (x: number, y0: number, w: number, color: Vec3): Mesh =>
        lod === 0
          ? box({
              size: [x, w, PLATE_H],
              at: [x / 2, y0 + w / 2, z],
              color,
              omit: ['back'],
            })
          : tiled({ origin: [x, y0, z], u: [0, w, 0], v: [0, 0, PLATE_H], color });
      // A sheet of its real 2 cm near; far, one face that lies on the wall.
      const deep = lod === 0 ? 0.02 : 0.004;
      const plate = [
        sheet(deep, y + 0.07, TILE.w - 0.14, PLATE),
        sheet(deep + 0.004, y + 0.07, 0.09, tab),
      ];
      ctx.part(
        `label_${id}`,
        merge([...plate, ...words(id, [deep, y + 0.21, z + 0.062], [0, 1, 0], TILE.w - 0.33, lod)]),
      );
    });
    // The legend on the plinth: what each tab colour means.
    FAMILIES.forEach((f, i) => {
      const y = -WIDE / 2 + 0.2 + i * (WIDE / FAMILIES.length);
      ctx.part(
        `legend_${i}`,
        merge([
          box({ size: [0.02, 0.2, 0.2], at: [0.01, y + 0.1, 0.13], color: f.tab, omit: ['back'] }),
          ...words(f.says, [0, y + 0.28, 0.15], [0, 1, 0], WIDE / FAMILIES.length - 0.5, lod),
        ]),
      );
    });
    // The back: decal and foliage cells, six across.
    const cells: readonly CellId[] = [...DECAL_CELLS, ...FOLIAGE_CELLS];
    const pitch: Vec2 = [WIDE / 6, (TALL - 0.2) / 3];
    cells.forEach((id, i) => {
      const y = WIDE / 2 - (i % 6) * pitch[0] - 0.22;
      const z = 0.12 + (2 - Math.floor(i / 6)) * pitch[1];
      const size = 1.8;
      const x = -DEEP;
      const foliage = id.startsWith('foliage_');
      const board = tiled({
        origin: [x - 0.01, y, z + PLATE_H + 0.05],
        u: [0, -size, 0],
        v: [0, 0, size],
        color: PLATE,
      });
      ctx.part(`board_${id}`, board, {
        connect: { as: 'rest', to: 'wall', why: 'the backing sheet is glued to the wall' },
      });
      ctx.part(`cell_${id}`, picture(id, y, z + PLATE_H + 0.05, size), {
        at: [x, 0, 0],
        ...(foliage ? { surface: 'cutout' as const } : {}),
        connect: { as: 'rest', to: `board_${id}`, why: 'the card is pinned to its backing sheet' },
      });
      const label = words(id, [x, y, z + 0.062], [0, -1, 0], pitch[0] - 0.15, lod);
      if (label.length > 0) ctx.part(`label_${id}`, merge(label));
    });
  },
});

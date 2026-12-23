// The terrain tiles' materials, painted at map scale: one strip metre stands for `MAP` metres of
// ground, so a strip row carries crags, beds and cobble banks tens of metres across. The library's
// ground strips are painted at walking scale (a bed is 11 cm), and stretched over a 1,000 m cut
// they are one blurred brown band. All are near-white: vertex colour says which rock or cover it is.

import { defineMaterial, dmath, tex } from '@developerz.ai/ts23d';

/** Ground metres per strip metre. */
export const MAP = 32;

/** Ground cover seen from the air: crags and hummocks 15–60 m, no direction, low contrast (the
 * projection repeats, and a strong feature would show it). */
const crag = tex.ridged({ size: 1.1, octaves: 4, seed: 101 });
const hummock = tex.noise({ size: 1.6, octaves: 4, seed: 102 });
const speck = tex.noise({ size: 0.3, octaves: 2, seed: 103 });
const land = crag.mul(0.45).add(hummock.mul(0.35)).add(speck.mul(0.2)).clamp();

/** One row = 128 m of ground, repeating every 1,024 m. */
export const TERRAIN_GROUND = defineMaterial({
  id: 'terrain_ground',
  row: 0,
  scaleMetres: 128 / MAP,
  spanMetres: 1024 / MAP,
  roughness: 0.92,
  graph: tex.material({
    height: land,
    depth: 0.07,
    albedo: land.remap(0.9, 1.04).mul(speck.remap(0.95, 1.03)).clamp(0, 1),
    roughness: land.remap(0.96, 0.86),
  }),
  description: 'Ground from the air: crags and hummocks 15–60 m across; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Terrain_cartography'],
});

/** Metres of rock one row of a cut-wall material stands for. */
export const WALL_ROW = 160;

/** Wall metres along a row before it starts over, in strip metres. */
const WALL_U = 1280 / MAP;

/** 0..1 from two integers. */
const hash = (a: number, b: number): number => {
  let h = Math.imul(a + 3, 0x9e3779b1) ^ Math.imul(b + 5, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0x2c1b3c6d);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * Beds of uneven thickness (8–30 m, thin ones between thick), square-edged ledges over undercut partings,
 * and joints. (Round from parting to parting, and all about as thick, the beds were a stack of logs.) A joint breaks one bed, from its top
 * down or right through, and the next bed breaks elsewhere: drawn as lines, bed by bed.
 * (As ridges of a noise they closed into loops up the whole wall: knots in a plank.)
 */
const BEDS = ((): readonly (readonly [number, number])[] => {
  const out: [number, number][] = [];
  for (let y = 0; y < WALL_ROW / MAP; ) {
    const k = hash(out.length, 21);
    const top = y + (hash(out.length, 22) < 0.4 ? 0.24 + 0.12 * k : 0.5 + 0.45 * k);
    out.push([y, top]);
    y = top;
  }
  return out;
})();
const bedOf = (y: number): number =>
  Math.max(
    0,
    BEDS.findIndex(([, top]) => y < top),
  );
/** Lengths of ledge along the wall between two breaks of its edge. */
const LEDGES = 34;
const bedFace = tex.fn((x, y) => {
  const bed = bedOf(y);
  const [foot, top] = BEDS[bed] ?? [0, 1];
  // Blocks have dropped out of the ledge's lower edge here and there: the undercut goes up by steps.
  const block = Math.floor((x / WALL_U) * LEDGES + hash(bed, 31)) % LEDGES;
  const fallen = hash(block + 53 * bed, 32);
  const under = 0.07 + (fallen < 0.3 ? 0.45 * (top - foot) * hash(block + 53 * bed, 33) : 0);
  // Flat, leaning back a little towards the top.
  if (y - foot >= under) return 1 - (0.12 * (y - foot)) / (top - foot);
  return y - foot < 0.07 ? 0.15 : 0.5;
}, 'bed_face');
const bedTone = tex.fn((_x, y) => hash(bedOf(y), 23), 'bed_tone');
export const BED_JOINTS = tex.fn((x, y) => {
  const bed = bedOf(y);
  const [foot, top] = BEDS[bed] ?? [0, 1];
  // About twice as far apart as the bed is thick, half of them closed.
  const count = Math.round(WALL_U / ((1.6 + 1.2 * hash(bed, 25)) * (top - foot)));
  const cell = (x / WALL_U) * count;
  let open = 0;
  for (let k = Math.floor(cell) - 1; k <= Math.floor(cell) + 1; k++) {
    const id = (((k % count) + count) % count) + 97 * bed;
    if (hash(id, 26) < 0.5 || (y - foot) / (top - foot) < hash(id, 30) - 0.4) continue;
    const at = k + 0.5 + 0.9 * (hash(id, 27) - 0.5) + 0.5 * (hash(id, 28) - 0.5) * (y - foot);
    const off = Math.abs(cell - at) * (WALL_U / count);
    open = Math.max(open, (0.3 + 0.7 * hash(id, 29)) * (1 - off / 0.07));
  }
  return open;
}, 'bed_joints');
const sway = tex.noise({ size: 6, octaves: 2, seed: 112 });
/** As long as it is high. A texel of these rows is 0.6 m along the wall and 5 m up it, and noise finer
 * than that is drawn out until it fills one: at 4 m it was fibres 30 m tall, the grain of a plank. */
const grain = tex.noise({ size: 0.5, octaves: 2, seed: 114 });
const bedH = bedFace.mul(0.75).add(grain.mul(0.25)).sub(BED_JOINTS.mul(0.3)).warp(sway, 0.16);

/** True scale up and along (`WALL_ROW`), repeating every 1,280 m. */
export const TERRAIN_BEDS = defineMaterial({
  id: 'terrain_beds',
  row: 1,
  scaleMetres: WALL_ROW / MAP,
  spanMetres: 1280 / MAP,
  roughness: 0.88,
  graph: tex.material({
    height: bedH.clamp(),
    depth: 0.12,
    albedo: bedTone
      .warp(sway, 0.16)
      .remap(0.62, 1)
      .mul(bedH.remap(0.74, 1.08))
      .mul(grain.remap(0.84, 1.1))
      .clamp(0, 1),
    roughness: grain.remap(0.94, 0.82),
  }),
  description:
    'Layered rock in a cut: beds 5–25 m thick, dark partings, joints; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Bed_(geology)'],
});

/**
 * Massive rock breaks along long, nearly straight joints: steep ones 30–60 m apart, each leaning a
 * little and ending somewhere up the wall, and flat sheeting joints under the surface. Drawn as
 * lines, since noise ridges close into loops that read as worm tracks. Tiles along U.
 */
const JOINTS = 22;
const steep = tex.fn((x, y) => {
  const cell = (x / WALL_U) * JOINTS;
  let near = 1;
  for (let k = Math.floor(cell) - 1; k <= Math.floor(cell) + 1; k++) {
    const id = ((k % JOINTS) + JOINTS) % JOINTS;
    const lean = (hash(id, 1) - 0.5) * 0.35;
    const at = k + 0.2 + 0.6 * hash(id, 2) + lean * y * 0.4;
    const from = hash(id, 3) * 3 - 0.8;
    const inside = y > from && y < from + 1.4 + 3 * hash(id, 4);
    if (inside) near = Math.min(near, Math.abs(cell - at) * (WALL_U / JOINTS));
  }
  return Math.max(0, 1 - near / 0.07);
}, 'steep_joints');
const sheet = tex.fn((x, y) => {
  const wave = 0.12 * dmath.sin((2 * Math.PI * x * 3) / WALL_U) + y;
  let near = 1;
  for (let k = 0; k < 4; k++) {
    const cut = dmath.sin(2 * Math.PI * (x / WALL_U) * (2 + (k % 3)) + 6.3 * hash(k, 9));
    if (cut > 0.25) near = Math.min(near, Math.abs(wave - (0.5 + 1.25 * k + 0.7 * hash(k, 8))));
  }
  return Math.max(0, 1 - near / 0.12);
}, 'sheeting');
const cloud = tex.noise({ size: 2.2, octaves: 3, seed: 123 });
const massH = cloud
  .mul(0.4)
  .add(grain.mul(0.35))
  .add(0.25)
  .sub(steep.mul(0.35))
  .sub(sheet.mul(0.2));

/** The same scale as the beds. */
export const TERRAIN_MASSIVE = defineMaterial({
  id: 'terrain_massive',
  row: 2,
  scaleMetres: WALL_ROW / MAP,
  spanMetres: 1280 / MAP,
  roughness: 0.86,
  graph: tex.material({
    height: massH.clamp(),
    depth: 0.1,
    albedo: cloud
      .remap(0.82, 1.02)
      .mul(grain.remap(0.9, 1.05))
      .mul(steep.remap(1, 0.8))
      .mul(sheet.remap(1, 0.92))
      .clamp(0, 1),
    roughness: grain.remap(0.92, 0.8),
  }),
  description: 'Massive rock in a cut: steep joints and sheeting; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Joint_(geology)'],
});

/** Loose ground: house-sized blocks in fines, gravel and silt lenses lying flat. */
const stones = tex.scatter({ size: 0.4, density: 0.22, radius: 0.4, shape: 'dome', seed: 131 });
const lens = tex.noise({ size: 6, sizeV: 0.45, octaves: 4, seed: 132 });
const till = lens.mul(0.55).add(stones.height.mul(0.25)).add(grain.mul(0.2));

/** The same scale as the beds. */
export const TERRAIN_TILL = defineMaterial({
  id: 'terrain_till',
  row: 3,
  scaleMetres: WALL_ROW / MAP,
  spanMetres: 1280 / MAP,
  roughness: 0.95,
  graph: tex.material({
    height: till.clamp(),
    depth: 0.05,
    albedo: lens
      .remap(0.6, 1.04)
      .mul(grain.remap(0.9, 1.05))
      .mul(stones.mask.remap(1, 1.14))
      .clamp(0, 1),
    roughness: grain.remap(0.98, 0.9),
  }),
  description: 'Loose ground in a cut: stones in fines, flat gravel lenses; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Till'],
});

/** Running water: long ripples with the current, broken by chop. */
const chop = tex.noise({ size: 0.25, sizeV: 0.12, octaves: 3, seed: 141 });
const run = tex.noise({ size: 1.6, sizeV: 0.2, octaves: 2, seed: 142 });
const swell = chop.mul(0.55).add(run.mul(0.45));

/** One row = the river's width whatever it is; U runs with the current, 256 m a repeat. */
export const TERRAIN_WATER = defineMaterial({
  id: 'terrain_water',
  row: 4,
  scaleMetres: 32 / MAP,
  spanMetres: 256 / MAP,
  roughness: 0.12,
  graph: tex.material({
    height: swell,
    depth: 0.012,
    albedo: swell.remap(0.86, 1.04).clamp(0, 1),
    roughness: swell.remap(0.2, 0.08),
  }),
  description: 'River surface from the air: current ripples; near-white, tinted by depth.',
  sources: ['https://physicallybased.info'],
});

/** Woods seen from the air: crowns 12–20 m across in clumps, shoulder to shoulder, dark between them. */
const crowns = tex.scatter({ size: 0.5, density: 0.96, radius: 0.55, shape: 'dome', seed: 151 });
const clumps = tex.noise({ size: 1.8, octaves: 2, seed: 152 });
const tops = crowns.height.mul(0.8).add(clumps.mul(0.2));

/** The ground's scale: one row = 128 m, repeating every 1,024 m. */
export const TERRAIN_CANOPY = defineMaterial({
  id: 'terrain_canopy',
  row: 7,
  scaleMetres: 128 / MAP,
  spanMetres: 1024 / MAP,
  roughness: 0.95,
  graph: tex.material({
    height: tops.clamp(),
    depth: 0.16,
    albedo: tops.remap(0.42, 1.06).mul(clumps.remap(0.86, 1.06)).clamp(0, 1),
    roughness: 0.95,
  }),
  description: 'Woods from the air: crowns shoulder to shoulder, dark gaps; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Canopy_(biology)'],
});

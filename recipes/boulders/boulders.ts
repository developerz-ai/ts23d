// Boulders: four weathered granite rocks (0.6–2.4 m), each broken the way granite breaks — split by
// frost, parted along sheeting joints, shedding a shell, cracked in two along a joint (rock.ts) —
// meshed from distance fields and sunk in aprons of their own grus with stones and grass
// (footing.ts). Age is in the vertex colour: damp soil splash at the foot, moss on north (+Y) faces,
// in joints and hollows, pale lichen on the sunny tops, none on fresh breaks. The mesh cell is the
// LOD knob. README.md.

import {
  type BuildContext,
  bakeAo,
  boundsOf,
  defineAsset,
  hex,
  type Mesh,
  merge,
  sdf,
  translate,
  type Vec3,
  valueNoise,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { ribbonUV } from '../_lib/terrain/ribbon-uv.ts';
import { trueBand } from '../_lib/terrain/strip-inset.ts';
import { crystalsOn } from './crystals.ts';
import { footing } from './footing.ts';
import { GRAIN, GRANITE } from './granite.ts';
import { rockShape, type Story } from './rock.ts';

/** Old rock faces, grey with a warm cast; newly broken ones paler. */
const STONE = hex('#aaa59c');
const WARM = hex('#b5a48f');
const FRESH = hex('#d3cdc2');
const HOLLOW = hex('#77726a');
const STREAK = hex('#5c5852');
const FOOT = hex('#73634f');
const JOINT = hex('#3b362f');
const MOSS = hex('#54682a');
const MOSS_DEEP = hex('#36491e');
const LICHEN = hex('#cfd0ae');
const OCHRE = hex('#b99a4b');

/** Length (X), width (Y), height (Z) in metres, and how deep it is buried. */
const ROCKS: readonly { readonly size: Vec3; readonly story: Story; readonly sink: number }[] = [
  { size: [0.6, 0.5, 0.85], story: 'split', sink: 0.05 },
  { size: [1.3, 0.9, 0.42], story: 'slab', sink: 0.04 },
  { size: [1.6, 1.1, 1.3], story: 'core', sink: 0.12 },
  { size: [2.1, 1.5, 1.0], story: 'halves', sink: 0.08 },
];

/** Crystals one sees, to a square metre of stone. */
const CRYSTALS = 220;

const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function rock(ctx: BuildContext, i: number): Mesh {
  const { size, story, sink } = ROCKS[i] ?? ROCKS[0] ?? { size: [1, 1, 1], story: 'core', sink: 0 };
  const rng = ctx.rng.fork(`rock-${i}`);
  const [l, w, h] = size;
  // Cells scale with the rock's largest side, so each rock gets about the same count.
  // The slab's thin beds need finer ones, or their edges are saws.
  const fine = story === 'slab' ? [0.037, 0.1, 0.142] : [0.042, 0.1, 0.153];
  const cell = (fine[ctx.lod] ?? 0.153) * Math.max(0.8, Math.min(1.35, Math.max(l, h) / 1.5));
  // Far cells cut a rock's corners off and shrink its outline: grow it by what they shave.
  const grown = ctx.lod === 2 ? 0.3 * cell : 0;
  const s = rockShape(rng, story, h, cell);
  const lichen = valueNoise(rng.fork('lichen'), { scale: 0.13, octaves: 3 });
  const damp = valueNoise(rng.fork('moss'), { scale: 0.24, octaves: 3 });
  const stain = valueNoise(rng.fork('stain'), { scale: 0.5, octaves: 3 });
  // Washed paler and darker by patches a hand or two wide, and pocked where crystals fell out.
  const wash = valueNoise(rng.fork('wash'), { scale: 0.17, octaves: 3 });
  const pock = valueNoise(rng.fork('pocks'), { scale: 0.09, octaves: 2 });
  // Rain runs down from the top in dark, narrow streaks: noise a hand wide, long as the rock is tall.
  const run = valueNoise(rng.fork('rain'), { scale: 0.11, octaves: 2 });
  const color = (p: Vec3, n: Vec3): Vec3 => {
    const q: Vec3 = [p[0], p[1], p[2] + sink];
    const joint = s.joint(q);
    const fresh = s.fresh(q);
    const old = 1 - fresh;
    let c = mix(STONE, WARM, ramp(-0.2, 0.4, stain(p)));
    c = mix(c, HOLLOW, 0.75 * ramp(0.05, 0.5, s.pits(q)));
    const tone = (1 + 0.16 * wash(p)) * (1 - 0.14 * ramp(0.25, 0.55, pock(p)));
    c = [c[0] * tone, c[1] * tone, c[2] * tone];
    const steep = ramp(0.75, 0.35, Math.abs(n[2]));
    c = mix(c, STREAK, 0.6 * steep * ramp(0.08, 0.4, run([p[0], p[1], 0.12 * p[2]])));
    c = mix(c, FRESH, 0.7 * fresh);
    c = mix(c, LICHEN, 0.85 * old * ramp(0.1, 0.3, lichen(p)) * ramp(0.1, 0.7, n[2]));
    c = mix(
      c,
      OCHRE,
      0.45 * old * ramp(0.38, 0.5, lichen([p[1], p[0], p[2] + 3])) * ramp(0, 0.5, n[2]),
    );
    // Soil splash and damp over the bottom 20 cm.
    c = mix(FOOT, c, ramp(-0.02, 0.2 + 0.08 * damp(p), p[2]));
    // Moss: the north side, low down, and wherever a hollow stays wet.
    const wet = 0.75 * n[1] + 0.35 * (1 - p[2] / h) + 0.9 * damp(p) + 0.5 * joint - 0.5 * fresh;
    const moss = ramp(0.35, 0.75, wet) * ramp(-0.4, 0, n[2]);
    c = mix(c, damp([p[2], p[0], p[1]]) > 0 ? MOSS : MOSS_DEEP, 0.88 * moss);
    return mix(c, JOINT, 0.8 * joint * (1 - 0.5 * moss));
  };
  const raw = sdf({
    field: (p) => Math.max(s.field([p[0], p[1], p[2] + sink]) - grown, -p[2]),
    bounds: [
      [-l * 0.68, -w * 0.72, 0],
      [l * 0.68, w * 0.72, h * 1.25],
    ],
    resolution: cell,
    strip: GRANITE,
    lipschitz: 1.6,
    color,
  });
  const mesh = ribbonUV(raw, GRANITE, trueBand(GRAIN), rng.fork('grain'));
  if (ctx.lod < 2) {
    const baked = bakeAo(mesh, {
      samples: ctx.pick([14, 8, 0]),
      radius: 0.5,
      strength: 0.7,
      ground: true,
    });
    if (ctx.lod === 1) return baked;
    const area = l * w + (l + w) * h * 2;
    const crystals = crystalsOn(baked, rng.fork('crystals'), CRYSTALS * area);
    return merge([baked, ribbonUV(crystals, GRANITE, trueBand(GRAIN), rng.fork('lie'))]);
  }
  // Far cells round the bearing face off the ground and cut corners the field's normals still turn
  // round: set the rock back down on its lowest point and take the normals from its own faces.
  return weightedNormals(translate(mesh, [0, 0, -boundsOf(mesh).min[2]]), { hardAngle: 44 });
}

export const boulders = defineAsset({
  name: 'boulders',
  kind: 'prop',
  description:
    'Four weathered granite boulders (0.6–2.1 m): frost-split block, sheeted slab, shedding core-stone and a boulder cracked in two, sunk in grus with stones, moss, lichen and grass.',
  tags: ['rock', 'boulder', 'nature', 'sdf', 'scatter'],
  seed: 7,
  budget: { triangles: [40000, 9000, 2000] },
  build(ctx) {
    let y = 0;
    ROCKS.forEach(({ size }, i) => {
      const at: Vec3 = [0, y + size[1] / 2, 0];
      ctx.part(`boulder_${i}`, translate(rock(ctx, i), at));
      const f = footing(ctx, ctx.rng.fork(`foot-${i}`), size);
      ctx.part(`soil_${i}`, translate(f.soil, at));
      if (f.stones.indices.length > 0) ctx.part(`pebbles_${i}`, translate(f.stones, at));
      if (f.grass.indices.length > 0) ctx.part(`grass_${i}`, translate(f.grass, at));
      y += size[1] + 1;
    });
  },
});

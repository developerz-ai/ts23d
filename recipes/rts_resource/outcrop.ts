// The ground the sunstone broke through: slabs of salt crust over black basalt, split into plates,
// heaved up and tilted outward round a fissure, with the rubble they shed at their feet. Each piece is
// a convex split block (facets.ts): flat fracture faces, worn pale arrises. The salt is on the top
// face of each slab, where it dried; the sides show the rock.

import {
  add,
  dmath,
  hex,
  type Lod,
  type Mesh,
  merge,
  place,
  type Rng,
  scale,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { brokenBlock } from '../_lib/rts/facets.ts';
import { MUD } from '../_lib/rts/finish.ts';
import { ribbonUV } from '../_lib/terrain/ribbon-uv.ts';
import { sliced } from '../_lib/terrain/slice.ts';
import { trueBand } from '../_lib/terrain/strip-inset.ts';
import { crust } from './crust.ts';
import { crusted } from './crust-far.ts';
import { grounded } from './grounded.ts';
import { BASALT_FACE, GRAIN, SALT_CRUST } from './strips.ts';

const BASALT = hex('#46444a');
const BASALT_EDGE = hex('#84807c');
/** The faction's salt (rts_faction/flat.ts), a value down: it lies under crystals that must lead. */
const SALT = hex('#b8ae99');
const SALT_EDGE = hex('#ded6c4');

/**
 * Value of a stone's salted top per LOD. Far stones show more top for their sides: they are darker, so that
 * the rock keeps its mean at the switch.
 */
const FAR_SALT = [1, 0.84, 0.58] as const;
/** What the pits of the basalt take from its colour near by; far it is flat. */
const PITTED = 0.75;
/** The same for a slab, whose far top is a picture of salt and basalt (crust-far.ts). */
const CRUST_FAR = [1, 1.55, 1.2] as const;

const mix = (a: Vec3, b: Vec3, t: number): Vec3 =>
  add(a, scale(sub(b, a), Math.min(1, Math.max(0, t))));

/** Recolour a placed mesh by where it is: damp silt at the foot, dust higher up. */
function weathered(m: Mesh): Mesh {
  const colors = new Float32Array(m.colors);
  for (let i = 0; i < colors.length; i += 3) {
    const z = m.positions[i + 2] ?? 0;
    const c = mix(
      [colors[i] ?? 0, colors[i + 1] ?? 0, colors[i + 2] ?? 0],
      MUD,
      0.75 * (1 - z / 0.35),
    );
    colors.set(z < 0.35 ? c : [colors[i] ?? 0, colors[i + 1] ?? 0, colors[i + 2] ?? 0], i);
  }
  return { ...m, colors };
}

/** The triangles whose first corner's normal passes `test`, and the rest. */
function parted(m: Mesh, test: (n: Vec3) => boolean): readonly [Mesh, Mesh] {
  const [yes, no]: [number[], number[]] = [[], []];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [...m.indices.subarray(t, t + 3)];
    const i = (tri[0] ?? 0) * 3;
    const n: Vec3 = [m.normals[i] ?? 0, m.normals[i + 1] ?? 0, m.normals[i + 2] ?? 0];
    (test(n) ? yes : no).push(...tri);
  }
  return [
    { ...m, indices: Uint32Array.from(yes) },
    { ...m, indices: Uint32Array.from(no) },
  ];
}

/** `m` without the corners that none of its triangles uses. */
function compact(m: Mesh): Mesh {
  const ids = [...new Set(m.indices)];
  const now = new Map(ids.map((v, i) => [v, i]));
  const pick = (a: Float32Array, k: number): Float32Array =>
    Float32Array.from(ids.flatMap((v) => Array.from(a.subarray(v * k, v * k + k))));
  return {
    ...m,
    positions: pick(m.positions, 3),
    normals: pick(m.normals, 3),
    uvs: pick(m.uvs, 2),
    colors: pick(m.colors, 3),
    indices: m.indices.map((v) => now.get(v) ?? 0),
  };
}

/** One split block; `salted` puts salt on the face that was the ground: near by, on a slab, as a layer
 * with a broken edge (crust.ts), else as that face's colour. `heaved`: it stands on edge, so its
 * underside is in sight. */
function block(
  lod: Lod,
  rng: Rng,
  size: Vec3,
  cuts: number,
  salted: boolean,
  heaved = false,
): Mesh {
  const slab = salted && Math.max(...size) > 0.8;
  const layer = lod === 0 && slab;
  const k = rng.range(0.8, 1.2);
  const stone = brokenBlock({
    rng,
    size,
    cuts: lod === 2 ? Math.min(cuts, 2) : cuts,
    rim: lod === 0 && Math.max(...size) > 0.8 ? 0.035 : 0,
    // Mapped below, at the grain of each rock.
    strip: 'plain',
    color: (_, n, onRim) => {
      if (salted && !layer && n[2] > 0.8)
        return onRim
          ? SALT_EDGE
          : scale(SALT, (0.9 + 0.1 * k) * (slab ? CRUST_FAR : FAR_SALT)[lod]);
      return scale(onRim ? BASALT_EDGE : BASALT, lod === 2 ? k * PITTED : k);
    },
    // The underside is in the ground or on the core.
    skip: (f) => !heaved && f.n[2] < -0.9,
  });
  const top = (n: Vec3): boolean => salted && n[2] > 0.8;
  if (lod > 0 && slab) {
    const [salt, sides] = parted(stone, top);
    return merge([
      crusted(compact(salt), rng.fork('salt').int(0, 3)),
      lod === 2
        ? compact(sides)
        : ribbonUV(compact(sides), BASALT_FACE, trueBand(GRAIN), rng.fork('basalt')),
    ]);
  }
  // Far, a texel of grain is finer than a pixel: the flat tones carry it.
  if (lod === 2) return stone;
  const band = trueBand(GRAIN);
  const basalt = (m: Mesh): Mesh => ribbonUV(m, BASALT_FACE, band, rng.fork('basalt'));
  if (layer)
    return merge([
      basalt(stone),
      crust(stone, {
        rng: rng.fork('crust'),
        thick: 0.065,
        snapped: rng.fork('snap').next() < 0.5,
        // Whiter than the far tops, which stand for salt and bare basalt together.
        top: scale(SALT, 1.12 * (0.9 + 0.1 * k)),
        edge: SALT_EDGE,
      }),
    ]);
  // Only the pale crust near by is worth the cuts; a dark side takes the row magnified.
  const [salt, sides] = parted(lod === 0 && salted ? sliced(stone, band, top) : stone, top);
  return merge([ribbonUV(salt, SALT_CRUST, band, rng.fork('salt')), basalt(sides)]);
}

/**
 * Bearings round the fissure (degrees), slab after slab; the wide gaps between them are the cracks the
 * side clusters grow in (`CRACKS`).
 */
const SLABS: readonly number[] = [-12, 78, 118, 178, 262, 306];
/** Where the side clusters come up, between two slabs. */
export const CRACKS: readonly number[] = [33, 148, 220];

/** Width of the far core to the near one's: its corners then end where the cut ones do. */
const FAR_CORE = 0.6;
/** The same for the slabs' breadth: their corners came up through each other. */
const FAR_SLAB = 0.85;

/** The heaved slabs round the fissure and the dark core they lean on. */
export function rock(lod: Lod, rng: Rng, depleted: boolean): Mesh {
  // Far, the core is left with corners the near one has cut off: smaller, or they come up through the slabs.
  const wide = lod === 2 ? FAR_CORE : 1;
  const core = block(lod, rng.fork('core'), [2.3 * wide, 2.0 * wide, 1.5], 8, false);
  // Sunk so far that none of its corners comes up through the salt of the slabs that lean on it.
  const out: Mesh[] = [place(core, { at: [0, 0, depleted ? -0.16 : -0.03], yaw: 0.4 })];
  for (const [i, deg] of SLABS.entries()) {
    const s = rng.fork(`slab_${i}`);
    const a = (deg * Math.PI) / 180;
    const size: Vec3 = [s.range(1.2, 1.55), s.range(1.0, 1.25), s.range(0.36, 0.55)];
    const tilt = s.range(0.42, 0.75);
    const far = s.range(1.2, 1.4);
    out.push(
      // (Far, no split rock closes the cracks between the slabs: one looks in under them.)
      place(
        block(lod, s, [size[0], size[1] * (lod === 2 ? FAR_SLAB : 1), size[2]], 4, true, lod === 2),
        {
          at: [
            dmath.cos(a) * far * 1.1,
            dmath.sin(a) * far * 0.94,
            (dmath.sin(tilt) * size[0]) / 2 - 0.04,
          ],
          yaw: a,
          pitch: tilt,
          roll: s.range(-0.16, 0.16),
        },
      ),
    );
  }
  // Rock split off either side of each crack, close against the crystals' feet, and near by one before
  // them: they stood over an open hollow.
  if (lod < 2)
    for (const [i, deg] of CRACKS.entries())
      for (const side of lod === 0 ? [-1, 1, 0] : [-1, 1]) {
        const s = rng.fork(`lip_${i}_${side}`);
        const a = (deg * Math.PI) / 180 + side * 0.3;
        const d = s.range(1.15, 1.35) + (side === 0 ? 0.35 : 0);
        out.push(
          place(block(lod, s, [s.range(0.55, 0.75), s.range(0.35, 0.5), 0.5], 5, side > 0), {
            at: [
              dmath.cos(a) * d * 1.1,
              dmath.sin(a) * d * 0.94,
              side === 0 ? 0.02 : s.range(0.18, 0.3),
            ],
            yaw: a,
            pitch: s.range(0.3, 0.6),
          }),
        );
      }
  return weathered(grounded(merge(out)));
}

/** Top of the core on a worked node, m: half its height, less what it was cut down (`rock`). */
const PIT_FLOOR = 0.59;

/** Rubble: the talus every heave sheds, plus, on a worked node, what the crew threw out to one side. */
export function rubble(lod: Lod, rng: Rng, depleted: boolean): Mesh {
  const out: Mesh[] = [];
  const throwOut = (
    key: string,
    n: number,
    spot: (r: Rng) => readonly [number, number],
    big: number,
    floor = 0,
  ): void => {
    for (let i = 0; i < n; i++) {
      const s = rng.fork(`${key}_${i}`);
      const [x, y] = spot(s);
      const k = big * s.range(0.45, 1);
      const size: Vec3 = [k, k * s.range(0.6, 0.95), k * s.range(0.45, 0.8)];
      out.push(
        place(block(lod, s, size, 5, i % 3 === 0), {
          // A third of each block is in the ground.
          at: [x, y, floor + size[2] * 0.18],
          yaw: s.range(0, Math.PI * 2),
          pitch: s.range(-0.35, 0.35),
        }),
      );
    }
  };
  const round = (r: Rng): readonly [number, number] => {
    const a = r.range(0, Math.PI * 2);
    const d = r.range(1.85, 2.25);
    return [dmath.cos(a) * d * 1.1, dmath.sin(a) * d * 0.9];
  };
  // Far: a stone or two, each a stone, not one mound standing for all of them.
  throwOut('talus', lod === 0 ? 11 : lod === 1 ? 8 : 2, round, 0.46);
  // What broke off lies in the pit the crystals stood in: a bare floor there was a black hole.
  if (depleted && lod === 0)
    throwOut(
      'pit',
      9,
      (r) => {
        const a = r.range(0, Math.PI * 2);
        const d = r.range(0.35, 0.95);
        return [dmath.cos(a) * d, dmath.sin(a) * d * 0.85];
      },
      0.34,
      PIT_FLOOR,
    );
  if (depleted)
    throwOut(
      'spoil',
      lod === 0 ? 13 : lod === 1 ? 8 : 1,
      (r) => [1.5 + r.range(-0.7, 0.7), -1.75 + r.range(-0.4, 0.4)],
      0.42,
    );
  return weathered(grounded(merge(out)));
}

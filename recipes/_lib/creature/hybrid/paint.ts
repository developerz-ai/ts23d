// Brushes on an imported model's own maps (ADR 016: a textured part takes no `paint` or `finish`,
// so what must change on its skin changes in its maps). They run after the import, on the
// committed Blender output, where the raw mesh is not needed: that file stays on the machine that
// generated it, so the Blender program itself cannot be re-run elsewhere.
//
// Colour is in linear light. Relief is a slope: metres of height per metre along the map's right
// and up. Texels no brush touched keep the file's exact bytes.

import {
  decodePng,
  dmath,
  encodePng,
  type ImportedModel,
  type Mesh,
  type Rgba,
  type TextureSet,
  Ts23dError,
  type Vec3,
} from '@developerz.ai/ts23d';
import { type Box, EVERYWHERE, frameOf, RUN, type Surface, surfaceOf } from './surface.ts';

/** What a brush asks of one texel. All optional. */
export interface Dab {
  /** Multiplies the colour (1 = as it is). */
  readonly shade?: number;
  /** Mixes towards a linear colour by `amount` 0..1. */
  readonly tint?: { readonly to: Vec3; readonly amount: number };
}

const BLACK: Vec3 = [0, 0, 0];
const LINEAR = Float32Array.from({ length: 256 }, (_, v) => dmath.pow(v / 255, 2.2));
export const linear = (v: number): number => LINEAR[v] ?? 0;
const shown = (l: number): number => 255 * dmath.pow(Math.min(1, Math.max(0, l)), 1 / 2.2);
/** The byte of each linear value by the 65 536th it falls in, where one byte holds from end to end;
 *  -1 where two meet: there the power is taken. It costs more than all else a brush does. */
const BYTES = 65_536;
let bytes: Int16Array | undefined;
function byte(l: number): number {
  if (l >= 1) return 255;
  bytes ??= byteTable();
  const known = l >= 0 ? (bytes[Math.floor(l * BYTES)] ?? -1) : -1;
  return known >= 0 ? known : Math.round(shown(l));
}
function byteTable(): Int16Array {
  const out = new Int16Array(BYTES);
  let below = shown(0);
  for (let i = 0; i < BYTES; i++) {
    const above = shown((i + 1) / BYTES);
    // The margin is far above what the power itself may be off by.
    const [low, high] = [Math.round(below - 1e-6), Math.round(above + 1e-6)];
    out[i] = low === high ? low : -1;
    below = above;
  }
  return out;
}

/** '#rrggbb' as linear light. */
export const ink = (hex: string): Vec3 => {
  const c = (at: number) => linear(Number.parseInt(hex.slice(at, at + 2), 16));
  return [c(1), c(3), c(5)];
};

/** A textured body: an import, or the part a finished asset carries. */
export type Painted = Pick<ImportedModel, 'lods' | 'textures'>;

export class Maps {
  readonly albedo: Rgba;
  readonly normal: Rgba;
  readonly orm: Rgba;
  /** Texel positions at the albedo's size, and at the relief and roughness maps' size. */
  readonly skin: Surface;
  readonly coarse: Surface;
  readonly #set: TextureSet;

  constructor(model: Painted) {
    const [mesh, set] = [model.lods[0], model.textures];
    if (!mesh || !set?.normal || !set.orm)
      throw new Ts23dError('T3D_TEXTURE_INVALID', {
        cause: 'the model body has no mesh, or lacks a normal or ORM map to mend',
        fix: "keep `maps: ['albedo', 'normal', 'ao']` in the Blender bake step",
      });
    this.#set = set;
    [this.albedo, this.normal, this.orm] = [set.albedo, set.normal, set.orm].map(own) as [
      Rgba,
      Rgba,
      Rgba,
    ];
    const { width, height } = this.normal;
    for (const [name, map, size] of [
      ['albedo', this.albedo, this.albedo.width],
      ['normal', this.normal, width],
      ['ORM', this.orm, width],
    ] as const)
      if (map.width !== size || map.height !== size)
        throw new Ts23dError('T3D_TEXTURE_INVALID', {
          cause: `the model body's ${name} map is ${map.width} × ${map.height}; its normal map is ${width} × ${height}`,
          fix: 'bake square maps, normal and ORM at one size (`size` in the Blender bake step)',
        });
    this.skin = surfaceOf(mesh, this.albedo.width);
    this.coarse = width === this.skin.size ? this.skin : surfaceOf(mesh, width);
  }

  colour(o: number): Vec3 {
    const d = this.albedo.data;
    return [linear(d[o * 4] ?? 0), linear(d[o * 4 + 1] ?? 0), linear(d[o * 4 + 2] ?? 0)];
  }

  setColour(o: number, c: Vec3): void {
    const { data } = this.albedo;
    data[o * 4] = byte(c[0]);
    data[o * 4 + 1] = byte(c[1]);
    data[o * 4 + 2] = byte(c[2]);
  }

  slope(o: number): readonly [number, number] {
    const { data } = this.normal;
    const n = (k: number) => ((data[o * 4 + k] ?? 0) / 255) * 2 - 1;
    const z = Math.max(n(2), 0.05);
    return [-n(0) / z, -n(1) / z];
  }

  setSlope(o: number, u: number, v: number): void {
    const l = Math.sqrt(u * u + v * v + 1);
    const { data } = this.normal;
    const coded = (c: number) => Math.round((c * 0.5 + 0.5) * 255);
    data[o * 4] = coded(-u / l);
    data[o * 4 + 1] = coded(-v / l);
    data[o * 4 + 2] = coded(1 / l);
  }

  // Each brush below may be told a box that holds all it paints: it then visits nothing outside.

  /** Colour, asked by where a texel lies. */
  dab(brush: (p: Vec3) => Dab | null, within?: Box): void {
    const { data } = this.albedo;
    const paint = (texels: readonly number[], p: Vec3): void => {
      const asked = brush(p);
      if (!asked) return;
      const { shade = 1, tint } = asked;
      if (shade === 1 && !tint) return;
      const m = tint?.amount ?? 0;
      const to = tint?.to ?? BLACK;
      const mixed = (i: number, c: number): number =>
        byte((linear(data[i] ?? 0) * (1 - m) + c * m) * shade);
      for (const o of texels) {
        data[o * 4] = mixed(o * 4, to[0]);
        data[o * 4 + 1] = mixed(o * 4 + 1, to[1]);
        data[o * 4 + 2] = mixed(o * 4 + 2, to[2]);
      }
    };
    eachPlace(this.skin, paint, within);
  }

  /** Keeps this much of the baked relief (1 = all). */
  flatten(keep: (p: Vec3) => number, within?: Box): void {
    const press = (texels: readonly number[], p: Vec3): void => {
      const k = keep(p);
      if (k === 1) return;
      for (const o of texels) {
        const [u, v] = this.slope(o);
        this.setSlope(o, u * k, v * k);
      }
    };
    eachPlace(this.coarse, press, within);
  }

  /** Raise a height field (metres, a function of position) where `where` holds. */
  emboss(
    where: (p: Vec3) => number,
    height: (p: Vec3) => number,
    step: number,
    within?: Box,
  ): void {
    const raise = (texels: readonly number[], p: Vec3): void => {
      const m = where(p);
      if (m <= 0) return;
      const [right, up] = frameOf(this.coarse, texels[0] ?? 0);
      const rise = (d: Vec3) => (height(along(p, d, step)) - height(along(p, d, -step))) / step / 2;
      const [toRight, toUp] = [m * rise(right), m * rise(up)];
      for (const o of texels) {
        const [u, v] = this.slope(o);
        this.setSlope(o, u + toRight, v + toUp);
      }
    };
    eachPlace(this.coarse, raise, within);
  }

  /** The mended maps as PNGs. */
  textures(): TextureSet {
    const png = (i: Rgba) => encodePng(i.width, i.height, i.data);
    const [albedo, normal, orm] = [png(this.albedo), png(this.normal), png(this.orm)];
    return { ...this.#set, albedo, normal, orm };
  }
}

const done = new WeakMap<ImportedModel, ImportedModel>();

/** The model with its maps mended (its three LODs share one set) and, with `reshape`, its
 *  meshes; done once per import. Texels are placed on the mesh as it was generated. */
export function mended(
  model: ImportedModel,
  mend: (maps: Maps) => void,
  reshape: (mesh: Mesh) => Mesh = (mesh) => mesh,
): ImportedModel {
  const before = done.get(model);
  if (before) return before;
  const maps = new Maps(model);
  mend(maps);
  const after = { ...model, textures: maps.textures(), lods: model.lods.map(reshape) };
  done.set(model, after);
  return after;
}

const own = (png: Uint8Array): Rgba => decodePng(png);

const along = (p: Vec3, d: Vec3, s: number): Vec3 => [
  p[0] + d[0] * s,
  p[1] + d[1] * s,
  p[2] + d[2] * s,
];

/** Every texel in the box, in the map's order, with its place. */
export function each(
  s: Surface,
  visit: (o: number, p: Vec3) => void,
  within: Box = EVERYWHERE,
): void {
  const { at, runs } = s;
  const [x0, y0, z0] = within.lo;
  const [x1, y1, z1] = within.hi;
  for (let r = 0; r * 6 < runs.length; r++) {
    // An empty run spans from Infinity down to -Infinity: it meets no box.
    const apart =
      (runs[r * 6] ?? 0) > x1 ||
      (runs[r * 6 + 1] ?? 0) > y1 ||
      (runs[r * 6 + 2] ?? 0) > z1 ||
      (runs[r * 6 + 3] ?? 0) < x0 ||
      (runs[r * 6 + 4] ?? 0) < y0 ||
      (runs[r * 6 + 5] ?? 0) < z0;
    if (apart) continue;
    for (let o = r * RUN; o < (r + 1) * RUN; o++) {
      // Off the islands a place is NaN, which no box holds.
      const x = at[o * 3] ?? NaN;
      const y = at[o * 3 + 1] ?? NaN;
      const z = at[o * 3 + 2] ?? NaN;
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && z >= z0 && z <= z1) visit(o, [x, y, z]);
    }
  }
}

/** Every place in the box once, with all the texels that show it: a brush answers by where a texel
 *  lies, so the padding round an island, near half of a map, need not ask again. */
export function eachPlace(
  s: Surface,
  visit: (texels: readonly number[], p: Vec3) => void,
  within?: Box,
): void {
  const texels: number[] = [];
  each(
    s,
    (o, p) => {
      if (s.root[o] !== o) return;
      texels.length = 0;
      for (let t = o; t >= 0; t = s.next[t] ?? -1) texels.push(t);
      visit(texels, p);
    },
    within,
  );
}

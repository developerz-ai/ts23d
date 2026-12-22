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
import { frameOf, point, type Surface, surfaceOf } from './surface.ts';

/** What a brush asks of one texel. All optional. */
export interface Dab {
  /** Multiplies the colour (1 = as it is). */
  readonly shade?: number;
  /** Mixes towards a linear colour by `amount` 0..1. */
  readonly tint?: { readonly to: Vec3; readonly amount: number };
  /** Keeps this much of the baked relief (1 = all). */
  readonly keepRelief?: number;
}

const LINEAR = Float32Array.from({ length: 256 }, (_, v) => dmath.pow(v / 255, 2.2));
export const linear = (v: number): number => LINEAR[v] ?? 0;
const byte = (l: number): number =>
  Math.round(255 * dmath.pow(Math.min(1, Math.max(0, l)), 1 / 2.2));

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
    this.skin = surfaceOf(mesh, this.albedo.width);
    this.coarse = surfaceOf(mesh, this.normal.width);
  }

  colour(o: number): Vec3 {
    const d = this.albedo.data;
    return [linear(d[o * 4] ?? 0), linear(d[o * 4 + 1] ?? 0), linear(d[o * 4 + 2] ?? 0)];
  }

  setColour(o: number, c: Vec3): void {
    for (let k = 0; k < 3; k++) this.albedo.data[o * 4 + k] = byte(c[k] ?? 0);
  }

  slope(o: number): readonly [number, number] {
    const n = (k: number) => ((this.normal.data[o * 4 + k] ?? 0) / 255) * 2 - 1;
    const z = Math.max(n(2), 0.05);
    return [-n(0) / z, -n(1) / z];
  }

  setSlope(o: number, u: number, v: number): void {
    const l = Math.sqrt(u * u + v * v + 1);
    for (const [k, c] of [-u / l, -v / l, 1 / l].entries())
      this.normal.data[o * 4 + k] = Math.round((c * 0.5 + 0.5) * 255);
  }

  /** Colour, and how much relief stays, asked per texel by where it lies. */
  dab(brush: (p: Vec3) => Dab | null): void {
    each(this.skin, (o, p) => {
      const { shade = 1, tint } = brush(p) ?? {};
      if (shade === 1 && !tint) return;
      const c = this.colour(o);
      const m = tint?.amount ?? 0;
      const mix = (k: 0 | 1 | 2) => (c[k] * (1 - m) + (tint?.to[k] ?? 0) * m) * shade;
      this.setColour(o, [mix(0), mix(1), mix(2)]);
    });
    each(this.coarse, (o, p) => {
      const { keepRelief = 1 } = brush(p) ?? {};
      if (keepRelief === 1) return;
      const [u, v] = this.slope(o);
      this.setSlope(o, u * keepRelief, v * keepRelief);
    });
  }

  /** Raise a height field (metres, a function of position) where `where` holds. */
  emboss(where: (p: Vec3) => number, height: (p: Vec3) => number, step: number): void {
    each(this.coarse, (o, p) => {
      const m = where(p);
      if (m <= 0) return;
      const [right, up] = frameOf(this.coarse, o);
      const rise = (d: Vec3) => (height(along(p, d, step)) - height(along(p, d, -step))) / step / 2;
      const [u, v] = this.slope(o);
      this.setSlope(o, u + m * rise(right), v + m * rise(up));
    });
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

export function each(s: Surface, visit: (o: number, p: Vec3) => void): void {
  for (let o = 0; o < s.tri.length; o++) if (s.tri[o] !== -1) visit(o, point(s, o));
}

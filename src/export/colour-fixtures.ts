// What colour a GLB shows, as an engine works it out: base colour texture × COLOR_0 × factor, from the
// file alone, at any mip level of its sheet. For tests; not exported.

import { dmath, type Mesh, srgbToLinear, type Vec3 } from '../core/index.ts';
import {
  decodePng,
  NATURAL,
  type PaintedSheet,
  type StripId,
  type UvRect,
} from '../material/index.ts';
import { type GlbDoc, readAccessor, readGlb } from '../neural/index.ts';
import { box } from '../primitives/index.ts';
import type { Json } from './bin-writer.ts';
import { records } from './container.ts';

/** Linear RGB, three floats a texel. */
export interface Level {
  readonly size: number;
  readonly rgb: Float32Array;
}

const BYTE = Array.from(
  { length: 256 },
  (_, b) => srgbToLinear(`#${b.toString(16).padStart(2, '0').repeat(3)}`)[0],
);

/** sRGB steps, 0 to 255 and between, of a linear value. */
export const steps = (l: number): number =>
  255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * dmath.pow(l, 1 / 2.4) - 0.055);

/** The mip chain an engine makes of an sRGB texture: each texel the mean of four, in linear light. */
export function mipsOf(size: number, rgba: Uint8Array): Level[] {
  const rgb = new Float32Array(size * size * 3);
  for (let i = 0, o = 0; i < rgba.length; i += 4)
    for (let c = 0; c < 3; c++) rgb[o++] = BYTE[rgba[i + c] ?? 0] ?? 0;
  const out: Level[] = [{ size, rgb }];
  for (let top = out[0]; top && top.size > 1; top = out.at(-1)) {
    const n = top.size / 2;
    const { size: wide, rgb: from } = top;
    const half = new Float32Array(n * n * 3);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        for (let c = 0; c < 3; c++) {
          const at = (dx: number, dy: number): number =>
            from[((y * 2 + dy) * wide + x * 2 + dx) * 3 + c] ?? 0;
          half[(y * n + x) * 3 + c] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
        }
    out.push({ size: n, rgb: half });
  }
  return out;
}

/** The texel of a level that (u, v) falls on. */
export function texelAt({ size, rgb }: Level, u: number, v: number): Vec3 {
  const x = Math.min(size - 1, Math.floor((u - Math.floor(u)) * size));
  const y = Math.min(size - 1, Math.max(0, Math.floor(v * size)));
  const i = (y * size + x) * 3;
  return [rgb[i] ?? 0, rgb[i + 1] ?? 0, rgb[i + 2] ?? 0];
}

export const times = (a: Vec3, b: Vec3): Vec3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];

/** One triangle of a file: its middle, where that lies on the sheet, and COLOR_0 × factor there. */
export interface Shown {
  readonly at: Vec3;
  readonly uv: readonly [number, number];
  readonly colour: Vec3;
  readonly material: string;
}

/** Every triangle of `glb` in its meshes' own frames; `variant`: the livery to show. */
export function shownBy(glb: Uint8Array, variant?: string): Shown[] {
  const doc: GlbDoc = readGlb(glb);
  const materials = records(doc.json['materials']);
  const liveries = (doc.json['extensions'] as Json | undefined)?.['KHR_materials_variants'] as
    | { variants: { name: string }[] }
    | undefined;
  const livery = liveries?.variants.findIndex((v) => v.name === variant) ?? -1;
  return records(doc.json['meshes']).flatMap((mesh) =>
    records(mesh['primitives']).flatMap((p) => {
      const attributes = p['attributes'] as Record<string, number>;
      const read = (name: string) => readAccessor(doc, attributes[name] ?? -1);
      const [at, uv, col] = [read('POSITION'), read('TEXCOORD_0'), read('COLOR_0')];
      const corners = readAccessor(doc, p['indices'] as number).data;
      const mappings = (
        (p['extensions'] as Json | undefined)?.['KHR_materials_variants'] as
          | { mappings: { material: number; variants: number[] }[] }
          | undefined
      )?.mappings;
      const own = mappings?.find((m) => m.variants.includes(livery))?.material;
      const material = materials[own ?? (p['material'] as number)];
      const factor = ((material?.['pbrMetallicRoughness'] as Json | undefined)?.[
        'baseColorFactor'
      ] ?? [1, 1, 1]) as Vec3;
      const mean = (a: { data: ArrayLike<number>; width: number }, t: number, k: number): number =>
        [0, 1, 2].reduce((s, c) => s + (a.data[(corners[t + c] ?? 0) * a.width + k] ?? 0), 0) / 3;
      return Array.from({ length: corners.length / 3 }, (_, i): Shown => {
        const three = (a: { data: ArrayLike<number>; width: number }): Vec3 => [
          mean(a, i * 3, 0),
          mean(a, i * 3, 1),
          mean(a, i * 3, 2),
        ];
        return {
          at: three(at),
          uv: [mean(uv, i * 3, 0), mean(uv, i * 3, 1)],
          colour: times(three(col), factor),
          material: String(material?.['name']),
        };
      });
    }),
  );
}

/** The mips of the albedo a file carries. */
export function sheetIn(glb: Uint8Array): Level[] {
  const { json, bin } = readGlb(glb);
  const image = records(json['images'])[0];
  const view = records(json['bufferViews'])[image?.['bufferView'] as number];
  const from = (view?.['byteOffset'] as number | undefined) ?? 0;
  const png = decodePng(
    (bin ?? new Uint8Array()).slice(from, from + (view?.['byteLength'] as number)),
  );
  return mipsOf(png.width, png.data);
}

/** The painted sheet, as the renderers read it. */
export const paintedLevel = ({ size, albedo }: PaintedSheet): Level =>
  mipsOf(size, albedo)[0] ?? { size: 0, rgb: new Float32Array() };

/** A card at height `z` whose UVs fill `r`. */
export function card(r: UvRect, z: number, color: Vec3 = NATURAL): Mesh {
  const at = [0, 0, z, 1, 0, z, 1, 1, z, 0, 1, z];
  return {
    positions: new Float32Array(at),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array([r.u0, r.v0, r.u1, r.v0, r.u1, r.v1, r.u0, r.v1]),
    colors: new Float32Array([...color, ...color, ...color, ...color]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  };
}
/** A slab at height `z` that shows `strip` on every side. */
export const slab = (z: number, strip: StripId, color: Vec3 = NATURAL): Mesh =>
  box({ size: [1, 1, 0.1], at: [0, 0, z], color, strip });

/** The height a triangle of `card` or `slab` was put at, in whole metres. */
export const layerOf = (t: Shown): number => Math.round(t.at[2] - 0.01);

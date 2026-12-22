// A per-asset LOD0 texture set as a GLB layer — the AI finish (`ts23d_finish`) or the hero bake
// (`ts23d_hero`, ADR 012): takes a GLB written by exportLodGlb (LOD0 = the asset whose finishable
// parts carry atlas UVs) and adds ONE material with the layer's own textures (albedo sRGB, ORM,
// tangent-space normal when the primitives have tangents). Only LOD0 primitives on the plain trim
// material switch to it; LOD1/2, glass, cutout, painted (liveries), named finishes and glow keep
// theirs. Nodes, geometry accessors, animations, physics and audio are untouched; provenance goes
// to `extras.ts23d.<key>` (`finish` / `hero`). Byte-deterministic.

import { isTs23dError, Ts23dError } from '../core/index.ts';
import { readGlb } from '../neural/index.ts';
import type { Json } from './bin-writer.ts';
import { concat, packGlb, records } from './container.ts';

export interface FinishLayer {
  /** PNG bytes. */
  readonly albedo: Uint8Array;
  readonly orm: Uint8Array;
  readonly normal?: Uint8Array;
  /** Model, prompt, seed, cache key, licence… (JSON-safe). */
  readonly provenance: Readonly<Record<string, unknown>>;
  /** Material name (default `ts23d_finish`) and `extras.ts23d` key (default `finish`). */
  readonly material?: string;
  readonly key?: string;
}

export const FINISH_MATERIAL = 'ts23d_finish';
export const HERO_MATERIAL = 'ts23d_hero';

const LINEAR = 9729;
const LINEAR_MIPMAP_LINEAR = 9987;
const CLAMP_TO_EDGE = 33071;

const invalid = (cause: string): never => {
  throw new Ts23dError('T3D_FINISH_INVALID', {
    cause,
    fix: 'pass exportLodGlb([finished.asset, lod1, lod2]).glb: LOD0 must be the finished asset with opaque trim parts',
  });
};

/**
 * Split a GLB into its JSON and BIN chunks. Anything else throws T3D_FINISH_INVALID, this layer's
 * code, with what the reader found and its fix.
 */
export function readGlbChunks(glb: Uint8Array): { json: Json; bin: Uint8Array } {
  try {
    const { json, bin } = readGlb(glb);
    return { json, bin: bin ?? new Uint8Array() };
  } catch (e) {
    if (!isTs23dError(e)) throw e;
    const cause = e.message.slice(e.code.length + 2);
    throw new Ts23dError('T3D_FINISH_INVALID', { cause, fix: e.fix });
  }
}

/** Mesh indices reachable from the scene's root nodes (LOD0; MSFT_lod alternates sit outside). */
function lod0Meshes(json: Json): Set<number> {
  const nodes = records(json['nodes']);
  const scene = records(json['scenes'])[0];
  const ids = (v: unknown): number[] => (Array.isArray(v) ? (v as number[]) : []);
  const stack = [...ids(scene?.['nodes'])];
  const meshes = new Set<number>();
  const seen = new Set<number>();
  while (stack.length) {
    const id = stack.pop() ?? 0;
    const n = nodes[id];
    if (!n || seen.has(id)) continue; // a node listed as its own ancestor must not loop
    seen.add(id);
    if (typeof n['mesh'] === 'number') meshes.add(n['mesh']);
    stack.push(...ids(n['children']));
  }
  return meshes;
}

export function withFinishLayer(glb: Uint8Array, layer: FinishLayer): Uint8Array {
  const { json, bin } = readGlbChunks(glb);
  const materials = records(json['materials']);
  const trim = materials.findIndex((m) => m['name'] === 'ts23d_trim');
  if (trim < 0) invalid('the GLB has no ts23d_trim material');
  const meshes = records(json['meshes']);
  const prims = [...lod0Meshes(json)]
    .sort((a, b) => a - b)
    .flatMap((m) => records(meshes[m]?.['primitives']))
    .filter((p) => p['material'] === trim);
  if (prims.length === 0) invalid('no LOD0 primitive uses the trim material');
  const tangents = prims.every(
    (p) => (p['attributes'] as Json | undefined)?.['TANGENT'] !== undefined,
  );
  const images = records(json['images']);
  const textures = records(json['textures']);
  const samplers = records(json['samplers']);
  const views = records(json['bufferViews']);
  const sampler = samplers.length;
  samplers.push({
    magFilter: LINEAR,
    minFilter: LINEAR_MIPMAP_LINEAR,
    wrapS: CLAMP_TO_EDGE,
    wrapT: CLAMP_TO_EDGE,
  });
  const maps: [string, Uint8Array][] = [
    ['albedo', layer.albedo],
    ['orm', layer.orm],
    ...(tangents && layer.normal ? [['normal', layer.normal] as [string, Uint8Array]] : []),
  ];
  let body = bin;
  const index: Record<string, number> = {};
  for (const [name, png] of maps) {
    const offset = body.byteLength + ((4 - (body.byteLength % 4)) % 4);
    body = concat(concat(body, new Uint8Array(offset - body.byteLength)), png);
    views.push({ buffer: 0, byteOffset: offset, byteLength: png.byteLength });
    images.push({
      name: `${layer.key ?? 'finish'}_${name}`,
      bufferView: views.length - 1,
      mimeType: 'image/png',
    });
    textures.push({ sampler, source: images.length - 1 });
    index[name] = textures.length - 1;
  }
  body = concat(body, new Uint8Array((4 - (body.byteLength % 4)) % 4));
  materials.push({
    name: layer.material ?? FINISH_MATERIAL,
    pbrMetallicRoughness: {
      baseColorTexture: { index: index['albedo'] },
      metallicRoughnessTexture: { index: index['orm'] },
      metallicFactor: 1,
      roughnessFactor: 1,
    },
    occlusionTexture: { index: index['orm'] },
    ...(index['normal'] !== undefined ? { normalTexture: { index: index['normal'] } } : {}),
  });
  for (const p of prims) p['material'] = materials.length - 1;
  const extras = (json['extras'] as Json | undefined) ?? {};
  const ts = (extras['ts23d'] as Json | undefined) ?? {};
  const out: Json = {
    ...json,
    extras: { ...extras, ts23d: { ...ts, [layer.key ?? 'finish']: layer.provenance } },
    materials,
    images,
    textures,
    samplers,
    bufferViews: views,
    buffers: [{ byteLength: body.byteLength }],
  };
  return packGlb(out, body);
}

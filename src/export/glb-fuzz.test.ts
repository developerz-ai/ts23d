// Damaged GLBs: whatever a file holds, reading or re-materialing it ends in a result or a coded
// Ts23dError, never a TypeError, a RangeError or an endless walk. Mutations are seeded, so a
// failure repeats.

import { describe, expect, it } from 'bun:test';
import { compile, createRng, isTs23dError, type Rng } from '../core/index.ts';
import type { Json } from './bin-writer.ts';
import { packGlb } from './container.ts';
import { readGlbChunks, withFinishLayer } from './finish-glb.ts';
import { exportLodGlb, toGlb } from './glb.ts';
import { withOwnTextures } from './own-textures.ts';
import { arm } from './skin-fixtures.ts';

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
const layer = { albedo: png, orm: png, provenance: {} };
const lods = ([0, 1, 2] as const).map((lod) => compile(arm(), { lod }));
const file = exportLodGlb(lods, { animations: true }).glb;
const single = toGlb(compile(arm([]), { lod: 2 }), { keepParts: true });

const VALUES: readonly unknown[] = [
  null,
  -1,
  0,
  1,
  0.5,
  4294967296,
  1e300,
  '',
  'x',
  true,
  [],
  {},
  [null],
  [{}],
  [-1],
  [1e9],
];

const textLength = (glb: Uint8Array): number =>
  new DataView(glb.buffer, glb.byteOffset).getUint32(12, true);

/** `glb` with its JSON chunk replaced by `text`, as another program could have written it. */
function withText(glb: Uint8Array, text: string): Uint8Array {
  const json = new TextEncoder().encode(text.padEnd(Math.ceil(text.length / 4) * 4));
  const tail = glb.subarray(20 + textLength(glb));
  const out = new Uint8Array(20 + json.length + tail.length);
  out.set(glb.subarray(0, 20));
  out.set(json, 20);
  out.set(tail, 20 + json.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(8, out.length, true);
  dv.setUint32(12, json.length, true);
  return out;
}

/** Bytes overwritten, the file cut short, or JSON values replaced or removed at any depth. */
function damaged(glb: Uint8Array, rng: Rng): Uint8Array {
  const kind = rng.int(0, 3);
  if (kind === 0) return glb.slice(0, rng.int(0, glb.length - 1));
  if (kind === 1) {
    const out = glb.slice();
    for (let k = rng.int(1, 6); k > 0; k--)
      out[rng.int(0, rng.next() < 0.5 ? 40 : out.length - 1)] = rng.int(0, 255);
    return out;
  }
  const { json, bin } = readGlbChunks(glb);
  for (let k = rng.int(1, 3); k > 0; k--) {
    let at: Json = json;
    for (let depth = 0; depth < 12; depth++) {
      const keys = Object.keys(at);
      if (keys.length === 0) break;
      const key = rng.pick(keys);
      const next = at[key];
      if (typeof next === 'object' && next !== null && rng.next() < 0.85) {
        at = next as Json;
        continue;
      }
      if (rng.next() < 0.2) delete at[key];
      else at[key] = structuredClone(rng.pick(VALUES));
      break;
    }
  }
  return packGlb(json, bin);
}

describe('damaged GLBs', () => {
  it('names each kind of damage with a code', () => {
    const cut = file.slice(0, 100);
    const version1 = file.slice();
    version1[4] = 1;
    const longJson = file.slice();
    new DataView(longJson.buffer).setUint32(12, 0xffffffff, true);
    const badJson = file.slice();
    badJson[20] = 0x5b;
    for (const [glb, says] of [
      [new Uint8Array(4), 'too short'],
      [new Uint8Array(64), 'magic'],
      [cut, 'header says'],
      [version1, 'version 1'],
      [longJson, 'JSON chunk'],
      [badJson, 'does not parse'],
    ] as const)
      expect(() => readGlbChunks(glb)).toThrow(new RegExp(`^T3D_FINISH_INVALID: .*${says}`));
  });

  it('refuses JSON nested past any use with a code, not a full call stack', () => {
    const nested = (levels: number): Uint8Array => {
      const { json, bin } = readGlbChunks(single);
      const flat = packGlb({ ...json, extras: { deep: 'HERE' } }, bin);
      const text = new TextDecoder().decode(flat.subarray(20, 20 + textLength(flat)));
      const deep = `${'{"a":'.repeat(levels)}1${'}'.repeat(levels)}`;
      return withText(flat, text.trimEnd().replace('"HERE"', deep));
    };
    const own = [{ part: 'body', albedo: png, normal: png }];
    for (const use of [
      (glb: Uint8Array) => withFinishLayer(glb, layer),
      (glb: Uint8Array) => withOwnTextures(glb, own),
    ]) {
      expect(use(nested(200)).length).toBeGreaterThan(0);
      for (const levels of [600, 100_000])
        expect(() => use(nested(levels))).toThrow(/T3D_RECIPE_INVALID.*nested more than 512/);
    }
  });

  it('walks a node that is its own ancestor once', () => {
    const { json, bin } = readGlbChunks(file);
    const nodes = json['nodes'] as Json[];
    for (const n of nodes.slice(1)) n['children'] = [0, ...((n['children'] as number[]) ?? [])];
    const { json: out } = readGlbChunks(withFinishLayer(packGlb(json, bin), layer));
    expect((out['materials'] as Json[]).at(-1)?.['name']).toBe('ts23d_finish');
  });

  it('ends 600 random mutations in a result or a coded error', () => {
    const rng = createRng(20);
    const own = [{ part: 'body', albedo: png, normal: png }];
    const uses: readonly (readonly [Uint8Array, (glb: Uint8Array) => unknown])[] = [
      [file, readGlbChunks],
      [file, (glb) => withFinishLayer(glb, layer)],
      [single, (glb) => withOwnTextures(glb, own)],
    ];
    const raw: string[] = [];
    let coded = 0;
    for (let i = 0; i < 600; i++) {
      const [glb, use] = rng.pick(uses);
      try {
        use(damaged(glb, rng));
      } catch (e) {
        if (isTs23dError(e)) coded++;
        else raw.push(String(e));
      }
    }
    expect(raw).toEqual([]);
    expect(coded).toBeGreaterThan(100);
  });
});

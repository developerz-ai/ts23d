// `keepParts` keeps every part's own node: its children must sit in the world where the recipe put
// them (also under a skinned part, whose node stands outside the asset frame), and a `UCX_` hull
// must name the mesh of a part it was built from (in the merged export too).

import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  compile,
  defineAsset,
  type Part,
  place,
  type Quat,
  quatRotate,
  type Vec3,
} from '../core/index.ts';
import { box } from '../primitives/index.ts';
import type { Json } from './bin-writer.ts';
import { readGlbChunks } from './finish-glb.ts';
import { type GlbOptions, toGlb } from './glb.ts';
import { arm } from './skin-fixtures.ts';

interface Node extends Json {
  readonly name: string;
  readonly mesh?: number;
  readonly children?: readonly number[];
  readonly translation?: Vec3;
  readonly rotation?: Quat;
}

/** Where the exported node `name` puts its local point `at`, in the file's own (Y-up) world. */
function worldPoint(nodes: readonly Node[], name: string, at: Vec3): number[] {
  let p = at;
  for (let id = nodes.findIndex((n) => n.name === name); id >= 0; ) {
    const n = nodes[id];
    const [x, y, z] = quatRotate(n?.rotation ?? [0, 0, 0, 1], p);
    const [dx, dy, dz] = n?.translation ?? [0, 0, 0];
    p = [x + dx, y + dy, z + dz];
    const below = id;
    id = nodes.findIndex((q) => q.children?.includes(below));
  }
  return p.map((v) => Math.round(v * 1e5) / 1e5 + 0);
}
/** The same for a point of the recipe's frame: glTF is Y up, +Z front. */
const yUp = ([x, y, z]: Vec3): number[] => [y, z, x];

const nodesOf = (asset: CompiledAsset, o: GlbOptions = {}): Node[] =>
  readGlbChunks(toGlb(asset, { keepParts: true, ...o })).json['nodes'] as Node[];

const cube = box({ size: [0.2, 0.2, 0.2], color: [1, 1, 1] });

describe('keepParts: children of a skinned part', () => {
  const still = { mesh: cube, yaw: 0, parent: 'body', motion: null } as const;
  const withParts = (extra: readonly Part[], body: Partial<Part> = {}): CompiledAsset => {
    const a = compile(arm());
    return {
      ...a,
      parts: a.parts.flatMap((p) => (p.name === 'body' ? [{ ...p, ...body }, ...extra] : [p])),
    };
  };

  it('sit where the recipe puts them, at any depth', () => {
    const nodes = nodesOf(
      withParts([
        { ...still, name: 'wart', at: [0.3, 0.1, 0.56] },
        { ...still, name: 'hair', at: [0, 0, 0.1], parent: 'wart' },
      ]),
    );
    expect(worldPoint(nodes, 'wart', [0, 0, 0])).toEqual(yUp([0.3, 0.1, 0.56]));
    expect(worldPoint(nodes, 'wart', [0.1, 0, 0])).toEqual(yUp([0.4, 0.1, 0.56]));
    expect(worldPoint(nodes, 'hair', [0, 0, 0])).toEqual(yUp([0.3, 0.1, 0.66]));
  });

  it('sit there too when the skinned part is moved and turned', () => {
    const mesh = compile(arm()).parts.find((p) => p.name === 'body')?.mesh;
    if (!mesh) throw new Error('the arm has a body');
    const nodes = nodesOf(
      withParts([{ ...still, name: 'wart', at: [0.1, 0, 0.06] }], {
        mesh: place(mesh, { at: [-0.2, 0, -0.5] }),
        at: [0.2, 0, 0.5],
        yaw: Math.PI / 2,
      }),
    );
    expect(worldPoint(nodes, 'wart', [0, 0, 0])).toEqual(yUp([0.2, 0.1, 0.56]));
    expect(worldPoint(nodes, 'wart', [0.1, 0, 0])).toEqual(yUp([0.2, 0.2, 0.56]));
  });
});

const hullsOf = (nodes: readonly Node[]): string[] =>
  nodes
    .map((n) => n.name)
    .filter((n) => n.startsWith('UCX_'))
    .sort();

describe('Unreal hulls name the mesh they were built from', () => {
  const yard = defineAsset({
    name: 'yard',
    kind: 'prop',
    budget: { triangles: [999, 999, 999] },
    build(ctx) {
      ctx.part('fan', cube, {
        at: [0, 0, 2],
        motion: { kind: 'spin', axis: [0, 0, 1], rps: 1 },
      });
      ctx.part('bed', box({ size: [2, 1, 0.4], color: [1, 1, 1] }));
      ctx.part('hook', cube, { at: [1.1, 0, 0], collider: 'box' });
      ctx.group('turret', { at: [0, 0, 0.4] });
      ctx.part('gun', cube, {
        parent: 'turret',
        at: [1, 0, 0],
        motion: { kind: 'sway', axis: [0, 1, 0], degrees: 5, hz: 1 },
      });
      ctx.part('shell', cube, { parent: 'turret' });
    },
  });

  it('with keepParts: a part, never the first mesh of the tree', () => {
    const nodes = nodesOf(compile(yard), { physics: { conventions: ['unreal'] } });
    expect(hullsOf(nodes)).toEqual([
      'UCX_bed_00',
      'UCX_fan_00',
      'UCX_gun_00',
      'UCX_hook_00',
      'UCX_shell_00',
    ]);
  });

  it('merged: a face whose morphs a clip keys keeps its own node, and its hull that name', () => {
    const smile = { name: 'smile', positions: new Float32Array(cube.positions.length).fill(0.01) };
    const toy = defineAsset({
      name: 'toy',
      kind: 'prop',
      budget: { triangles: [999, 999, 999] },
      clips: [
        {
          name: 'grin',
          seconds: 1,
          loop: true,
          tracks: [
            {
              part: 'face',
              path: 'weights',
              times: new Float32Array([0, 1]),
              values: new Float32Array([0, 1]),
            },
          ],
        },
      ],
      build(ctx) {
        ctx.part('fan', cube, {
          at: [0, 0, 2],
          motion: { kind: 'spin', axis: [0, 0, 1], rps: 1 },
        });
        ctx.part('face', { ...cube, morphs: [smile] });
      },
    });
    const nodes = nodesOf(compile(toy), {
      keepParts: false,
      physics: { conventions: ['unreal'] },
    });
    expect(hullsOf(nodes)).toEqual(['UCX_face_00', 'UCX_fan_00']);
  });
});

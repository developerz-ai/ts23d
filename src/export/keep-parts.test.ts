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

/**
 * Each Unreal hull with the parts drawn by the mesh it names: Unreal pairs `UCX_<mesh>_NN` with
 * `meshes[].name`, so a hull that names none imports as a visible mesh.
 */
function hullsOf(asset: CompiledAsset, keepParts: boolean): Record<string, string[]> {
  const o = { keepParts, physics: { conventions: ['unreal'] } } as const;
  const json = readGlbChunks(toGlb(asset, o)).json;
  const nodes = json['nodes'] as Node[];
  const meshes = json['meshes'] as { readonly name: string }[];
  const drawn = nodes.filter((n) => n.mesh !== undefined && !n.name.startsWith('UCX_'));
  return Object.fromEntries(
    nodes
      .filter((n) => n.name.startsWith('UCX_'))
      .map((hull) => [
        hull.name,
        drawn
          .filter((n) => meshes[n.mesh ?? -1]?.name === hull.name.slice(4, -3))
          .map((n) => n.name),
      ]),
  );
}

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
      ctx.part('mast', cube, { at: [-0.8, 0, 1] });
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

  it('with keepParts: one for each part, also for static parts that share a collider', () => {
    expect(hullsOf(compile(yard), true)).toEqual({
      UCX_bed_00: ['bed'],
      UCX_mast_00: ['mast'],
      UCX_fan_00: ['fan'],
      UCX_shell_00: ['shell'],
      UCX_gun_00: ['gun'],
      UCX_hook_00: ['hook'],
    });
  });

  it('with keepParts: a hull covers its own part, not the other one', () => {
    const o = { keepParts: true, physics: { conventions: ['unreal'] } } as const;
    const json = readGlbChunks(toGlb(compile(yard), o)).json;
    const nodes = json['nodes'] as Node[];
    const accessors = json['accessors'] as { min?: number[]; max?: number[] }[];
    const meshes = json['meshes'] as { primitives: { attributes: { POSITION: number } }[] }[];
    const span = (name: string) => {
      const mesh = meshes[nodes.find((n) => n.name === name)?.mesh ?? -1];
      const { min, max } = accessors[mesh?.primitives[0]?.attributes.POSITION ?? -1] ?? {};
      return [min, max].map((v) => v?.map((x) => Math.round(x * 1e4) / 1e4 + 0));
    };
    expect(span('UCX_bed_00')).toEqual([
      [-1, -0.5, 0],
      [1, 0.5, 0.4],
    ]);
    expect(span('UCX_mast_00')).toEqual([
      [-0.9, -0.1, 1],
      [-0.7, 0.1, 1.2],
    ]);
  });

  it('merged: one mesh, one hull for what merged into it', () => {
    expect(hullsOf(compile(yard), false)).toEqual({
      UCX_body_00: ['body'],
      UCX_body_01: ['body'],
      UCX_fan_00: ['fan'],
      UCX_turret_00: ['turret'],
      UCX_gun_00: ['gun'],
    });
  });

  it('merged: a face whose morphs a clip keys keeps its own node, and its hull that name', () => {
    const smile = { name: 'smile', positions: new Float32Array(cube.positions.length).fill(0.01) };
    const times = new Float32Array([0, 1]);
    const toy = defineAsset({
      name: 'toy',
      kind: 'prop',
      budget: { triangles: [999, 999, 999] },
      clips: [
        {
          name: 'grin',
          seconds: 1,
          loop: true,
          tracks: [{ part: 'face', path: 'weights', times, values: times }],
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
    expect(hullsOf(compile(toy), false)).toEqual({ UCX_face_00: ['face'], UCX_fan_00: ['fan'] });
  });

  it('merged: a part named like a generated layer names the mesh it went into', () => {
    const car = defineAsset({
      name: 'car',
      kind: 'prop',
      budget: { triangles: [999, 999, 999] },
      build(ctx) {
        ctx.part('body_glass', cube, { collider: 'box' });
        ctx.part('hood', cube, { at: [0, 1, 0] });
        ctx.part('pane', cube, { at: [1, 0, 0], surface: 'glass', collider: 'none' });
      },
    });
    expect(hullsOf(compile(car), false)).toEqual({ UCX_body_00: ['body'], UCX_body_01: ['body'] });
  });
});

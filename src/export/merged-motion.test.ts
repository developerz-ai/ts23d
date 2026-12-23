// What moves in the merged GLB moves where the recipe says. Merging hangs a pivot whose static
// parent goes away on the next pivot up, or on a joint, so its keys are read in another frame.
// World points sampled from the file's own nodes and keys against the recipe's part tree (`pointAt`,
// which poses parts for `assertFollows`), for every kind of motion and clip key.

import { describe, expect, it } from 'bun:test';
import {
  type BakedMotion,
  type Clip,
  type CompiledAsset,
  compile,
  defineAsset,
  type Part,
  type Quat,
  quatFromAxisAngle,
  quatRotate,
  RUN_CLIP,
  rotateZ,
  type Vec3,
  worldTransforms,
} from '../core/index.ts';
import { type GlbDoc, readAccessor, readGlb } from '../neural/index.ts';
import { box } from '../primitives/index.ts';
import { pointAt } from '../testing/index.ts';
import { toGlb, toLodGlb } from './glb.ts';
import type { GlbOptions } from './glb-options.ts';
import { arm } from './skin-fixtures.ts';

interface Node {
  readonly name: string;
  readonly children?: readonly number[];
  readonly translation?: Vec3;
  readonly rotation?: Quat;
  readonly extras?: { readonly ts23d?: { readonly emitter?: { readonly dir?: Vec3 } } };
}
interface Animation {
  readonly name: string;
  readonly samplers: readonly { readonly input: number; readonly output: number }[];
  readonly channels: readonly {
    readonly sampler: number;
    readonly target: {
      readonly node: number;
      readonly path: 'translation' | 'rotation' | 'weights';
    };
  }[];
}

const NONE: Quat = [0, 0, 0, 1];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** The file's nodes, posed at key `k` of `clip` (at rest without one). */
function posed(doc: GlbDoc, clip?: string, k = 0): { nodes: Node[]; time: number } {
  const nodes = (doc.json['nodes'] as Node[]).map((n) => ({ ...n }));
  const animation = (doc.json['animations'] as Animation[] | undefined)?.find(
    (a) => a.name === clip,
  );
  let time = 0;
  for (const c of animation?.channels ?? []) {
    const s = animation?.samplers[c.sampler];
    const width = c.target.path === 'rotation' ? 4 : 3;
    time = readAccessor(doc, s?.input ?? -1).data[k] ?? NaN;
    const key = readAccessor(doc, s?.output ?? -1).data.slice(k * width, (k + 1) * width);
    Object.assign(nodes[c.target.node] ?? {}, { [c.target.path]: [...key] });
  }
  return { nodes, time };
}

/** `p` of node `name` in the asset's own (Z-up) frame; a direction with `far` false. */
function carried(nodes: readonly Node[], name: string, p: Vec3, far = true): Vec3 {
  let id = nodes.findIndex((n) => n.name === name);
  let out = p;
  // Node 0 is the LOD root, whose turn is only glTF's Y-up.
  while (id > 0) {
    const n = nodes[id];
    out = quatRotate(n?.rotation ?? NONE, out);
    if (far) out = add(out, n?.translation ?? [0, 0, 0]);
    const below = id;
    id = nodes.findIndex((q) => q.children?.includes(below));
  }
  return out;
}

const near = (got: Vec3, want: Vec3): void => {
  for (const k of [0, 1, 2] as const) expect(got[k]).toBeCloseTo(want[k], 5);
};

const cube = box({ size: [0.2, 0.2, 0.2], color: [1, 1, 1] });
const PROBES: readonly Vec3[] = [
  [0, 0, 0],
  [0.1, 0.2, 0.3],
];
const turn = quatFromAxisAngle([0.6, 0, 0.8], 0.7);
const by: Vec3 = [1, 0.25, -0.5];
const track = (part: string, path: 'translation' | 'rotation', key: readonly number[]) => ({
  part,
  path,
  times: new Float32Array([0, 1]),
  values: new Float32Array([...(path === 'rotation' ? NONE : [0, 0, 0]), ...key]),
});
const clip = (...tracks: readonly ReturnType<typeof track>[]): Clip => ({
  name: 'lift',
  seconds: 1,
  loop: false,
  tracks,
});
const slide = track('slider', 'translation', by);
const tilt = track('slider', 'rotation', turn);

const SMOKE = { kind: 'smoke', rate: 5, life: 1, size: [0.1, 0.3] } as const;

/** A yawed group, a yawed static post that merges away, and under it a pivot with its own yaw. */
const rig = (extra: { clips?: readonly Clip[]; motion?: BakedMotion } = {}): CompiledAsset =>
  compile(
    defineAsset({
      name: 'rig',
      kind: 'prop',
      budget: { triangles: [999, 999, 999] },
      ...(extra.clips ? { clips: extra.clips } : {}),
      build(ctx) {
        ctx.group('mount', { at: [1, 2, 0], yaw: 0.4 });
        ctx.part('post', cube, { parent: 'mount', at: [0.3, 0, 0.5], yaw: Math.PI / 2 });
        ctx.group('slider', {
          parent: 'post',
          at: [0.5, 0.1, 0.2],
          // A part takes a yaw or a motion, not both.
          ...(extra.motion ? { motion: extra.motion } : { yaw: 0.3 }),
        });
        ctx.part('knob', cube, { parent: 'slider' });
        ctx.group('tip', { parent: 'slider', at: [0.4, 0, 0] });
        ctx.part('tip_ball', cube, { parent: 'tip' });
        ctx.emitter('steam', { ...SMOKE, parent: 'post', at: [0, 0, 0.3], dir: [1, 0, 0] });
      },
    }),
  );

/** A point of `tip` with `slider` moved `d` in its parent's frame and turned `q` in its own. */
function lifted(asset: CompiledAsset, p: Vec3, d: Vec3, q: Quat): Vec3 {
  const parts = new Map(asset.parts.map((x) => [x.name, x]));
  const [slider, tip] = [parts.get('slider'), parts.get('tip')];
  if (!slider || !tip) throw new Error('the rig has a slider and its tip');
  parts.set('slider', { ...slider, at: add(slider.at, d) });
  return pointAt(parts, 'slider', quatRotate(q, add(rotateZ(p, tip.yaw), tip.at)), 0);
}

const FILES: readonly [string, GlbOptions][] = [
  ['merged', {}],
  ['keepParts', { keepParts: true }],
];
for (const [label, o] of FILES)
  describe(`${label}: a pivot under a yawed static part`, () => {
    for (const [does, lift, d, q] of [
      ['shifts', clip(slide), by, NONE],
      ['turns', clip(tilt), [0, 0, 0], turn],
      ['shifts and turns', clip(slide, tilt), by, turn],
    ] as const)
      it(`${does} as a clip says, with what hangs on it`, () => {
        const asset = rig({ clips: [lift] });
        const { nodes } = posed(readGlb(toGlb(asset, { animations: true, ...o })), 'lift', 1);
        for (const p of PROBES) near(carried(nodes, 'tip', p), lifted(asset, p, d, q));
      });

    const motions: readonly BakedMotion[] = [
      { kind: 'spin', axis: [1, 0, 0], rps: 0.5 },
      { kind: 'sway', axis: [1, 0, 0], degrees: 30, hz: 0.5 },
      { kind: 'slide', offset: [1, 0, 0.2], hz: 0.5 },
      { kind: 'orbit', axis: [1, 0, 0], arm: [0, 0.3, 0], hz: 0.5 },
    ];
    for (const motion of motions)
      it(`moves by its own ${motion.kind}`, () => {
        const asset = rig({ motion });
        const parts = new Map(asset.parts.map((p) => [p.name, p]));
        const doc = readGlb(toGlb(asset, { animations: true, ...o }));
        for (const k of [0, 3, 7, 13]) {
          const { nodes, time } = posed(doc, RUN_CLIP, k);
          for (const p of PROBES)
            near(carried(nodes, 'slider', p), pointAt(parts, 'slider', p, time));
        }
      });

    it('blows its particles the way the recipe points them', () => {
      const asset = rig();
      const { nodes } = posed(readGlb(toGlb(asset, o)));
      const dir = nodes.find((n) => n.name === 'steam')?.extras?.ts23d?.emitter?.dir;
      const yaw = worldTransforms(asset.parts).get('post')?.yaw ?? 0;
      near(carried(nodes, 'steam', dir ?? [0, 0, 0], false), rotateZ([1, 0, 0], yaw));
    });
  });

it('a part whose morphs are keyed too turns about its own origin, not its pivot', () => {
  const smile = { name: 'smile', positions: new Float32Array(cube.positions.length).fill(0.01) };
  const weights = { ...slide, path: 'weights' as const, values: new Float32Array([0, 1]) };
  const asset = compile(
    defineAsset({
      name: 'puppet',
      kind: 'prop',
      budget: { triangles: [999, 999, 999] },
      clips: [{ ...clip(slide, tilt), tracks: [weights, slide, tilt] }],
      build(ctx) {
        ctx.part('post', cube, { at: [0.3, 0, 0.5], yaw: Math.PI / 2 });
        ctx.part(
          'slider',
          { ...cube, morphs: [smile] },
          { parent: 'post', at: [1, 0, 0], yaw: 0.3 },
        );
        ctx.group('tip', { parent: 'slider', at: [0.4, 0, 0] });
        ctx.part('tip_ball', cube, { parent: 'tip' });
      },
    }),
  );
  const doc = readGlb(toGlb(asset, { animations: true }));
  const { nodes } = posed(doc, 'lift', 1);
  for (const p of PROBES) near(carried(nodes, 'tip', p), lifted(asset, p, by, turn));
  const film = (doc.json['animations'] as Animation[]).find((a) => a.name === 'lift');
  const slider = nodes.findIndex((n) => n.name === 'slider');
  const smiles = film?.channels.find((c) => c.target.path === 'weights');
  expect(smiles?.target.node).toBe(slider);
  const keys = film?.samplers[smiles?.sampler ?? -1];
  expect([...readAccessor(doc, keys?.output ?? -1).data]).toEqual([0, 1]);
});

it('each LOD keys from its own parent, though the pivot rests at one place in both', () => {
  const def = defineAsset({
    name: 'lods',
    kind: 'prop',
    budget: { triangles: [999, 999, 999] },
    clips: [clip(slide)],
    build(ctx) {
      ctx.part('post', cube, { yaw: ctx.lod === 0 ? Math.PI / 2 : 0 });
      ctx.group('slider', { parent: 'post' });
      ctx.part('knob', cube, { parent: 'slider' });
    },
  });
  const lods = ([0, 1, 2] as const).map((lod) => compile(def, { lod }));
  const { nodes } = posed(readGlb(toLodGlb(lods, { animations: true })), 'lift', 1);
  const [first, ...far] = nodes.filter((n) => n.name === 'slider').map((n) => n.translation);
  near(first ?? [0, 0, 0], rotateZ(by, Math.PI / 2));
  expect(far).toHaveLength(2);
  for (const t of far) near(t ?? [0, 0, 0], by);
});

describe('a clip key on a part next to a skeleton', () => {
  it('stays with a skinned parent that keepParts lifts to the root', () => {
    const a = compile(arm([]));
    const slider: Part = {
      name: 'slider',
      mesh: null,
      at: [0.1, 0, 0.6],
      parent: 'body',
      yaw: 0,
      motion: null,
    };
    const parts = a.parts.flatMap((p): Part[] =>
      p.name === 'body' ? [{ ...p, yaw: Math.PI / 2 }, slider] : [p],
    );
    const moving = { ...a, parts, clips: [clip(slide)] };
    const doc = readGlb(toGlb(moving, { animations: true, keepParts: true }));
    const moved = new Map(parts.map((p) => [p.name, p]));
    moved.set('slider', { ...slider, at: add(slider.at, by) });
    near(
      carried(posed(doc, 'lift', 1).nodes, 'slider', [0, 0, 0]),
      pointAt(moved, 'slider', [0, 0, 0], 0),
    );
  });

  it('is an offset in the frame of its parent also when it rides a bone', () => {
    const wave: Clip = { ...clip(track('hand', 'translation', by)), name: 'reach' };
    const a = compile(arm([wave]));
    const mount: Part = {
      name: 'mount',
      mesh: null,
      at: [0.8, 0, 0.5],
      parent: null,
      yaw: Math.PI / 2,
      motion: null,
    };
    const parts = a.parts.flatMap((p): Part[] =>
      p.name === 'hand' ? [mount, { ...p, at: [0.2, 0, 0], parent: 'mount' }] : [p],
    );
    const { nodes } = posed(readGlb(toGlb({ ...a, parts }, { animations: true })), 'reach', 1);
    const moved = new Map(parts.map((p) => [p.name, p]));
    moved.set('hand', { ...(moved.get('hand') ?? mount), at: add([0.2, 0, 0], by) });
    near(carried(nodes, 'hand', [0, 0, 0]), pointAt(moved, 'hand', [0, 0, 0], 0));
  });
});

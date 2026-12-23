// Every default gate, made to fail once: its findings carry a `T3D_*` code and a fix (errors.md
// "Finding codes"). A gate added to DEFAULT_GATES without a row here fails the coverage test.

import { describe, expect, it } from 'bun:test';
import {
  type Asset,
  type CompiledAsset,
  compile,
  defineAsset,
  encodePng,
  merge,
  type Vec3,
} from '../core/index.ts';
import { skinWeights, weightBonesOf } from '../passes/index.ts';
import { box, cylinder } from '../primitives/index.ts';
import { duplicateTriangles, stripCrossing, unitNormals, uvRange } from './attributes.ts';
import { backs } from './backs.ts';
import { cad } from './cad.ts';
import { withCad } from './cad-fixtures.ts';
import { chainCross } from './chain-cross.ts';
import { radial, rigged, swimmer, swing } from './chain-fixtures.ts';
import { checkSelectors } from './check-selectors.ts';
import { clashes } from './clash.ts';
import { clipOffsets } from './clip-offsets.ts';
import { connections } from './connections.ts';
import { connectionsFar } from './connections-far.ts';
import { deform } from './deform.ts';
import { build, c, cabinet, cube, flip, swapped, thrown, wrist } from './finding-fixtures.ts';
import { floatingParts } from './floating.ts';
import { gait } from './gait.ts';
import { gaps } from './gaps.ts';
import {
  DEFAULT_GATES,
  emptyAsset,
  partNames,
  proportions,
  recipeChecks,
  triangleBudget,
} from './gates.ts';
import { insideOut } from './inside-out.ts';
import { joints } from './joints.ts';
import { DEFAULT_LOD_GATES, lodTriangles } from './lods.ts';
import { mass } from './mass.ts';
import { measures } from './measures.ts';
import { model } from './model.ts';
import { arm, rig, smooth, walk } from './motion-fixtures.ts';
import { hiddenParts } from './occlusion.ts';
import {
  degenerateTriangles,
  meshArrays,
  nonFinite,
  normalsMatchWinding,
  vertexColors,
} from './sanity.ts';
import { skin } from './skin.ts';
import { spinCentre } from './spin-centre.ts';
import { strayVertices } from './stray.ts';
import { swim } from './swim.ts';
import { treads } from './treads.ts';
import type { Finding, Gate } from './types.ts';
import { weatherGate } from './weather.ts';

/** One failing compiled asset per default gate. */
const FAILING: ReadonlyArray<readonly [Gate, () => CompiledAsset]> = [
  [triangleBudget, () => build([['body', cube]], { budget: { triangles: [1, 1, 1] } })],
  [
    floatingParts,
    () =>
      build([
        ['base', cube],
        ['ghost', cube, { at: [0, 0, 5] }],
      ]),
  ],
  [
    connections,
    () =>
      build([
        [
          'hull',
          merge([
            box({ size: [1, 1, 0.5], color: c }),
            box({ size: [0.1, 0.1, 0.1], at: [0, 0, 0.7], color: c }),
          ]),
        ],
      ]),
  ],
  [gaps, cabinet],
  [
    clashes,
    () =>
      build([
        [
          'wheel',
          cylinder({ radius: 0.5, length: 0.2, segments: 32, axis: 'y', color: c }),
          { at: [0, 0, 0.5], motion: { kind: 'spin', axis: [0, 1, 0], rps: 1 } },
        ],
        ['fender', box({ size: [1.2, 0.3, 0.05], at: [0, 0, 0.9], color: c })],
      ]),
  ],
  [treads, () => build([['track_l', cube]])],
  [
    partNames,
    () => {
      // Core refuses the name at compile time now; the gate still guards hand-built assets.
      const a = build([['good_name', cube]]);
      return { ...a, parts: a.parts.map((p) => ({ ...p, name: 'BadName' })) };
    },
  ],
  [proportions, () => build([['body', cube]], { real: { length: 2, width: 1, height: 1 } })],
  [
    measures,
    () =>
      build([['body', cube]], {
        real: {
          length: 1,
          width: 1,
          height: 1,
          measures: [{ label: 'width', axis: 'y', value: 2, parts: ['body'] }],
        },
      }),
  ],
  [joints, wrist],
  [
    mass,
    () =>
      build([['body', box({ size: [1, 1, 1], color: c, strip: 'iron_cast' })]], {
        real: { length: 1, width: 1, height: 1, mass: 1000 },
      }),
  ],
  [
    recipeChecks,
    () => build([['body', cube]], { checks: [() => [{ message: 'no', fix: 'yes' }]] }),
  ],
  [nonFinite, thrown(Number.NaN)],
  [strayVertices, thrown(1e5)],
  [vertexColors, () => build([['body', { ...cube, colors: cube.colors.map(() => 1.4) }]])],
  [
    hiddenParts,
    () =>
      build([
        ['outer', cube],
        ['inner', box({ size: [0.3, 0.3, 0.3], at: [0, 0, 0.3], color: c })],
      ]),
  ],
  [normalsMatchWinding, () => build([['body', flip(cube)]])],
  [insideOut, () => swapped({ ...flip(cube), normals: cube.normals.map((v) => -v) })],
  [backs, () => build([['body', flip(cube)]])],
  [duplicateTriangles, () => build([['body', merge([cube, cube])]])],
  [
    degenerateTriangles,
    () =>
      build([['body', { ...cube, indices: new Uint32Array([...cube.indices, 0, 0, 1, 2, 2, 3]) }]]),
  ],
  [unitNormals, () => swapped({ ...cube, normals: cube.normals.map((v) => v * 2) })],
  [uvRange, () => swapped({ ...cube, uvs: cube.uvs.map((v) => v + 7) })],
  [stripCrossing, () => swapped({ ...cube, uvs: cube.uvs.map((v) => v * 9) })],
  [
    spinCentre,
    () =>
      build([
        [
          'wheel',
          cylinder({
            radius: 0.5,
            length: 0.2,
            segments: 32,
            axis: 'y',
            at: [0.03, 0, 0],
            color: c,
          }),
          { at: [0, 0, 0.5], motion: { kind: 'spin', axis: [0, 1, 0], rps: 1 } },
        ],
      ]),
  ],
  [
    weatherGate,
    () => ({
      ...build([['body', cube]]),
      weather: [
        {
          target: 'body',
          effect: 'dust',
          where: 'up-facing',
          lod: 0,
          amount: 0.3,
          actual: 0.1,
          area: 1,
          tolerance: 0.02,
          misplaced: 0,
        },
      ],
    }),
  ],
  [
    skin,
    () =>
      compile(
        defineAsset({
          name: 'spare_bone',
          kind: 'creature',
          budget: { triangles: [9999, 9999, 9999] },
          build(ctx) {
            ctx.bone('root', { head: [0, 0, 0.5], tail: [1, 0, 0.5] });
            ctx.bone('spare', { parent: 'root', head: [5, 0, 0.5], tail: [6, 0, 0.5] });
            const only = weightBonesOf([{ name: 'root', head: [0, 0, 0.5], tail: [1, 0, 0.5] }]);
            ctx.part('body', skinWeights(cube, only, { blend: 0.1 }));
          },
        }),
      ),
  ],
  [deform, () => arm(150, smooth)],
  [gait, () => rig(walk(0.3))],
  [swim, () => swimmer({ stride: 0.3 })],
  [chainCross, () => rigged(radial(2, 5).bones, [swing('arm_0_0', [0, 0, 1], 180)])],
  [
    model,
    () =>
      compile(
        defineAsset({
          name: 'blank_albedo',
          kind: 'creature',
          budget: { triangles: [99, 99, 99], textureSets: { count: 1, size: 1024 } },
          build(ctx) {
            const albedo = encodePng(4, 4, new Uint8Array(64).fill(128));
            ctx.part('body_fur', cube, { textures: { name: 'body', albedo } });
          },
        }),
      ),
  ],
  [cad, () => withCad(build([['flange', { ...cube, indices: cube.indices.slice(3) }]]))],
  [emptyAsset, () => build([])],
  [meshArrays, () => swapped({ ...cube, normals: cube.normals.slice(0, 3) })],
];

const CODE = /^T3D_[A-Z_]+$/;
const wellFormed = (found: readonly Finding[]): void => {
  expect(found.length).toBeGreaterThan(0);
  for (const f of found) {
    expect(f.code).toMatch(CODE);
    expect(f.fix.length).toBeGreaterThan(0);
  }
};

describe('finding codes', () => {
  it('cover every default gate', () => {
    const tested = new Set(FAILING.map(([g]) => g));
    expect(DEFAULT_GATES.filter((g) => !tested.has(g)).map((g) => g.name)).toEqual([]);
  });

  for (const [gate, fixture] of FAILING)
    it(`${gate.name}: every finding has a T3D code and a fix`, () => wellFormed(gate(fixture())));

  it('lifts the T3D code a message already carries', () => {
    expect(joints(wrist())[0]?.code).toMatch(/^T3D_JOINT_/);
    expect(connections(FAILING[2]?.[1]() ?? build([]))[0]?.code).toMatch(/^T3D_CONNECT_/);
    expect(floatingParts(FAILING[1]?.[1]() ?? build([]))[0]?.code).toBe('T3D_QA_FLOATING_PARTS');
  });

  it('lod gates: lod-triangles, check selectors', () => {
    expect(DEFAULT_LOD_GATES).toEqual([lodTriangles, checkSelectors, connectionsFar]);
    const growing: Asset = defineAsset({
      name: 'growing',
      kind: 'prop',
      budget: { triangles: [9999, 9999, 9999] },
      build: (ctx) => {
        const segments = [8, 32, 8][ctx.lod] ?? 8;
        ctx.part('body', cylinder({ radius: 0.5, length: 1, segments, color: c }));
      },
    });
    wellFormed(lodTriangles([0, 1, 2].map((lod) => compile(growing, { lod: lod as 0 | 1 | 2 }))));
    const parting: Asset = defineAsset({
      name: 'parting',
      kind: 'prop',
      budget: { triangles: [99, 99, 99] },
      build: (ctx) => {
        const at: Vec3 = [0, 0, ctx.lod === 0 ? 1 : 1.1];
        ctx.part('body', merge([cube, box({ size: [1, 1, 1], at, color: c })]));
      },
    });
    const at: Vec3 = [0, 0, 2];
    const keys = {
      path: 'translation' as const,
      times: Float32Array.of(0),
      values: Float32Array.from(at),
    };
    const clip = { name: 'idle', seconds: 1, loop: true };
    const track = { part: 'body', ...keys } as const;
    // Advice, not a gate: printed, and no build fails on it.
    wellFormed(
      clipOffsets([build([['body', cube, { at }]], { clips: [{ ...clip, tracks: [track] }] })]),
    );
    wellFormed(connectionsFar([0, 1].map((lod) => compile(parting, { lod: lod as 0 | 1 }))));
  });
});

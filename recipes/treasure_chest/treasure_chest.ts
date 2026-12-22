// Iron-bound oak chest of the 15th century after DS606, Halberstadt cathedral treasury, 0.93 × 0.48 ×
// 0.50 m (dossier: README.md). `treasure_chest` is closed and opens with its baked `open` clip;
// `treasure_chest_open` is the same chest standing open. Lid, hasps, rings and till lid are nodes.

import {
  type BuildContext,
  bakeAo,
  defineFamily,
  grime,
  type Mesh,
  merge,
  place,
  touches,
  translate,
  type Vec3,
} from '@developerz.ai/ts23d';
import { boxWood, till, tillLid } from './box.ts';
import { boxIron, ring } from './cage.ts';
import { lidIron, lidWood } from './lid.ts';
import { hasp, lockHasp, lockPlate } from './lock.ts';
import { chestClips, OPEN_DEG, restOpen } from './open-clip.ts';
import { BODY, HASP, HASPS, HINGE, LOCK_HASP, RING, seedOf } from './plan.ts';

const RECORD = 'https://st.museum-digital.de/object/126875';
const RAD = Math.PI / 180;

/** Shade what the iron and the walls keep from the light; the renderer's own AO adds to it. */
const shaded = (mesh: Mesh, by: Mesh, lod: number, ground: boolean): Mesh =>
  lod === 0 ? bakeAo(mesh, { samples: 20, radius: 0.12, strength: 0.55, ground }, by) : mesh;

function build(ctx: BuildContext, p: { readonly open: boolean }): void {
  const { lod, rng } = ctx;
  // The box and its cage.
  const wood = merge([boxWood(lod), till(lod)]);
  const cage = boxIron(rng.fork('cage'), lod);
  const plate = lockPlate(rng.fork('plate'), lod);
  const box = merge([wood, cage, plate]);
  const settle = (m: Mesh): Mesh => grime(shaded(m, box, lod, true), { ground: 0.05 });
  ctx.part('box', settle(wood));
  ctx.part('straps', settle(cage));
  ctx.part('lock_plate', settle(plate));

  // The lid turns about the hinge line; open, the same meshes are turned before they are added.
  const back: Vec3 = [-HINGE[0], -HINGE[1], -HINGE[2]];
  const lift = (m: Mesh): Mesh => (p.open ? place(m, { pitch: -OPEN_DEG * RAD }) : m);
  const plank = translate(lidWood(lod), back);
  const iron = translate(lidIron(rng.fork('lid'), lod), back);
  const lid = merge([plank, iron]);
  ctx.group('lid', { at: HINGE });
  ctx.part('lid_plank', lift(shaded(plank, lid, lod, false)), { parent: 'lid' });
  ctx.part('lid_straps', lift(shaded(iron, lid, lod, false)), { parent: 'lid' });
  const knuckle = (y: number): Vec3 => {
    const [x, z] = [HASP.x - HINGE[0], HASP.z - HINGE[2]];
    const m = place(
      { ...plank, positions: new Float32Array([x, y, z]) },
      { pitch: -OPEN_DEG * RAD },
    );
    return p.open ? [m.positions[0] ?? 0, y, m.positions[2] ?? 0] : [x, y, z];
  };
  /** A pivot of its own: the clips and the engine turn it. */
  const pivot = (name: string, mesh: Mesh | null, at: Vec3, parent?: string): void => {
    ctx.group(name, { at, ...(parent ? { parent } : {}) });
    if (mesh) ctx.part(`${name}_iron`, mesh, { parent: name });
  };
  const hang = (name: string, y: number, mesh: Mesh): void => {
    const turned = p.open ? place(mesh, { pitch: -(OPEN_DEG * RAD + restOpen(name)) }) : mesh;
    pivot(name, turned, knuckle(y), 'lid');
  };
  for (const h of HASPS)
    hang(h.name, h.y, hasp({ staple: h.staple, tail: h.tail, seed: seedOf(rng, h.name), lod }));
  hang(LOCK_HASP.name, LOCK_HASP.y, lockHasp(seedOf(rng, LOCK_HASP.name), lod));

  // Rings lean on the end walls; the till keeps its own lid.
  for (const s of [1, -1] as const)
    RING.x.forEach((x, i) => {
      const lean = place(ring(rng.fork(`ring_${s}_${i}`).range(0, 3), lod), { roll: s * 0.06 });
      const out = BODY.width / 2 + 0.0112;
      pivot(`ring_${s > 0 ? 'l' : 'r'}_${i}`, lean, [x, s * out, RING.z + 0.0028]);
    });
  // Too small to draw far away, but the node stays: engines bind it by name.
  const small = tillLid(lod);
  ctx.group('till_lid', { at: small.at });
  if (lod < 2) ctx.part('till_lid_board', small.mesh, { parent: 'till_lid' });

  ctx.socket('loot', { kind: 'spawn', at: [-0.005, 0.08, 0.04], dir: [0, 0, 1] });
  ctx.socket('interact', { kind: 'interact', at: [0.26, 0, 0.32] });
  for (const h of HASPS)
    ctx.socket(h.name.replace('hasp', 'padlock'), {
      kind: 'attach',
      at: [BODY.front + 0.019, h.y, h.staple],
      data: { shackle: 0.008 },
    });
  for (const s of [1, -1])
    ctx.socket(`carry_${s > 0 ? 'l' : 'r'}`, {
      kind: 'attach',
      at: [-0.005, s * (BODY.width / 2 + 0.02), RING.z - 0.06],
      dir: [0, s, 0],
    });
}

const chest = defineFamily({
  kind: 'prop',
  tags: ['chest', 'treasure', 'medieval', 'oak', 'iron', 'openable'],
  sources: [
    RECORD,
    'https://thomasguild.blogspot.com/2026/03/armoires-and-chests-from-halberstadt.html',
  ],
  budget: { triangles: [42000, 6500, 720], draws: 12 },
  license: 'MIT',
  defaults: { open: false },
  build,
});

export const treasure_chest = chest.variant({
  name: 'treasure_chest',
  description:
    'iron-bound oak chest of the 15th century with a domed lid, hasps, lock and a painted inside; opens',
  real: {
    length: 0.48,
    width: 0.93,
    height: 0.5,
    measures: [
      {
        label: 'height',
        axis: 'z',
        value: 0.5,
        parts: ['box', 'straps', 'lid_plank', 'lid_straps'],
        source: RECORD,
      },
      { label: 'width over the lid', axis: 'y', value: 0.93, parts: ['lid_plank'], source: RECORD },
      {
        label: 'depth over the lid',
        axis: 'x',
        value: 0.48,
        parts: ['lid_plank', 'lid_straps'],
        source: RECORD,
      },
      {
        label: 'width of the box',
        axis: 'y',
        value: 0.895,
        parts: ['box'],
        source: 'front photo, lid = 0.93',
      },
      {
        label: 'lock plate width',
        axis: 'y',
        value: 0.146,
        parts: ['lock_plate'],
        source: 'open photo',
      },
      {
        label: 'lock plate height',
        axis: 'z',
        value: 0.125,
        parts: ['lock_plate'],
        source: 'open photo',
      },
    ],
  },
  checks: [touches('box', 'lid_plank', 0.002), touches('lid_straps', 'lid_plank', 0.003)],
  clips: chestClips(),
  hero: { azDeg: -32, elDeg: 24, fovDeg: 26 },
});

export const treasure_chest_open = chest.variant({
  name: 'treasure_chest_open',
  description: 'the same chest standing open: painted lid, till, bare oak inside',
  params: { open: true },
  hero: { azDeg: -28, elDeg: 30, fovDeg: 26 },
});

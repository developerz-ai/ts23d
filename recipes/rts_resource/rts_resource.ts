// Sunstone deposit — the resource node of the Saltmarch kit (ORIGINAL design, see README.md and
// ../rts_faction/README.md): amber crystals that have burst up through the salt flat, lifting its
// crust into tilted slabs round a fissure (outcrop.ts), in four clusters rooted in the cracks
// (crystals.ts). `rts_resource_depleted` is the same seeded ground harvested: the crystals snapped and
// sheared to splintered stubs, spoil thrown out on the side the crew worked from. Neutral rock, but a
// team claim stake (pennant on the `team` slot) says who mines it.

import {
  type BuildContext,
  bakeAo,
  cylinder,
  defineFamily,
  dmath,
  lathe,
  type Mesh,
  merge,
  place,
  prism,
  type Vec3,
} from '@developerz.ai/ts23d';
import {
  BRASS,
  chevronPlan,
  IRON,
  SEG,
  SUNSTONE,
  TEAM,
  TEAM_PAINT,
  TEAM_VARIANTS,
  tube,
} from '../_lib/rts/style.ts';
import { type Cluster, cluster, crystal } from './crystals.ts';
import { grounded } from './grounded.ts';
import { CRACKS, rock, rubble } from './outcrop.ts';

/** A side cluster in the crack at bearing `deg`, leaning out of it. */
const inCrack = (deg: number, n: number, h: number): Cluster => {
  const [c, s] = [dmath.cos((deg * Math.PI) / 180), dmath.sin((deg * Math.PI) / 180)];
  return { at: [c * 1.02, s * 0.88, 0.36], lean: [c * 0.62, s * 0.62, 0.9], n, h };
};
/** The clusters: the leader from the fissure, three from the cracks between slabs. */
const CLUSTERS: readonly Cluster[] = [
  { at: [0.05, -0.05, 0.62], lean: [0.1, -0.08, 1], n: 6, h: 2.95 },
  ...CRACKS.map((deg, i): Cluster => {
    const c = inCrack(deg, [4, 3, 4][i] ?? 3, [1.8, 1.5, 1.7][i] ?? 1.5);
    // The one in front stands lower between its rocks.
    return i === 0 ? { ...c, at: [c.at[0], c.at[1], c.at[2] - 0.12], needles: false } : c;
  }),
];

/** Contact shade: the cracks, the crystals' roots, the slabs' undersides. */
const SHADE = { samples: 20, radius: 0.7, strength: 0.7 } as const;

function node(ctx: BuildContext, depleted: boolean): void {
  const lod = ctx.lod;
  const rng = ctx.rng.fork('node');
  const grown: Mesh[] = CLUSTERS.map((c, i) => {
    ctx.socket(`mine_point_${i}`, {
      kind: 'interact',
      at: c.at,
      dir: c.lean,
      data: { resource: 'sunstone' },
    });
    const state = depleted ? (i === 0 ? 'broken' : 'stub') : 'whole';
    // Far, no split rock hides the feet in the cracks: they stand further in and lower, behind the slabs.
    // The leader keeps its thick companion there, and the cluster before it one crystal.
    const seat: Cluster =
      lod < 2
        ? c
        : i === 0
          ? { ...c, n: 3 }
          : {
              ...c,
              n: i === CRACKS.length ? 1 : 2,
              at: [c.at[0] * 0.36, c.at[1] * 0.36, c.at[2]],
            };
    return cluster(lod, seat, state, rng.fork(`cluster_${i}`));
  });
  if (lod < 2)
    // Shards at the foot: knocked off by the crew, lying on the ground.
    for (const [i, [x, y, yaw]] of (
      [
        [2.2, -0.5, 0.4],
        [1.75, 1.5, 2.1],
        [-1.7, -1.6, 4.0],
        [0.5, -1.95, 1.2],
        [2.05, 0.35, 5.2],
      ] as const
    ).entries()) {
      const s = crystal(1, 0.065, 0.36, 'whole', rng.fork(`shard_${i}`), true);
      grown.push(place(s, { at: [x, y, 0.045], yaw, pitch: Math.PI / 2 - 0.1 }));
    }
  const parts: Record<string, Mesh> = {
    rock: rock(lod, rng.fork('rock'), depleted),
    spoil: rubble(lod, rng.fork('rubble'), depleted),
    [depleted ? 'crystal_stubs' : 'crystals']: grounded(merge(grown)),
  };
  const all = merge(Object.values(parts));
  for (const [name, m] of Object.entries(parts))
    ctx.part(
      name,
      lod < 2 ? bakeAo(m, SHADE, all) : m,
      name === 'spoil'
        ? { connect: { as: 'rest', why: 'loose rubble lies where it fell' } }
        : undefined,
    );
}

/** The team claim stake: a pole with a chevron pennant, planted at the front-left foot. */
function claim(ctx: BuildContext): void {
  const lod = ctx.lod;
  const at: Vec3 = [1.9, -1.6, 0];
  ctx.part(
    'claim_pole',
    merge([
      tube(lod, at, [at[0], at[1], 2.6], 0.045, 0.035, IRON),
      ...(lod < 2
        ? [
            lathe({
              profile: [
                [0.001, -0.04],
                [0.05, -0.04],
                [0.09, 0.05],
                [0.001, 0.12],
              ],
              segments: SEG(lod, 10, 6, 4),
              at: [at[0], at[1], 2.6],
              color: BRASS,
            }),
          ]
        : []),
    ]),
  );
  // A triangular pennant flying from a hem sleeve that wraps the pole (held over a face).
  const flag = prism({
    profile: [
      [0, 0.32],
      [1.3, 0.02],
      [1.3, -0.02],
      [0, -0.32],
    ],
    depth: 0.03,
    plane: 'xz',
    color: TEAM,
  });
  const pennant = merge([
    place(flag, { at: [at[0] - 0.02, at[1], 2.12], yaw: Math.PI }),
    ...(lod < 2
      ? [
          cylinder({
            radius: 0.06,
            length: 0.7,
            segments: SEG(lod, 12, 8, 4),
            at: [at[0], at[1], 2.12],
            color: TEAM,
          }),
        ]
      : []),
  ]);
  // A flat claim plaque at the stake's foot: the top-visible team mark on a neutral rock.
  // Out on open ground in front of the stake, clear of the rock's foot.
  const plaque = chevronPlan([at[0] + 0.3, at[1] + 0.1, 0], 1.25, 1.1, 0.4, 0.06, TEAM);
  ctx.part('claim_pennant', merge([pennant, plaque]), { paint: 'team' });
}

const deposit = defineFamily({
  kind: 'prop',
  description:
    'Sunstone deposit: original RTS resource node, amber crystals burst up through tilted slabs of salt crust and basalt, with a team claim stake.',
  tags: ['rts', 'saltmarch', 'resource', 'crystal', 'team-colour'],
  sources: [
    'recipes/rts_faction/README.md (original design brief)',
    'docs/playbooks/nature/rocks.md',
  ],
  budget: { triangles: [5000, 1500, 300] },
  paint: TEAM_PAINT,
  variants: TEAM_VARIANTS,
  defaults: { depleted: false },
  build(ctx, p) {
    node(ctx, p.depleted);
    claim(ctx);
    ctx.emitter('glint', {
      kind: 'sparks',
      at: [0.4, -0.3, 2.2],
      rate: p.depleted ? 0.5 : 3,
      life: 0.6,
      size: [0.05, 0.02],
      color: [1, 0.7, 0.25],
      when: 'always',
    });
    if (p.depleted)
      ctx.emitter('dust', {
        kind: 'dust',
        at: [0.5, -0.5, 1.2],
        rate: 4,
        life: 2,
        size: [0.3, 1.2],
        when: 'always',
      });
  },
});

export const rts_resource = deposit.variant({
  name: 'rts_resource',
  real: { length: 5.14, width: 4.04, height: 3.5 },
  // Embers, not lamps (those glow at 1.2 across the RTS set): the facets and the dark roots show.
  glow: [{ parts: ['crystals'], color: SUNSTONE, strength: 0.14 }],
  // Front-right 3/4: the claim stake at the side, the worked face and spoil toward the lens.
  hero: { azDeg: 30, elDeg: 24 },
});
export const rts_resource_depleted = deposit.variant({
  name: 'rts_resource_depleted',
  description:
    'Sunstone deposit, harvested: the crystals snapped and sheared to splintered stubs in their cracks, spoil thrown out on the worked side.',
  params: { depleted: true },
  // Spoil thrown out on the worked (−Y) side widens the footprint.
  real: { length: 5.14, width: 4.25, height: 2.72 },
  // Mined out: the sheared stubs smoulder dimmer than a whole cluster.
  glow: [{ parts: ['crystal_stubs'], color: SUNSTONE, strength: 0.08 }],
  // From the worked (−Y) side and high: the snapped main cluster and the stubs in their cracks, the
  // spoil in front of them; the claim stake stands to the right.
  hero: { azDeg: -120, elDeg: 50 },
});

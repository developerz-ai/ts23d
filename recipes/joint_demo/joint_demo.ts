// Joint demo: a bench model of the three ways parts meet that `ctx.joint` declares and QA `joints`
// measures: a peg in a socket (sawn open), flanges face to face, and a clamp closed on a bar.
// The stand, the links and the clamp are separate modules, the way a big asset is built, so the
// fit between them is checked, not assumed. Numbers: ./README.md.

import { defineAsset, valueNoise } from '@developerz.ai/ts23d';
import { BAR, clamp, GRIP_X } from './clamp.ts';
import { FLANGE, links, X } from './links.ts';
import { stand } from './stand.ts';

/** Height of the arm's axis over the bench. */
const Z = 0.3;

/** The recipe as a function of the hand's scale, so a test can build a mis-sized hand. */
export const jointDemo = (handScale = 1, name = 'joint_demo') =>
  defineAsset({
    name,
    kind: 'prop',
    description:
      'Teaching asset: a bench model of an arm with its four joints named and coloured, blue half to orange half: a peg in a sawn-open socket, two flush flanges, and a split clamp gripping a bar',
    sources: [
      'ISO 4017 / ISO 4032 (hex bolts and nuts M8, M10: recipes/_parts/metric.ts)',
      'docs/idea/02-dsl.md (ctx.joint: flush, socket, grip)',
    ],
    real: {
      length: 0.84,
      width: 0.27,
      height: 0.45,
      measures: [
        {
          label: 'elbow flange, Ø 110 mm',
          value: 2 * FLANGE,
          axis: 'y',
          parts: ['forearm'],
          source: 'design',
        },
        {
          label: 'bar length',
          value: BAR.length,
          axis: 'z',
          parts: ['bar'],
          source: 'design',
        },
      ],
    },
    tags: ['demo', 'joints'],
    art: { focal: 'stand_socket' },
    // Square to the name plates and a little above, so every joint stands over its name.
    hero: { azDeg: -68, elDeg: 17 },
    budget: { triangles: [5000, 1500, 300] },
    build(ctx) {
      const wear = valueNoise(ctx.rng.fork('wear'), { scale: 0.03, octaves: 2 });
      stand(ctx, Z, wear);
      links(ctx, Z, wear);
      clamp(ctx, Z, handScale, wear);
      // `axis` points from the first part into the second: the peg goes in along -X.
      ctx.joint('shoulder', {
        from: 'upper_arm',
        to: 'stand_socket',
        at: [X.mouth - 0.012, 0, Z],
        axis: [-1, 0, 0],
        kind: 'socket',
      });
      ctx.joint('elbow', {
        from: 'upper_arm',
        to: 'forearm',
        at: [X.elbow, 0, Z],
        axis: [1, 0, 0],
      });
      ctx.joint('wrist', { from: 'forearm', to: 'hand', at: [X.wrist, 0, Z], axis: [1, 0, 0] });
      ctx.joint('grip', {
        from: 'hand_clamp',
        to: 'bar',
        at: [GRIP_X, 0, Z],
        axis: [0, 0, 1],
        kind: 'grip',
      });
    },
  });

export const joint_demo = jointDemo();

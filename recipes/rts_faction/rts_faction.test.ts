// The Saltmarch kit reads in an RTS: every asset's team colour is visible from the strategy
// camera (58° down, 64 px, LOD2 — what thousands of units on screen actually draw), every asset
// carries the eight team liveries, and the units pass the measured art checks (silhouette kept at
// LOD2, focal point, shape language), and a unit's grip joint holds whichever way a scene turns
// it. Failure first: a buried team part must fail the check.

import { describe, expect, it } from 'bun:test';
import {
  type Asset,
  box,
  compile,
  defineAsset,
  hex,
  type Mesh,
  type Vec3,
} from '@developerz.ai/ts23d';
import { teamCoverage } from '@developerz.ai/ts23d/render';
import {
  assertArt,
  assertJointsFit,
  compiled,
  silhouetteReads,
} from '@developerz.ai/ts23d/testing';
import { TEAMS } from '../_lib/rts/style.ts';
import {
  rts_barracks,
  rts_barracks_damaged,
  rts_barracks_foundation,
  rts_barracks_foundation_damaged,
  rts_barracks_foundation_rubble,
  rts_barracks_rubble,
  rts_barracks_scaffold,
  rts_barracks_scaffold_damaged,
  rts_barracks_scaffold_rubble,
} from '../rts_barracks/rts_barracks.ts';
import { rts_resource, rts_resource_depleted } from '../rts_resource/rts_resource.ts';
import { rts_soldier } from '../rts_soldier/rts_soldier.ts';
import { rts_tank } from '../rts_tank/rts_tank.ts';
import { rts_worker } from '../rts_worker/rts_worker.ts';
import { DRIFTS, HALL } from './ground.ts';
import { rts_faction } from './rts_faction.ts';

/** Team share of the silhouette from the RTS camera (red vs blue livery), LOD2 unless given. */
const teamShare = (a: Asset, lod: 0 | 2 = 2): number =>
  teamCoverage(compile(a, { lod, variant: 'red' }), compile(a, { lod, variant: 'blue' })).share;

/** House rule: at least this much of a unit's 64-px silhouette is team colour. */
const MIN_SHARE = 0.08;
/**
 * Ruins are the exception, measured differently: a burnt-out hall's paint is under ash and
 * rubble (its near LOD0 shows 1-3 % team colour, the floor chevron and a few flecks), so the far
 * view must show what the near one does: no more than this many points of extra team colour
 * at the LOD switch (D485: fallen slates popped from ash-grey to clean red at LOD2), and never
 * less than the near view shows, so the owner's mark stays.
 */
const RUIN_POP = 0.04;

const UNITS = [rts_worker, rts_soldier, rts_tank];
const ALL = [
  ...UNITS,
  rts_barracks,
  rts_barracks_damaged,
  rts_barracks_scaffold,
  rts_barracks_scaffold_damaged,
  rts_barracks_foundation,
  rts_barracks_foundation_damaged,
  rts_resource,
  rts_resource_depleted,
];
const RUINS = [rts_barracks_rubble, rts_barracks_scaffold_rubble, rts_barracks_foundation_rubble];

describe('team colour from the RTS camera', () => {
  it('fails a unit whose team part is buried', () => {
    const hidden = defineAsset({
      name: 'hidden_team',
      kind: 'prop',
      budget: { triangles: [24, 24, 24] },
      paint: { team: TEAMS.red },
      variants: { red: { team: TEAMS.red }, blue: { team: TEAMS.blue } },
      build(ctx) {
        ctx.part('body', box({ size: [1, 1, 1.8], color: hex('#8a8a84') }));
        ctx.part('badge', box({ size: [0.2, 0.2, 0.2], at: [0, 0, 0.8], color: hex(TEAMS.red) }), {
          paint: 'team',
        });
      },
    });
    expect(teamShare(hidden)).toBeLessThan(MIN_SHARE);
  }, 120_000); // the first render paints the 2048² trim sheet

  for (const a of ALL)
    it(`${a.name}: ≥ ${MIN_SHARE * 100}% team colour at 64 px, all eight liveries`, () => {
      expect(Object.keys(a.variants ?? {})).toEqual(Object.keys(TEAMS));
      expect(teamShare(a)).toBeGreaterThanOrEqual(MIN_SHARE);
    }, 120_000);

  for (const a of RUINS)
    it(`${a.name}: the far ruin shows the team colour the near one does (no pop at LOD2)`, () => {
      expect(Object.keys(a.variants ?? {})).toEqual(Object.keys(TEAMS));
      const near = teamShare(a, 0);
      const far = teamShare(a);
      expect(near).toBeGreaterThan(0);
      // Never below the near share (the README's rule): with a point of slack a 1 % near ruin
      // could lose its mark entirely at LOD2 and still pass.
      expect(far).toBeGreaterThanOrEqual(near);
      expect(far - near).toBeLessThanOrEqual(RUIN_POP);
    }, 120_000);
});

describe('readability', () => {
  for (const a of UNITS)
    it(`${a.name} keeps its silhouette at LOD2 and passes the art checks`, () => {
      for (const v of silhouetteReads(a)) expect(v.iou).toBeGreaterThanOrEqual(0.85);
      assertArt(a);
    }, 120_000);
});

/** `a` placed in a scene turned `yaw` about Z, as rts_faction places its units. */
const turned = (a: Asset, yaw: number): Asset =>
  defineAsset({
    name: `${a.name}_yaw_${Math.round(yaw * 100)}`,
    kind: 'scene',
    budget: { triangles: [20000, 5000, 1000] },
    build(ctx) {
      ctx.use(a, { prefix: 'u', yaw });
    },
  });

describe('grip joints at any heading', () => {
  // The joint check measures a handle across world axes: a 4-sided LOD2 handle read Ø 2.5–3.6 cm
  // by heading, so rts_faction (Delvers turned 0.9 rad) failed while rts_worker passed (D310).
  for (const a of [rts_worker, rts_soldier])
    for (const yaw of [0, 0.3, Math.PI / 4, 0.9, 1.3])
      it(`${a.name} turned ${yaw.toFixed(2)} rad: the fist fits the handle at every LOD`, () => {
        assertJointsFit(turned(a, yaw));
      });
});

describe('the ground round the hall', () => {
  // The hall brought its own earth, and the ridges of the salt under it stood up through it as shards.
  it('no salt ridge comes up through the earth the hall lies on', () => {
    for (const lod of [0, 1] as const) {
      const parts = compiled(rts_faction, lod).parts;
      const mesh = (name: string): Mesh => {
        const m = parts.find((p) => p.name === name)?.mesh;
        if (!m) throw new Error(`no ${name} at LOD${lod}`);
        return m;
      };
      const [salt, earth] = [mesh('ground'), mesh('hall_apron')];
      const at = (m: Mesh, i: number): Vec3 => [
        m.positions[i * 3] ?? 0,
        m.positions[i * 3 + 1] ?? 0,
        m.positions[i * 3 + 2] ?? 0,
      ];
      const hall = (k: number): Vec3 => {
        const p = at(earth, earth.indices[k] ?? 0);
        return [p[0] + HALL[0], p[1] + HALL[1], p[2]];
      };
      /** Height of the hall's earth over a point, or null beside it. */
      const over = ([x, y]: Vec3): number | null => {
        for (let t = 0; t < earth.indices.length; t += 3) {
          const [a, b, c] = [hall(t), hall(t + 1), hall(t + 2)];
          const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
          if (Math.abs(d) < 1e-9) continue;
          const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d;
          const v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d;
          if (u >= 0 && v >= 0 && u + v <= 1) return a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]);
        }
        return null;
      };
      /** On a bank of blown salt: that one lies on the earth. */
      const banked = ([x, y]: Vec3): boolean =>
        DRIFTS.some(([, a, b, deep]) => {
          const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
          const l = Math.sqrt(dx * dx + dy * dy);
          const [along, out] = [
            ((x - a[0]) * dx + (y - a[1]) * dy) / l,
            ((y - a[1]) * dx - (x - a[0]) * dy) / l,
          ];
          return along > -0.01 && along < l + 0.01 && out > -0.01 && out < 1.3 * deep;
        });
      // The far ridges are strips 12 mm high that may end on the rim, where the earth is as thin as dust.
      const shards = Array.from({ length: salt.positions.length / 3 }, (_, i) =>
        at(salt, i),
      ).filter((p) => p[2] > 0.004 && !banked(p) && p[2] > (over(p) ?? 1) + 0.015);
      expect(shards.map((p) => p.map((v) => v.toFixed(2)).join())).toEqual([]);
    }
  }, 120_000);
});

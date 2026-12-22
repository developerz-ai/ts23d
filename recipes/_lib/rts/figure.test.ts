// The shared Saltmarch figure holds together as a body: hands close round whatever they are given, at
// any angle and every LOD; arms reach it without stretching; a thigh and a shin meet in one ring;
// sleeves start inside the chest; a boot is low over the toes and high at the ankle. Failure first:
// the wrong handle, a hold out of reach and the boxed foot this figure replaced must all fail.

import { describe, expect, it } from 'bun:test';
import {
  applyAffine,
  box,
  createRng,
  cross,
  cylinder,
  defineAsset,
  dmath,
  frame,
  insideSolid,
  type Lod,
  type Mesh,
  merge,
  normalize,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { assertJointsFit } from '@developerz.ai/ts23d/testing';
import { boot } from './boots.ts';
import { type FigureOptions, figure } from './figure.ts';
import { Kit } from './finish.ts';
import { armOf, DEFAULT_POSE, type Hold, legOf, unitPose } from './skeleton.ts';
import { BOOT, CLOTH, LEATHER } from './style.ts';

const LODS: readonly Lod[] = [0, 1, 2];
const R = 0.018;
const base: FigureOptions = {
  suit: CLOTH,
  torso: { cut: 'coat', color: CLOTH, strip: 'canvas' },
  boots: BOOT,
  hands: LEATHER,
};

/** The parts a figure adds, by name, before any wear. */
function parts(lod: Lod, o: Partial<FigureOptions> = {}): Map<string, Mesh> {
  const out = new Map<string, Mesh>();
  class Tray extends Kit {
    override add(name: string, mesh: Mesh | null): void {
      if (mesh) out.set(name, mesh);
    }
  }
  figure(new Tray(), lod, { ...base, ...o });
  return out;
}
const part = (m: Map<string, Mesh>, name: string): Mesh => {
  const mesh = m.get(name);
  if (!mesh) throw new Error(`the figure has no ${name}`);
  return mesh;
};
const points = (m: Mesh): Vec3[] =>
  Array.from(
    { length: m.positions.length / 3 },
    (_, i): Vec3 => [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ],
  );

/** The edges of a mesh that do not close on a neighbour, welded by position: its open ends. */
function openEdges(m: Mesh): [Vec3, Vec3][] {
  const p = points(m);
  const key = (v: Vec3): string => v.map((x) => x.toFixed(5)).join();
  const walked = new Map<string, [Vec3, Vec3]>();
  for (let t = 0; t < m.indices.length; t++) {
    const next = t % 3 === 2 ? t - 2 : t + 1;
    const [a, b] = [p[m.indices[t] ?? 0] as Vec3, p[m.indices[next] ?? 0] as Vec3];
    if (key(a) !== key(b) && !walked.delete(`${key(b)}>${key(a)}`))
      walked.set(`${key(a)}>${key(b)}`, [a, b]);
  }
  return [...walked.values()];
}
const near = (p: Vec3, q: Vec3, r: number): boolean => dmath.hypot(...sub(p, q)) < r;

/** A figure holding a 0.5 m handle of radius `r` in each fist. */
const holder = (name: string, right: Hold, left: Hold, r = R) =>
  defineAsset({
    name,
    kind: 'character',
    budget: { triangles: [20000, 6000, 1000] },
    build(ctx) {
      const kit = new Kit();
      figure(kit, ctx.lod, { ...base, right, left });
      for (const [k, h] of [
        ['r', right],
        ['l', left],
      ] as const) {
        const rod = cylinder({ radius: r, length: 0.5, segments: 12, color: LEATHER });
        const x = normalize(cross([0, 0, 1], h.axis[2] > 0.99 ? [0, 1, 0] : h.axis));
        kit.add(`rod_${k}`, applyAffine(rod, frame(x, cross(h.axis, x), h.axis, h.at)));
        ctx.joint(`grip_${k}`, {
          from: `hand_${k}`,
          to: `rod_${k}`,
          at: h.at,
          axis: h.axis,
          kind: 'grip',
        });
      }
      kit.commit(ctx, []);
    },
  });
const hold = (y: number, axis: Vec3, reach: Vec3): Hold => ({
  at: [0.26, y, 1.05],
  axis: normalize(axis),
  r: R,
  reach,
});

describe('hands', () => {
  it('fails a handle twice as thick as the fist was closed for', () => {
    const up: Vec3 = [0, 0, 1];
    const a = holder('fist_thick', hold(-0.2, up, [1, 0, 0]), hold(0.2, up, [1, 0, 0]), R * 2);
    expect(() => assertJointsFit(a)).toThrow(/T3D_JOINT/);
  });

  for (const [name, axis, reach] of [
    ['upright', [0, 0, 1], [1, 0, 0]],
    ['across the chest', [0, 0.7, 0.7], [1, 0, 0]],
    ['levelled', [1, 0, 0], [0, 0, 1]],
  ] as const)
    it(`close round a handle held ${name}, right and left, at every LOD`, () => {
      const h = (y: number): Hold => hold(y, axis, reach);
      assertJointsFit(holder(`fist_${name.replaceAll(' ', '_')}`, h(-0.2), h(0.2)));
    });
});

/** How far an arm's drawn length is off its bones (0 = exact): a hold too far away stretches it. */
function stretch(side: 1 | -1, h: Hold | undefined): number {
  const a = armOf(side, h);
  const len = (p: Vec3, q: Vec3): number => dmath.hypot(...sub(p, q));
  return Math.max(
    Math.abs(len(a.shoulder, a.elbow) / 0.285 - 1),
    Math.abs(len(a.elbow, a.wrist) / 0.255 - 1),
  );
}

describe('arms', () => {
  it('fails a hold out of reach: the forearm would stretch to it', () => {
    expect(
      stretch(-1, { ...hold(-0.2, [0, 0, 1], [1, 0, 0]), at: [0.7, -0.2, 1.1] }),
    ).toBeGreaterThan(0.1);
  });

  it('hang and hold without stretching', () => {
    for (const s of [1, -1] as const) {
      expect(stretch(s, undefined)).toBeLessThan(0.02);
      expect(stretch(s, hold(s * 0.2, [0, 0.7, 0.7], [1, 0, 0]))).toBeLessThan(0.02);
    }
  });

  /** The points of a sleeve's open shoulder end that are outside the coat. */
  const bare = (m: Map<string, Mesh>, side: 'l' | 'r', slip: Vec3 = [0, 0, 0]): number => {
    const { shoulder } = armOf(side === 'l' ? 1 : -1, undefined);
    const ring = openEdges(part(m, `arm_${side}_upper`)).flatMap(([p]) =>
      near(p, shoulder, 0.16) ? [p] : [],
    );
    expect(ring.length).toBeGreaterThanOrEqual(4);
    const coat = part(m, 'torso');
    return ring.filter((p) => !insideSolid([p[0] + slip[0], p[1] + slip[1], p[2] + slip[2]], coat))
      .length;
  };

  it('sees a sleeve slipped forward out of the chest, its Y unchanged', () => {
    for (const lod of LODS) expect(bare(parts(lod), 'l', [0.25, 0, 0])).toBeGreaterThan(0);
  });

  it('start inside the chest at every LOD: no cut sleeve at the shoulder', () => {
    for (const lod of LODS)
      for (const cut of ['coat', 'cuirass'] as const) {
        const m = parts(lod, { torso: { cut, color: CLOTH, strip: 'canvas' } });
        expect(bare(m, 'l') + bare(m, 'r')).toBe(0);
      }
  });
});

describe('legs', () => {
  /** Open edges of thigh and shin together within 12 cm of the knee. */
  const gaps = (thigh: Mesh, shin: Mesh): number => {
    const { knee } = legOf(1, DEFAULT_POSE);
    return openEdges(merge([thigh, shin])).filter(([p]) => near(p, knee, 0.12)).length;
  };

  it('sees one triangle missing at the knee, its points still there', () => {
    const m = parts(0);
    const [thigh, shin] = [part(m, 'thigh_l'), part(m, 'shin_l')];
    const { knee } = legOf(1, DEFAULT_POSE);
    const p = points(shin);
    const t = Array.from({ length: shin.indices.length / 3 }, (_, i) => i * 3).find((i) =>
      [0, 1, 2].every((k) => near(p[shin.indices[i + k] ?? 0] as Vec3, knee, 0.1)),
    );
    expect(t).toBeDefined();
    const indices = shin.indices.filter((_, i) => i < (t ?? 0) || i > (t ?? 0) + 2);
    expect(gaps(thigh, { ...shin, indices })).toBe(3);
  });

  it('thigh and shin close on each other edge for edge, so the knee shows no seam', () => {
    for (const lod of LODS) {
      const m = parts(lod);
      expect(gaps(part(m, 'thigh_l'), part(m, 'shin_l'))).toBe(0);
    }
  });
});

/** Height of a boot over its toes (front 25 % of its length) ÷ height at the ankle. */
function toeDrop(m: Mesh): number {
  const p = points(m);
  const xs = p.map((q) => q[0]);
  const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
  const top = (pick: (x: number) => boolean): number =>
    Math.max(...p.filter((q) => pick((q[0] - lo) / (hi - lo))).map((q) => q[2]));
  return top((t) => t > 0.75) / top((t) => t < 0.5);
}

/** Area of a mesh that faces the ground within 2 cm of it (m²). */
function underside(m: Mesh): number {
  const p = points(m);
  let area = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => p[m.indices[t + k] ?? 0]) as [Vec3, Vec3, Vec3];
    const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (up < 0 && Math.max(a[2], b[2], c[2]) < 0.02) area -= up / 2;
  }
  return area;
}

describe('boots', () => {
  it('fails the box a mud crust used to put round each foot', () => {
    expect(toeDrop(box({ size: [0.29, 0.17, 0.09], color: BOOT }))).toBe(1);
  });

  it('are low over the toes, high at the ankle and flat on the ground at every LOD', () => {
    for (const lod of LODS) {
      const m = boot(lod, [0, 0, 0.1], 0, BOOT);
      expect(toeDrop(m)).toBeLessThan(0.45);
      expect(Math.min(...points(m).map((p) => p[2]))).toBeCloseTo(0, 6);
      // The sole is there from below: over half of the foot's 27 × 10 cm faces the ground.
      expect(underside(m)).toBeGreaterThan(0.0135);
      // No wider than the foot in it: 11.5 cm across the ball.
      expect(Math.max(...points(m).map((p) => p[1]))).toBeLessThan(0.06);
    }
  });
});

/** Body triangles at LOD0: what every Warden and Delver pays before its gear. */
const BODY_LOD0 = 3500;
const triangles = (o: Partial<FigureOptions>): number =>
  [...parts(0, o).values()].reduce((n, m) => n + m.indices.length / 3, 0);

describe('figure budget', () => {
  it('fails a budget under what the body costs (the check can fail)', () => {
    expect(triangles({})).toBeGreaterThan(BODY_LOD0 / 2);
  });

  it(`the LOD0 body stays under ${BODY_LOD0} triangles, hanging or holding, coat or cuirass`, () => {
    const h = hold(-0.2, [0, 0.7, 0.7], [1, 0, 0]);
    for (const cut of ['coat', 'cuirass'] as const) {
      const torso = { cut, color: CLOTH, strip: 'canvas' } as const;
      expect(triangles({ torso })).toBeLessThanOrEqual(BODY_LOD0);
      expect(
        triangles({ torso, right: h, left: { ...h, at: [0.26, 0.05, 1.3] } }),
      ).toBeLessThanOrEqual(BODY_LOD0);
    }
  });
});

/** Ankle spread ÷ hip spread of a figure (boot sole vs thigh top, left leg, LOD0). */
function stanceRatio(splay: number): number {
  const m = parts(0, { pose: { splay, headYaw: 0 } });
  const meanY = (name: string, pick: (z: number) => boolean): number => {
    const ys = points(part(m, name)).flatMap((p) => (pick(p[2]) ? [p[1]] : []));
    return ys.reduce((a, b) => a + b, 0) / ys.length;
  };
  return meanY('boot_l', (z) => z < 0.05) / meanY('thigh_l', (z) => z > 0.85);
}

describe('figure stance (D597)', () => {
  it('fails parallel pegs: feet straight under the hips', () => {
    expect(stanceRatio(0)).toBeLessThan(1.3);
  });

  it('stands in an easy A-stance by default', () => {
    expect(stanceRatio(DEFAULT_POSE.splay)).toBeGreaterThanOrEqual(1.3);
  });

  it('every instance draws its own stance and head turn from its seed', () => {
    const poses = [1, 2, 3, 4].map((s) => unitPose(createRng(s)));
    for (const p of poses) {
      expect(stanceRatio(p.splay)).toBeGreaterThanOrEqual(1.3);
      expect(Math.abs(p.headYaw)).toBeLessThanOrEqual(0.3);
    }
    const yaws = new Set(poses.map((p) => p.headYaw.toFixed(2)));
    expect(yaws.size).toBe(poses.length);
  });
});

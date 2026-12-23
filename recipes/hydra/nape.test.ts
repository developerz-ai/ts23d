// Where the necks go into the heads. Failure first: the box that opens the mouth cut the skull's collar
// away too, so each neck ended behind the jaw in the open, a rounded stump under scales, and the skulls
// beside it were bare as rubber.
import { describe, expect, it } from 'bun:test';
import { type Mesh, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { NECK_LINKS, NECKS } from './design.ts';
import { HYDRA_PLAN, hydra } from './hydra.ts';
import { SCALES } from './material.ts';
import { type HeadFrame, headFrame } from './necks.ts';

const part = (name: string, lod: 0 | 1 | 2): Mesh => {
  const m = compiled(hydra, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(name);
  return m;
};
const local = (f: HeadFrame, p: Vec3): Vec3 => {
  const d: Vec3 = [p[0] - f.at[0], p[1] - f.at[1], p[2] - f.at[2]];
  const on = (a: Vec3): number => (d[0] * a[0] + d[1] * a[1] + d[2] * a[2]) / f.size;
  return [on(f.x), on(f.y), on(f.z)];
};
/** Points of `m` within `r` of head `k`'s occiput, in its own frame; `bone`: only the ones it carries. */
const near = (m: Mesh, k: number, r: number, bone?: number): Vec3[] => {
  const f = headFrame(k);
  const out: Vec3[] = [];
  for (let i = 0; i < m.positions.length; i += 3) {
    if (bone !== undefined && m.joints?.[(i / 3) * 4] !== bone) continue;
    const p = local(f, [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0]);
    if (Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]) < r) out.push(p);
  }
  return out;
};
const widest = (ps: readonly Vec3[]): number => Math.max(...ps.map((p) => Math.abs(p[1])));

describe('the nape', () => {
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: every neck ends inside its head, narrower than the skin over it`, () => {
      for (let k = 0; k < NECKS; k++) {
        const last = HYDRA_PLAN.bones.findIndex((b) => b.name === `neck_${k}_${NECK_LINKS - 1}`);
        const neck = near(part('body', lod), k, 0.17, last);
        const head = near(part('heads', lod), k, 0.17);
        expect(neck.length, `neck ${k}`).toBeGreaterThan(20);
        // It stood 0.124 to 0.148 out, as wide as the jaw.
        expect(widest(neck), `neck ${k}`).toBeLessThan(0.1);
        expect(widest(head), `head ${k}`).toBeGreaterThan(0.13);
      }
    });

  it('has scales on skulls and jaws, on the neck’s own strip', () => {
    const r = stripRect(SCALES);
    for (const name of ['heads', 'jaws']) {
      const { uvs } = part(name, 0);
      let on = 0;
      for (let i = 1; i < uvs.length; i += 2)
        if ((uvs[i] ?? 0) >= r.v0 - 1e-6 && (uvs[i] ?? 0) <= r.v1 + 1e-6) on++;
      expect(on / (uvs.length / 2), name).toBeGreaterThan(0.75);
    }
  });
});

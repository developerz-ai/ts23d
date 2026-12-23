import { describe, expect, it } from 'bun:test';
import { createRng, defineAsset, dmath, type Vec3 } from '@developerz.ai/ts23d';
import { CHARACTERS } from '../../face_demo/characters.ts';
import { builtUntil } from '../bust/built-until.ts';
import { against } from './blade-facing.ts';
import { buildFaceBust } from './bust.ts';
import { faceHead } from './head.ts';
import { LEFT, mirrorY } from './landmarks.ts';
import { lashes, lidMargin } from './lashes.ts';
import { quadToMesh, stripUv, subdivide } from './quad.ts';
import { hit, skinPoint } from './skin-ray.ts';
import { skinFinish } from './skin-strip.ts';

const LOOK = { color: [0.02, 0.01, 0.01], count: 33, steps: 18 } as const;

const faces = (['human', 'elf', 'dwarf', 'goblin', 'orc'] as const).map((name) => {
  const head = faceHead(CHARACTERS[name].character, createRng(1));
  const qm = subdivide(head.mesh);
  const skin = quadToMesh(qm, () => [0.5, 0.5, 0.5], stripUv('plain'));
  const eyes = [LEFT.eye, mirrorY(LEFT.eye)].map((at) => ({
    centre: head.map(at),
    r: 0.0128 * head.sizeAt(at),
  }));
  return { name, qm, skin, eyes };
});

describe('lashes', () => {
  it('the line runs along the open lid, from corner to corner, over every ball', () => {
    for (const { name, skin, eyes } of faces)
      for (const e of eyes) {
        const line = lidMargin(skin, e, 18);
        const ys = line.map((p) => p[1]);
        expect({ name, wide: (Math.max(...ys) - Math.min(...ys)) / e.r > 1.4 }).toEqual({
          name,
          wide: true,
        });
        // One unbroken line, over the ball: no jump down to the cheek or up on the brow.
        const jump = line.slice(1).map((p, i) => Math.abs(p[2] - (line[i]?.[2] ?? 0)) / e.r);
        expect({ name, jump: Math.max(...jump) < 0.35 }).toEqual({ name, jump: true });
        for (const p of line) {
          expect((p[2] - e.centre[2]) / e.r).toBeGreaterThan(-0.4);
          expect((p[2] - e.centre[2]) / e.r).toBeLessThan(1);
        }
      }
  });

  it('fails on lashes sunk in the lid: the skin lies under them, all the way round the ball', () => {
    for (const { name, qm, skin, eyes } of faces) {
      const m = lashes(skin, eyes, LOOK);
      if (!m) throw new Error(`${name} has no lashes`);
      /** How far each of the lashes' vertices stands over the lid under it, metres; none where the
       *  skin is further off than a lid: that is the brow, over the eye with air between. */
      const over: number[] = [];
      for (let i = 0; i < m.positions.length; i += 3) {
        const p: Vec3 = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
        const eye = eyes[p[1] > 0 ? 0 : 1];
        if (!eye) continue;
        const e = eye.centre;
        const d: Vec3 = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
        const lid = skinPoint(qm, e, d);
        const out = dmath.hypot(lid[0] - e[0], lid[1] - e[1], lid[2] - e[2]);
        if (out < eye.r * 1.8) over.push(dmath.hypot(...d) - out);
      }
      /** The share of the lashes' vertices half a millimetre and more under the skin, moved `by`
       *  metres in toward the ball. */
      const sunk = (by: number): number =>
        over.filter((o) => o < by - 0.0005).length / (m.positions.length / 3);
      expect({ name, share: Math.round(sunk(0) * 20) }).toEqual({ name, share: 0 });
      // (Rooted 3 mm deeper, as hairs on the head's coarse field were, many of them are gone.)
      expect(sunk(0.003)).toBeGreaterThan(0.1);
    }
  }, 300_000);

  it('fails on lashes like wire: they lie along the lid, none stands out of the face', () => {
    for (const { name, skin, eyes } of faces) {
      const [bare, full] = [lashes(skin, eyes, { ...LOOK, count: 0 }), lashes(skin, eyes, LOOK)];
      if (!bare || !full) throw new Error(`${name} has no lashes`);
      // (There are lashes to measure: without them the two reach equally far.)
      const more = full.indices.length - bare.indices.length;
      expect([name, more > 0.2 * bare.indices.length]).toEqual([name, true]);
      for (const [i, e] of eyes.entries()) {
        /** How far a mesh reaches out of the ball to the side, and to the front, in its radii. */
        const reach = (m: typeof full): [number, number] => {
          let [out, on] = [0, 0];
          for (let v = 0; v < m.positions.length; v += 3) {
            const [x = 0, y = 0] = m.positions.slice(v, v + 2);
            if (y > 0 !== (i === 0)) continue;
            out = Math.max(out, (Math.abs(y) - Math.abs(e.centre[1])) / e.r);
            on = Math.max(on, (x - e.centre[0]) / e.r);
          }
          return [out, on];
        };
        const [line, lash] = [reach(bare), reach(full)];
        // (9 mm long and straight out they reached 0.32 and 0.6: past the face in the hero.)
        expect({ name, side: lash[0] - line[0] < 0.25 }).toEqual({ name, side: true });
        expect({ name, front: lash[1] - line[1] < 0.2 }).toEqual({ name, front: true });
      }
    }
  });

  it('the lower lid has a clean rim: a smooth band over the edge of its skin, facing out', () => {
    const pink = [0.4, 0.2, 0.15] as const;
    for (const { name, skin, eyes } of faces) {
      const m = lashes(skin, eyes, { ...LOOK, count: 0, lower: { color: pink, steps: 20 } });
      if (!m) throw new Error(`${name} has no lashes`);
      expect([name, against(m) < 0.02]).toEqual([name, true]);
      for (const e of eyes) {
        // The band's upper edge: its highest point at each turn round the ball.
        const top = new Map<number, number>();
        for (let i = 0; i < m.positions.length; i += 3) {
          const [x = 0, y = 0, z = 0] = m.positions.slice(i, i + 3);
          if (Math.abs((m.colors[i] ?? 0) - pink[0]) > 1e-6 || y > 0 !== e.centre[1] > 0) continue;
          const turn = Math.round(
            dmath.atan2(Math.abs(y) - Math.abs(e.centre[1]), x - e.centre[0]) * 200,
          );
          top.set(turn, Math.max(top.get(turn) ?? -1, (z - e.centre[2]) / e.r));
        }
        const edge = [...top.entries()].sort((a, b) => a[0] - b[0]).map((q) => q[1]);
        expect([name, edge.length >= 8]).toEqual([name, true]);
        // Under the pupil, and with no step from one point to the next but the curve's own.
        const bend = edge
          .slice(1, -1)
          .map((z, i) => Math.abs(z - ((edge[i] ?? 0) + (edge[i + 2] ?? 0)) / 2));
        expect([name, Math.min(...edge) < -0.1, Math.max(...bend) < 0.06]).toEqual([
          name,
          true,
          true,
        ]);
      }
    }
  });

  it('fails on lashes turned inside out: every blade faces the way its corners do', () => {
    for (const { name, skin, eyes } of faces) {
      const m = lashes(skin, eyes, LOOK);
      if (!m) throw new Error(`${name} has no lashes`);
      expect({ name, against: against(m) < 0.02 }).toEqual({ name, against: true });
    }
  });

  it('keep their height over the skin that ships, thinned to its LOD', () => {
    const asset = defineAsset({
      name: 'lash_dwarf',
      kind: 'character',
      budget: { triangles: [80000, 16500, 4400] },
      finishes: { cornea: { clearcoat: 1 }, skin: skinFinish('#8c7b72') },
      build: (ctx) => buildFaceBust(ctx, CHARACTERS.dwarf),
    });
    const got = builtUntil(asset, 1, ['skin', 'lashes']);
    const [skin, line] = [got.get('skin'), got.get('lashes')];
    if (!skin || !line) throw new Error('no lashes');
    const left: Vec3[] = [];
    for (let i = 0; i < line.positions.length; i += 3) {
      const [x = 0, y = 0, z = 0] = line.positions.slice(i, i + 3);
      if (y > 0) left.push([x, y, z]);
    }
    const low = [0, 1, 2].map((k) => Math.min(...left.map((p) => p[k] ?? 0)));
    const wide = Math.max(...left.map((p) => p[1])) - (low[1] ?? 0);
    /** A point in the ball, behind the middle of the line. */
    const from: Vec3 = [(low[0] ?? 0) - 0.012, (low[1] ?? 0) + wide / 2, low[2] ?? 0];
    const P = Float64Array.from(skin.positions);
    const over = left.flatMap((p) => {
      const d: Vec3 = [p[0] - from[0], p[1] - from[1], p[2] - from[2]];
      const far = dmath.hypot(...d);
      const way: Vec3 = [d[0] / far, d[1] / far, d[2] / far];
      let off = 1;
      for (let t = 0; t < skin.indices.length; t += 3) {
        const [a = 0, b = 0, c = 0] = skin.indices.subarray(t, t + 3);
        const l = hit(from, way, P, a, b, c);
        if (l > 0 && Math.abs(far - l) < Math.abs(off)) off = far - l;
      }
      return Math.abs(off) < 0.004 ? [off] : [];
    });
    // (Fitted to the skin before it was thinned, the line came as near as 0.26 mm to it.)
    expect(over.length).toBeGreaterThan(8);
    expect(Math.min(...over)).toBeGreaterThan(0.0005);
  }, 120_000);
});

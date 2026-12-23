import { describe, expect, it } from 'bun:test';
import {
  importGlb,
  jointFit,
  type Mesh,
  Ts23dError,
  triangleCount,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { BROWS, FRONT, farHead, inkedHead } from './far.ts';
import { hairDepth, splitHair } from './hair.ts';
import { import_demo } from './import_demo.ts';
import { scanGlb } from './scan.ts';
import { TONE } from './scan-head.ts';
import { HEAD_TRIS, headLod, SCAN, scan } from './source.ts';

const code = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    return e instanceof Ts23dError ? e.code : String(e);
  }
  return 'no error';
};

describe('import_demo', () => {
  it('refuses a changed file and a non-commercial licence', () => {
    const tampered = new Uint8Array(scanGlb());
    tampered[tampered.length - 1] = (tampered[tampered.length - 1] ?? 0) ^ 1;
    expect(code(() => importGlb({ ...SCAN, bytes: tampered }))).toBe('T3D_IMPORT_HASH');
    expect(code(() => importGlb({ ...SCAN, bytes: scanGlb(), license: 'CC-BY-NC-4.0' }))).toBe(
      'T3D_IMPORT_LICENSE',
    );
  });

  it('cleans the scan: defects fixed, specks dropped, neck cut left open', () => {
    const r = scan().report;
    expect(r).toMatchObject({
      flipped: 9,
      duplicate: 7,
      holesFilled: 1,
      holesOpen: 1,
      droppedShells: 5,
    });
    expect(r?.shells.length).toBe(1);
  });

  it('simplifies the head to each LOD budget within 5%', () => {
    for (const lod of [0, 1, 2] as const) {
      const n = triangleCount(headLod(lod));
      expect(n).toBeLessThanOrEqual(HEAD_TRIS[lod]);
      expect(n).toBeGreaterThanOrEqual(HEAD_TRIS[lod] * 0.95);
    }
  });

  it('fails on a plaster face at LOD2: lips and brows are drawn in the scan’s colours', () => {
    /** Triangles' worth of `m`'s vertices in the colour `c`. */
    const wearing = (m: Mesh, c: Vec3): number => {
      let n = 0;
      for (let i = 0; i < m.colors.length; i += 3)
        if (c.every((x, k) => Math.abs((m.colors[i + k] ?? 0) - x) < 1e-4)) n++;
      return n / 3;
    };
    // Thinned only, no triangle of it is a lip.
    expect(wearing(farHead(headLod(2)), TONE.lips)).toBe(0);
    // The head that ships: the triangles it draws, not the vertices it carries.
    const mesh = compiled(import_demo, 2).parts.find((p) => p.name === 'head')?.mesh;
    if (!mesh) throw new Error('no far head');
    const drawn = (c: Vec3): number => {
      let n = 0;
      for (let t = 0; t < mesh.indices.length; t += 3)
        if (
          [0, 1, 2].every((k) =>
            c.every(
              (x, e) => Math.abs((mesh.colors[(mesh.indices[t + k] ?? 0) * 3 + e] ?? 0) - x) < 1e-4,
            ),
          )
        )
          n++;
      return n;
    };
    expect(drawn(TONE.lips)).toBeGreaterThanOrEqual(6);
    expect(drawn(BROWS)).toBeGreaterThanOrEqual(4);
  });

  it('fails on a second zigzag: the far hair’s strip starts on the line the head is cut along', () => {
    /** Triangles in front of the ears that lie in the hair with every corner, yet are skin. */
    const lost = (m: Mesh): number => {
      let n = 0;
      for (let t = 0; t < m.indices.length; t += 3)
        if (
          [0, 1, 2].every((k) => {
            const i = (m.indices[t + k] ?? 0) * 3;
            const p: Vec3 = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
            return p[0] > FRONT && hairDepth(p) > -0.0005;
          })
        )
          n++;
      return n;
    };
    // The head that ships. (One lies along the line itself.)
    const head = compiled(import_demo, 2).parts.find((p) => p.name === 'head')?.mesh;
    if (!head) throw new Error('no far head');
    expect(lost(head)).toBeLessThanOrEqual(1);
    // (Split 4 mm inside it, as the near head is, narrow triangles along the line stayed skin.)
    expect(lost(splitHair(inkedHead(farHead(headLod(2)))).skin)).toBeGreaterThan(3);
  });

  it('fails on a zigzag hairline at LOD2: no triangle lies across it', () => {
    const across = (m: Mesh): number => {
      let worst = 0;
      for (let t = 0; t < m.indices.length; t += 3) {
        const d = [0, 1, 2].map((k) => {
          const v = (m.indices[t + k] ?? 0) * 3;
          const p: Vec3 = [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
          return p[0] > FRONT + 0.03 ? hairDepth(p) : 0;
        });
        worst = Math.max(worst, Math.min(Math.max(...d), -Math.min(...d)));
      }
      return worst;
    };
    expect(across(headLod(2))).toBeGreaterThan(0.006);
    expect(across(farHead(headLod(2)))).toBeLessThan(0.004);
  });

  it('seats the scan in the collar (joint fits)', () => {
    const c = compiled(import_demo, 1);
    expect((c.joints ?? []).flatMap((j) => jointFit(c, j).findings)).toEqual([]);
  });

  it('fails if the hair renders as a plain scalp: a dark hair part, unsheened, with streaks', () => {
    const c = compiled(import_demo, 0);
    const part = (n: string) => c.parts.find((p) => p.name === n);
    const hair = part('hair');
    const head = part('head');
    expect(hair).toBeDefined();
    expect(hair?.finish).toBeUndefined();
    const lum = (m: { colors: Float32Array }): number[] => {
      const out: number[] = [];
      for (let i = 0; i < m.colors.length; i += 3)
        out.push(((m.colors[i] ?? 0) + (m.colors[i + 1] ?? 0) + (m.colors[i + 2] ?? 0)) / 3);
      return out;
    };
    const mean = (a: number[]): number => a.reduce((t, x) => t + x, 0) / (a.length || 1);
    const h = lum(hair?.mesh ?? { colors: new Float32Array() });
    expect(mean(h)).toBeLessThan(mean(lum(head?.mesh ?? { colors: new Float32Array() })) * 0.5);
    // Streaks: the hair's values spread, not one flat wash.
    const average = mean(h);
    const sd = Math.sqrt(mean(h.map((x) => (x - average) * (x - average))));
    expect(sd).toBeGreaterThan(0.015);
  });

  // Before: none: a scan's brow is a painted stripe.
  it('grows hairs on both brows, in the clothes’ draw', () => {
    const brows = compiled(import_demo, 1).parts.find((p) => p.name === 'brows');
    const m = brows?.mesh;
    if (!m) throw new Error('no brows');
    expect(brows.finish).toBeUndefined();
    const ys = Array.from(
      { length: m.positions.length / 3 },
      (_, i) => m.positions[i * 3 + 1] ?? 0,
    );
    expect(ys.filter((y) => y > 0.01).length).toBeGreaterThan(150);
    expect(ys.filter((y) => y < -0.01).length).toBeGreaterThan(150);
  });
});

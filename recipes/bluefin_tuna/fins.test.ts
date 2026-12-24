// fins.ts: the LOD0 ray ridges shade as ridges. Every vertex normal on a ridged fin face agrees
// with the faces around it to within 2° (failure first: the ridges moved the vertices and kept the smooth
// plate's normals, so the lighting showed a flat fin).

import { describe, expect, it } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import { dmath } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { rootDepths } from '../_lib/creature/rooted.ts';
import { bluefin_tuna } from './bluefin_tuna.ts';
import { anal, dorsal1, dorsal2, finlets, pectoral, pectoralBase, upperLobe } from './fins.ts';

/** The worst agreement (dot) between a vertex normal and the mean of its faces' normals,
 *  over vertices off the two sharp edges (where the normal lies in the plate on purpose). */
function worstAgreement(m: Mesh): number {
  const P = m.positions;
  const N = m.normals;
  const acc = new Float64Array(P.length);
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const u = [0, 1, 2].map((k) => (P[b * 3 + k] ?? 0) - (P[a * 3 + k] ?? 0));
    const v = [0, 1, 2].map((k) => (P[c * 3 + k] ?? 0) - (P[a * 3 + k] ?? 0));
    const f = [
      (u[1] ?? 0) * (v[2] ?? 0) - (u[2] ?? 0) * (v[1] ?? 0),
      (u[2] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[2] ?? 0),
      (u[0] ?? 0) * (v[1] ?? 0) - (u[1] ?? 0) * (v[0] ?? 0),
    ];
    for (const w of [a, b, c])
      for (let k = 0; k < 3; k++) acc[w * 3 + k] = (acc[w * 3 + k] ?? 0) + (f[k] ?? 0);
  }
  let worst = 1;
  for (let w = 0; w < P.length / 3; w++) {
    const n = [N[w * 3] ?? 0, N[w * 3 + 1] ?? 0, N[w * 3 + 2] ?? 0];
    // Faces only: the fin's sharp edges carry an in-plane normal (|n.y| ~ 0) by design.
    if (Math.abs(n[1] ?? 0) < 0.5) continue;
    const g = [acc[w * 3] ?? 0, acc[w * 3 + 1] ?? 0, acc[w * 3 + 2] ?? 0];
    const l = dmath.hypot(g[0] ?? 0, g[1] ?? 0, g[2] ?? 0);
    if (l === 0) continue;
    worst = Math.min(
      worst,
      ((n[0] ?? 0) * (g[0] ?? 0) + (n[1] ?? 0) * (g[1] ?? 0) + (n[2] ?? 0) * (g[2] ?? 0)) / l,
    );
  }
  return worst;
}

/** Mean linear colour of a fin. */
const mean = (m: Mesh): readonly number[] =>
  [0, 1, 2].map((k) => {
    let s = 0;
    for (let i = k; i < m.colors.length; i += 3) s += m.colors[i] ?? 0;
    return s / (m.colors.length / 3);
  });

describe('fin colours', () => {
  // "The first dorsal fin is yellow or blue, the second is red or brown. The anal fin and finlets
  // are yellow, edged with black": floridamuseum.ufl.edu/discover-fish/species-profiles/bluefin-tuna
  // It was yellow (red / green 1.27) up close and plain blue far away.
  it('the second dorsal is red-brown on every LOD, not the yellow of the finlets', () => {
    for (const lod of [0, 1, 2] as const) {
      const [r = 0, g = 0, b = 0] = mean(dorsal2(lod));
      expect(r / g).toBeGreaterThan(1.7);
      expect(r / b).toBeGreaterThan(1.7);
    }
  });

  it('the anal fin and the finlets are yellow: red and green together, blue well under both', () => {
    for (const fin of [anal(0), anal(1), anal(2), ...finlets(0), ...finlets(2)]) {
      const [r = 0, g = 0, b = 0] = mean(fin);
      expect(r / g).toBeLessThan(1.7);
      expect(g / b).toBeGreaterThan(1.4);
    }
  });
});

describe('ray ridges', () => {
  it('give the LOD0 fins normals that follow the ridged faces', () => {
    for (const fin of [dorsal2(0), anal(0), upperLobe(0)])
      expect(worstAgreement(fin)).toBeGreaterThan(0.9994);
  });

  it('the check fails on a ridged fin carrying flat-plate normals', () => {
    const fin = dorsal2(0);
    const flat = { ...fin, normals: fin.normals.map((v, i) => (i % 3 === 1 ? Math.sign(v) : 0)) };
    expect(worstAgreement(flat)).toBeLessThan(0.9994);
  });
});

describe('the pectoral fin', () => {
  it('grows out of the skin on a thick pale foot (a dark blade cut off straight, stuck on)', () => {
    const m = pectoral(1, 0);
    const root = pectoralBase(1);
    const foot: number[] = [];
    // A hand's breadth behind its root, where it comes out of the skin.
    for (let i = 0; i < m.positions.length; i += 3) {
      const back = root[0] - (m.positions[i] ?? 0);
      // (Its outer face: the inner one was pale before.)
      if (back > 0.035 && back < 0.065 && (m.normals[i + 1] ?? 0) > 0.3)
        foot.push(m.colors[i] ?? 0);
    }
    expect(foot.length).toBeGreaterThan(3);
    expect(foot.reduce((s, p) => s + p, 0) / foot.length).toBeGreaterThan(0.25);
  });
});

describe('the fins on the midline', () => {
  /** From the front corner of a fin's root, `long` metres back. */
  const root = (m: Mesh, long: number): [number, number] => {
    const front = Math.max(...m.positions.filter((_, i) => i % 3 === 0));
    return [front - long, front - 0.001];
  };
  it.each([0, 1, 2] as const)('sit in the body along their whole root at LOD%i', (lod) => {
    // Failure first (D1437): on a level root the second dorsal hung 21 mm clear at its rear corner, the anal
    // fin 30 mm and fifteen of the seventeen finlets up to 6 mm. Their front halves touched, so QA passed.
    const body = compiled(bluefin_tuna, lod).parts.find((p) => p.name === 'body')?.mesh;
    if (!body) throw new Error('no body');
    const least = (m: Mesh, up: 1 | -1, long: number): number =>
      Math.min(...rootDepths(m, body, up, root(m, long)));
    expect(least(dorsal1(lod), 1, 0.32)).toBeGreaterThan(0.01);
    expect(least(dorsal2(lod), 1, 0.199)).toBeGreaterThan(0.01);
    expect(least(anal(lod), -1, 0.199)).toBeGreaterThan(0.01);
    const rows = finlets(lod);
    expect(rows).toHaveLength(17);
    rows.forEach((m, i) => {
      // Nine on the back, eight below, shrinking from 62 to 38 mm.
      const [k, up] = i < 9 ? ([i / 8, 1] as const) : ([(i - 9) / 7, -1] as const);
      expect(least(m, up, (0.062 - 0.024 * k) * 0.74)).toBeGreaterThan(0.002);
    });
  });
});

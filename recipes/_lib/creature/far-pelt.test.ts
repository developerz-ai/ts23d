// The far animals' coat. Failure first (D1428): the far skin was mapped flat from each side on a mirrored
// band, and its triangles are wider than the band, so flank and neck were upright streaks; the legs lay on
// the blank strip and shone like rubber.
import { describe, expect, it } from 'bun:test';
import { cross, dmath, type Mesh, STRIP_H, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { brown_bear } from '../../brown_bear/brown_bear.ts';
import { fox } from '../../fox/fox.ts';
import { wolf } from '../../wolf/wolf.ts';
import { sleevesOf } from './far-limbs.ts';
import { PELT } from './far-pelt.ts';

const ANIMALS = [
  ['fox', fox],
  ['wolf', wolf],
  ['brown bear', brown_bear],
] as const;

const partOf = (asset: typeof fox, name: string): Mesh => {
  const m = compiled(asset, 2).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no ${name}`);
  return m;
};

/**
 * Share of a mesh's area whose picture is drawn out more than `most` times in one direction: from the
 * two lengths of the ellipse that a circle on the sheet becomes on the skin. `long` is how many times a
 * row is longer than it is high, in the metres it is painted at.
 */
function smeared(m: Mesh, long: number, most: number): number {
  let [bad, all] = [0, 0];
  const at = (v: number): Vec3 => [
    m.positions[v * 3] ?? 0,
    m.positions[v * 3 + 1] ?? 0,
    m.positions[v * 3 + 2] ?? 0,
  ];
  const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [i = 0, j = 0, k = 0] = [0, 1, 2].map((n) => m.indices[t + n] ?? 0);
    const [p, q] = [sub(at(j), at(i)), sub(at(k), at(i))];
    const area = dmath.norm(cross(p, q)) / 2;
    if (area < 1e-9) continue;
    const uv = (v: number): readonly [number, number] => [
      ((m.uvs[v * 2] ?? 0) - (m.uvs[i * 2] ?? 0)) * long,
      ((m.uvs[v * 2 + 1] ?? 0) - (m.uvs[i * 2 + 1] ?? 0)) / STRIP_H,
    ];
    const [[a, b], [c, d]] = [uv(j), uv(k)];
    all += area;
    const det = a * d - b * c;
    if (Math.abs(det) < 1e-9) {
      bad += area;
      continue;
    }
    // The skin's tangents along the row's two axes, and the longest and shortest way between them.
    const mix = (x: number, y: number): Vec3 => [
      (p[0] * x + q[0] * y) / det,
      (p[1] * x + q[1] * y) / det,
      (p[2] * x + q[2] * y) / det,
    ];
    const [u, v] = [mix(d, -b), mix(-c, a)];
    const [e, f, g] = [dot(u, u), dot(u, v), dot(v, v)];
    const root = Math.sqrt(Math.max(0, (e - g) * (e - g) + 4 * f * f));
    if (Math.sqrt((e + g + root) / Math.max(1e-12, e + g - root)) > most) bad += area;
  }
  return bad / all;
}

describe.each(ANIMALS)('the far %s', (_, asset) => {
  it('wears its coat undistorted, on body and head', () => {
    // A row holds 12 units along and, less its margins, one across.
    const long = 12 * (3 / 4);
    for (const name of ['body', 'head'])
      expect(partOf(asset, name).mapped?.map(({ id }) => id)).toContain(PELT);
    expect(smeared(partOf(asset, 'body'), long, 5)).toBeLessThan(0.2);
  });

  it('has locks on the trunk and plain strands down the legs', () => {
    const m = partOf(asset, 'body');
    const unit = (v: number): number => (((m.uvs[v * 2] ?? 0) % 1) + 1) % 1;
    const legs = new Set<number>();
    for (const { first, rings } of sleevesOf(m))
      for (let v = first; v < first + rings * 8; v++) {
        legs.add(v);
        expect(unit(v) * 12).toBeWithin(8.3, 11.7);
      }
    expect(legs.size).toBeGreaterThan(100);
    const trunk = Array.from({ length: Math.min(...legs) }, (_, v) => unit(v) * 12);
    expect(trunk.filter((u) => u > 8.3 && u < 11.7).length).toBe(0);
  });
});

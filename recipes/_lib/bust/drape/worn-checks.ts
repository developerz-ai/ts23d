// What the tests measure on a bust as it is built, its skin and its clothes together (not exported):
// skin that stands through the cloth over it, a sawn arm left bare, a collar with no neck in it.
// The outfits alone cannot tell: their cloth is whole over a form, whatever the skin does.

import { expect } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import { cross, dot, mul, norm, sub, type V } from '../kit.ts';
import { point, reach } from './dressed.ts';
import type { Form } from './form.ts';
import { deg, type Outfit } from './tailor.ts';

/** Cloth this near over the skin hides it, and this near under it is what it came through, metres
 *  (farther in lies the garment's other side). Skin less than `SHOWN` over cloth is under a pixel. */
const OVER = 0.05;
const SHOWN = 0.001;

/** The triangles of `m` whose corners all pass `on`. */
function only(m: Mesh, on: (p: V) => boolean): Mesh {
  const keep = Uint8Array.from({ length: m.positions.length / 3 }, (_, i) =>
    on(point(m, i)) ? 1 : 0,
  );
  const T = m.indices;
  return {
    ...m,
    indices: T.filter((_, i) => {
      const t = i - (i % 3);
      return [0, 1, 2].every((k) => keep[T[t + k] ?? 0]);
    }),
  };
}

/** The faces of `m` that look against `d`: what a ray along `d` comes in through. */
function facing(m: Mesh, d: V): Mesh {
  const T = m.indices;
  const looks = (t: number): boolean => {
    const [a, b, c] = [0, 1, 2].map((k) => point(m, T[t + k] ?? 0));
    return !!a && !!b && !!c && dot(norm(cross(sub(b, a), sub(c, a))), d) < -0.5;
  };
  return { ...m, indices: T.filter((_, i) => looks(i - (i % 3))) };
}

/** Skin above the cloth: vertices of `skin` with the outer face of `clothes` just under them, as
 *  millimetres round the body. `most` of them are looked at, spread over the shoulders and chest. */
export function poking(skin: Mesh, clothes: Mesh, form: Form, most = 300): string[] {
  let top = Number.NEGATIVE_INFINITY;
  for (let i = 2; i < clothes.positions.length; i += 3)
    top = Math.max(top, clothes.positions[i] ?? 0);
  const low = Array.from({ length: skin.positions.length / 3 }, (_, i) => i).filter(
    (i) => point(skin, i)[2] < top,
  );
  const step = Math.max(1, Math.floor(low.length / most));
  return low
    .filter((_, k) => k % step === 0)
    .flatMap((i) => {
      const p = point(skin, i);
      const { a, t } = form.locate(p);
      const n = form.normal(a, t);
      const d = mul(n, -1);
      // (Cheap first: only skin with some cloth under it, and none over it, asks which way that
      // cloth faces. A shirt's collar under a scarf may well lie under the skin.)
      if (reach(clothes, p, d) > OVER || reach(clothes, p, n) < OVER) return [];
      const proud = reach(facing(clothes, d), p, d);
      return proud > OVER || proud < SHOWN ? [] : [p.map((v) => Math.round(v * 1000)).join()];
    });
}

/** How far the skin runs on under the clothes, metres down from the neckline: an arm's sawn end lies
 *  a hand under it, so skin that stops a finger or two below has none to show. */
export function deepest(skin: Mesh, form: Form, outfit: Pick<Outfit, 'shows'>): number {
  let most = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < skin.positions.length / 3; i++) {
    const q = form.locate(point(skin, i));
    most = Math.max(most, (q.t - outfit.shows(q.a)) * form.length(q.a));
  }
  return most;
}

/** The largest flat vertical face either side, m²: a sawn arm's. */
export function sawn(m: Mesh): number {
  const by = new Map<number, number>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = point(m, m.indices[t] ?? 0);
    const n = cross(
      sub(point(m, m.indices[t + 1] ?? 0), a),
      sub(point(m, m.indices[t + 2] ?? 0), a),
    );
    const area = Math.sqrt(dot(n, n)) / 2;
    if (area < 1e-12 || Math.abs(n[1]) / (2 * area) < 0.985) continue;
    const plane = Math.round(a[1] / 0.002);
    by.set(plane, (by.get(plane) ?? 0) + area);
  }
  return Math.max(0, ...by.values());
}

/** Round a collar that stands up the neck: how many ways one looks down past its rim, and those of
 *  them (degrees) with no neck inside. */
export function necks(skin: Mesh, clothes: Mesh, form: Form): { stand: number; empty: number[] } {
  const empty: number[] = [];
  let stand = 0;
  for (let d = -180; d < 180; d += 15) {
    const a = deg(d);
    // Cloth 2 % up the neck, standing off it; the neck is a finger or two inside.
    const [from, inward] = [form.off(a, -0.02, 0.04), mul(form.normal(a, -0.02), -1)];
    if (reach(clothes, from, inward) > 0.04) continue;
    stand++;
    if (reach(skin, from, inward) > 0.08) empty.push(d);
  }
  return { stand, empty };
}

/** `skin` without its neck: what lies within a hand of the neck's root. */
const neckless = (skin: Mesh, form: Form): Mesh => {
  const root = form.at(0, 0)[2];
  return only(skin, (p) => p[2] > root + 0.09);
};

/** `m` grown along its normals, metres. */
const swollen = (m: Mesh, by: number): Mesh => ({
  ...m,
  positions: m.positions.map((v, i) => v + by * (m.normals[i] ?? 0)),
});

/** Fails on skin through the cloth (D61), on an arm's sawn end or a chest left under it (D579), and
 *  on a collar with no neck in it: skin and clothes as built, on the form both were cut on.
 *  Returns how many ways the collar stands (0: this outfit has none that does). */
export function expectWorn(
  name: string,
  skin: Mesh,
  clothes: Mesh,
  form: Form,
  outfit: Pick<Outfit, 'shows'>,
): number {
  const { stand, empty } = necks(skin, clothes, form);
  expect({ name, through: poking(skin, clothes, form), empty }).toEqual({
    name,
    through: [],
    empty: [],
  });
  expect([name, deepest(skin, form, outfit) < 0.045]).toEqual([name, true]);
  // The checks see what they are for: a body two fingers too large, and a head with no neck.
  expect([name, poking(swollen(skin, 0.02), clothes, form).length > 5]).toEqual([name, true]);
  expect([name, necks(neckless(skin, form), clothes, form).empty.length]).toEqual([name, stand]);
  return stand;
}

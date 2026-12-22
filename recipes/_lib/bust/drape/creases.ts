// The folds of an outfit as declared creases: every valley and the foot of every ridge lies on a
// line the outfit drew (tailor.ts `folded`), and every hem is cloth turned under along a piece's
// open edge, so the regions are strung along those lines and nothing else is excused. With them the
// edge of the skin, cut off a finger under the neckline where no one sees it.

import { createRng, type IntendedCrease, type Mesh } from '@developerz.ai/ts23d';
import { creaseCurve } from '../creases.ts';
import { len, sub, type V } from '../kit.ts';
import type { Form } from './form.ts';
import type { Outfit } from './tailor.ts';

/** Only a piece this dense is read as sculpted by QA `connections`. */
const DENSE = 1500;
const HEM = 0.016;

/** Points along a mesh's open edges, one every `step` metres at most. */
function openEdge(m: Mesh, step: number): V[] {
  const count = new Map<string, number>();
  const key = (a: number, b: number): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const each = (f: (a: number, b: number) => void): void => {
    for (let t = 0; t < m.indices.length; t += 3)
      for (let e = 0; e < 3; e++) f(m.indices[t + e] ?? 0, m.indices[t + ((e + 1) % 3)] ?? 0);
  };
  each((a, b) => count.set(key(a, b), (count.get(key(a, b)) ?? 0) + 1));
  const out: V[] = [];
  each((a, b) => {
    if (count.get(key(a, b)) !== 1) return;
    const p: V = [
      m.positions[a * 3] ?? 0,
      m.positions[a * 3 + 1] ?? 0,
      m.positions[a * 3 + 2] ?? 0,
    ];
    if (out.every((q) => len(sub(p, q)) > step)) out.push(p);
  });
  return out;
}

export function clothCreases(
  outfit: Outfit,
  form: Form,
  s: number,
  o: {
    readonly part?: string;
    readonly skin?: readonly string[];
    readonly move?: (p: V) => V;
  } = {},
): IntendedCrease[] {
  const part = o.part ?? 'clothes';
  const move = o.move ?? ((p: V): V => p);
  const out: IntendedCrease[] = [];
  let i = 0;
  const pieces = outfit.pieces({
    form,
    lod: 0,
    s,
    rng: createRng(1),
    pick: (v) => v[0],
    note: (line, width) => {
      out.push(
        ...creaseCurve(
          `fold${i++}`,
          part,
          line.map(move),
          width + 0.008,
          'a fold of the cloth: its valley, or the foot of its ridge',
        ),
      );
    },
  });
  pieces.forEach(({ mesh }, k) => {
    if (mesh.indices.length / 3 < DENSE) return;
    openEdge(mesh, HEM * s * 0.75).forEach((p, j) => {
      const why = 'cloth turned under along its hem';
      out.push(...creaseCurve(`hem${k}_${j}`, part, [move(p)], HEM * s, why));
    });
  });
  const cut = Array.from({ length: 49 }, (_, k): V => {
    const a = (k / 48) * 2 * Math.PI;
    return move(form.at(a, outfit.shows(a) + (0.012 * s) / form.length(a)));
  });
  for (const skin of o.skin ?? [])
    out.push(
      ...creaseCurve(
        `skin_edge_${skin}`,
        skin,
        cut,
        0.018 * s,
        'the skin’s edge, under the clothes',
      ),
    );
  return out;
}

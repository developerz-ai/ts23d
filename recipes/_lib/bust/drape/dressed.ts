// Dressed busts, each outfit cut on its own form, for the tests that look at all of them
// (outfits.test.ts, sewing.test.ts name the recipes), and a ray against a mesh.

import { createRng, type Mesh } from '@developerz.ai/ts23d';
import type { FaceBust } from '../../face/bust.ts';
import { faceHead } from '../../face/head.ts';
import { torsoForm } from '../../face/torso-form.ts';
import { type BustRecipe, bustEdits } from '../bust.ts';
import { bustForm } from '../draped.ts';
import { cross, dot, sub, type V } from '../kit.ts';
import type { Form } from './form.ts';
import type { Outfit, Piece } from './tailor.ts';

export const point = (m: Mesh, i: number): V => [
  m.positions[i * 3] ?? 0,
  m.positions[i * 3 + 1] ?? 0,
  m.positions[i * 3 + 2] ?? 0,
];

/** Metres from `from` along `d` (unit) to the mesh, or infinity. */
export function reach(m: Mesh, from: V, d: V): number {
  let best = Number.POSITIVE_INFINITY;
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = point(m, m.indices[t] ?? 0);
    const u = sub(point(m, m.indices[t + 1] ?? 0), a);
    const v = sub(point(m, m.indices[t + 2] ?? 0), a);
    const h = cross(d, v);
    const det = dot(u, h);
    if (Math.abs(det) < 1e-14) continue;
    const s = sub(from, a);
    const x = dot(s, h) / det;
    if (x < 0 || x > 1) continue;
    const q = cross(s, u);
    const y = dot(d, q) / det;
    if (y < 0 || x + y > 1) continue;
    const r = dot(v, q) / det;
    if (r > 0 && r < best) best = r;
  }
  return best;
}

export interface Dressed {
  readonly name: string;
  readonly form: Form;
  readonly outfit: Outfit;
  /** The pieces at a LOD; `note` hears of every fold line. */
  readonly pieces: (
    lod: 0 | 1 | 2,
    note?: (line: readonly V[], width: number) => void,
  ) => readonly Piece[];
}

/** Sculpted busts by name with their outfits, then the face library's, forms at far-LOD detail. */
export function dressedBusts(
  heads: readonly (readonly [string, BustRecipe, Outfit])[],
  faces: Readonly<Record<string, FaceBust>>,
): Dressed[] {
  const one = (name: string, form: Form, outfit: Outfit, s: number): Dressed => ({
    name,
    form,
    outfit,
    pieces: (lod, note) =>
      outfit.pieces({
        form,
        lod,
        s,
        rng: createRng(1),
        pick: (v) => v[lod],
        ...(note ? { note } : {}),
      }),
  });
  return [
    ...heads.map(([name, b, outfit]) =>
      one(name, bustForm(b, bustEdits(b, 2, 1).skin.field), outfit, b.spec.H / 0.23),
    ),
    ...Object.entries(faces).map(([name, b]) => {
      const head = faceHead(b.character, createRng(1).fork('face'));
      const form = torsoForm(head, b.character.race.body.shoulders, b.outfit.inset);
      return one(`face_${name}`, form, b.outfit, head.scale);
    }),
  ];
}

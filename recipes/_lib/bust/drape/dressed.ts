// Dressed busts, each outfit cut on its own form, for the tests that look at all of them
// (outfits.test.ts names the recipes), and a ray against a mesh.

import { createRng, type Mesh } from '@developerz.ai/ts23d';
import type { FaceBust } from '../../face/bust.ts';
import { faceHead } from '../../face/head.ts';
import { torsoForm } from '../../face/torso-form.ts';
import { type BustRecipe, bustEdits } from '../bust.ts';
import { bustForm } from '../draped.ts';
import type { V } from '../kit.ts';
import type { Form } from './form.ts';
import type { Outfit, Piece } from './tailor.ts';

export const point = (m: Mesh, i: number): V => [
  m.positions[i * 3] ?? 0,
  m.positions[i * 3 + 1] ?? 0,
  m.positions[i * 3 + 2] ?? 0,
];

/** Metres from `from` along `d` (unit) to the mesh, or infinity. */
export function reach(m: Mesh, from: V, d: V): number {
  const P = m.positions;
  let best = Number.POSITIVE_INFINITY;
  // (Number by number: thousands of rays, each against every triangle of an outfit.)
  const [dx, dy, dz] = d;
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = (m.indices[t] ?? 0) * 3;
    const b = (m.indices[t + 1] ?? 0) * 3;
    const c = (m.indices[t + 2] ?? 0) * 3;
    const ax = P[a] ?? 0;
    const ay = P[a + 1] ?? 0;
    const az = P[a + 2] ?? 0;
    const ux = (P[b] ?? 0) - ax;
    const uy = (P[b + 1] ?? 0) - ay;
    const uz = (P[b + 2] ?? 0) - az;
    const vx = (P[c] ?? 0) - ax;
    const vy = (P[c + 1] ?? 0) - ay;
    const vz = (P[c + 2] ?? 0) - az;
    const hx = dy * vz - dz * vy;
    const hy = dz * vx - dx * vz;
    const hz = dx * vy - dy * vx;
    const det = ux * hx + uy * hy + uz * hz;
    if (Math.abs(det) < 1e-14) continue;
    const sx = from[0] - ax;
    const sy = from[1] - ay;
    const sz = from[2] - az;
    const x = (sx * hx + sy * hy + sz * hz) / det;
    if (x < 0 || x > 1) continue;
    const qx = sy * uz - sz * uy;
    const qy = sz * ux - sx * uz;
    const qz = sx * uy - sy * ux;
    const y = (dx * qx + dy * qy + dz * qz) / det;
    if (y < 0 || x + y > 1) continue;
    const r = (vx * qx + vy * qy + vz * qz) / det;
    if (r > 0 && r < best) best = r;
  }
  return best;
}

export interface Dressed {
  readonly name: string;
  readonly form: Form;
  readonly outfit: Outfit;
  /** The pieces at a LOD (the same ones each time it is asked); `note` hears of every fold line. */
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
  const one = (name: string, form: Form, outfit: Outfit, s: number): Dressed => {
    const made = new Map<number, readonly Piece[]>();
    const pieces: Dressed['pieces'] = (lod, note) => {
      const seen = note ? undefined : made.get(lod);
      if (seen) return seen;
      const rng = createRng(1);
      const cut = outfit.pieces({
        form,
        lod,
        s,
        rng,
        pick: (v) => v[lod],
        ...(note ? { note } : {}),
      });
      made.set(lod, cut);
      return cut;
    };
    return { name, form, outfit, pieces };
  };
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

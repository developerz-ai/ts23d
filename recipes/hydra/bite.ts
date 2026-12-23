// The bite on the right flank, taken from a rival's jaws and half healed: two bows of torn gashes,
// one from the upper teeth and one from the lower, each a scabbed trough between raised lips. Painted
// on the skin alone it was a pink ring: the trunk has a corner every five centimetres, a tooth's tear
// is three wide.

import {
  type BodyPlanDefinition,
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  stripRect,
  type Vec3,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { C, lerp, noise3 } from './skin.ts';

type Kit = Parameters<NonNullable<BodyPlanDefinition['detail']>>[2];

/** Middle of the bite on the trunk, and the half-axes of the ring its teeth leave, metres. */
export const BITE: { readonly at: Vec3; readonly along: number; readonly up: number } = {
  at: [0.12, -0.72, 1.02],
  along: 0.27,
  up: 0.19,
};

const SCAB = hex('#2b100c');
const RAW = hex('#5a1f18');
const LIP = hex('#b59a83');

/** One tear: place on the ring (radians), length and width, metres. */
interface Tear {
  readonly on: number;
  readonly length: number;
  readonly width: number;
}

/** Upper jaw and lower jaw, the long eye teeth at the front; a gap at both corners of the mouth. */
const TEARS: readonly Tear[] = [
  { on: 0.35, length: 0.13, width: 0.03 },
  { on: 0.8, length: 0.26, width: 0.046 },
  { on: 1.22, length: 0.16, width: 0.032 },
  { on: 1.66, length: 0.2, width: 0.038 },
  { on: 2.15, length: 0.12, width: 0.026 },
  { on: 3.8, length: 0.11, width: 0.026 },
  { on: 4.3, length: 0.17, width: 0.034 },
  { on: 4.8, length: 0.13, width: 0.028 },
  { on: 5.3, length: 0.21, width: 0.04 },
];

/** Where on the trunk's own coordinates a point of the bite lies. */
function onTrunk(kit: Kit): (dx: number, dz: number) => { p: Vec3; n: Vec3 } {
  let best = { u: 0.5, angle: 0, d: Infinity };
  for (let i = 0; i <= 40; i++)
    for (let k = 0; k < 48; k++) {
      const [u, angle] = [0.1 + (i / 40) * 0.8, (k / 48) * Math.PI * 2];
      const { p } = kit.surface('body', u, angle);
      const d = dmath.hypot(p[0] - BITE.at[0], p[1] - BITE.at[1], p[2] - BITE.at[2]);
      if (d < best.d) best = { u, angle, d };
    }
  const { u, angle } = best;
  // Metres along and up the flank, per unit of each coordinate.
  const [e, f] = [0.02, 0.05];
  const at = (du: number, da: number): Vec3 => kit.surface('body', u + du, angle + da).p;
  const perU = ((at(e, 0)[0] ?? 0) - (at(-e, 0)[0] ?? 0)) / (2 * e);
  const perA = ((at(0, f)[2] ?? 0) - (at(0, -f)[2] ?? 0)) / (2 * f);
  return (dx, dz) => kit.surface('body', u + dx / perU, angle + dz / perA);
}

/** The torn ring. LOD2 keeps each tear as four triangles of raw skin, wider than it is: without them the
 *  far hydra's flank had healed. */
export function biteWound(kit: Kit, lod: 0 | 1 | 2): Mesh {
  const skin = onTrunk(kit);
  const b = new MeshBuilder();
  const r = stripRect('plain');
  const uv: [number, number] = [(r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2];
  const N = [8, 3, 2][lod] ?? 2;
  const broad = lod === 2 ? 1.7 : 1;
  // Across a tear: foot in the skin, lip, wall, floor, and back.
  const across = [
    [-1.7, -1.05, -0.72, 0, 0.72, 1.05, 1.7],
    [-1.6, -0.9, 0, 0.9, 1.6],
    [-0.79, 0.79],
  ][lod] ?? [-0.79, 0.79];
  TEARS.forEach((t, id) => {
    const [cx, cz] = [BITE.along * dmath.cos(t.on), BITE.up * dmath.sin(t.on)];
    // Drawn towards the middle as the jaws closed, and all of them back as the animal tore loose.
    const way = dmath.atan2(cz * 0.8, 0.16 + 0.3 * cx * Math.sign(cz));
    const [ux, uz] = [dmath.cos(way), dmath.sin(way)];
    const grid = Array.from({ length: N + 1 }, (_, i) => {
      const s = (i / N) * 2 - 1;
      const bend = 0.14 * t.length * (s * s - 0.4);
      const open = Math.sqrt(Math.max(0, 1 - s * s * 0.985));
      return across.map((v) => {
        const rough = 1 + 0.5 * (noise3([id * 7.3 + s * 3.1, v * 2.3, 1.7]) - 0.5);
        const w = (v * t.width * broad * 0.5 * open + bend) * rough;
        const l = s * t.length * 0.5;
        const q = skin(cx + ux * l - uz * w, cz + uz * l + ux * w);
        const a = Math.abs(v);
        // Far, both ends of a tear dip into the flank, whose chords lie up to 4 cm under the near skin.
        const far = Math.abs(s) > 0.9 ? -0.06 : 0.008;
        const near = a > 1.5 ? -0.006 : a > 0.8 ? 0.012 * open + 0.002 : a > 0.5 ? 0.0045 : 0.003;
        const lift = lod === 2 ? far : near;
        const base = lerp(lerp(C.flank, C.ochre, 0.4), C.scarDeep, 0.5);
        const color =
          a > 1.5
            ? base
            : a > 0.8
              ? lerp(base, LIP, 0.4)
              : lerp(SCAB, RAW, id % 3 === 0 ? 0.6 : 0.15);
        const p: Vec3 = [q.p[0] + q.n[0] * lift, q.p[1] + q.n[1] * lift, q.p[2] + q.n[2] * lift];
        return { p, n: q.n, id: b.vertex({ p, n: q.n, uv, color }) };
      });
    });
    for (let i = 0; i < N; i++)
      for (let j = 0; j + 1 < across.length; j++) {
        const [p, q, s, o] = [
          grid[i]?.[j],
          grid[i + 1]?.[j],
          grid[i + 1]?.[j + 1],
          grid[i]?.[j + 1],
        ];
        if (!p || !q || !s || !o) continue;
        const e = (k: 0 | 1 | 2, x: Vec3): number => x[k] - p.p[k];
        const out =
          (e(1, q.p) * e(2, s.p) - e(2, q.p) * e(1, s.p)) * p.n[0] +
          (e(2, q.p) * e(0, s.p) - e(0, q.p) * e(2, s.p)) * p.n[1] +
          (e(0, q.p) * e(1, s.p) - e(1, q.p) * e(0, s.p)) * p.n[2];
        if (out > 0) b.quad(p.id, q.id, s.id, o.id);
        else b.quad(o.id, s.id, q.id, p.id);
      }
  });
  return kit.bindPieces(weightedNormals(b.build(), { hardAngle: 80 }), ['body']);
}

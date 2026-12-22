// Gate `inside-out`: a closed body whose faces all look inward, winding and normals alike, so
// `normals-winding` sees them agree. The trim sheet is drawn from both sides and hides it; where
// back faces are culled (a part's own texture set, an engine's one-sided material) the far wall
// shows instead of the skin. The signed volume tells: it is negative. A cavity (the bore of a
// hollow ball, a bubble a sculpt leaves inside) looks inward too, and rightly so: it lies inside
// another body.

import { type CompiledAsset, dmath } from '../core/index.ts';
import { assetShells, type Shell, weld } from './connections-shells.ts';
import { probeOf } from './contact-probe.ts';
import type { Finding, Gate } from './types.ts';

/** Points tried to tell a cavity from a body of its own. */
const TRIED = 60;

/** A point this near a skin lies on it, metres: which side a ray finds it on is chance. */
const ON_SKIN = 1e-5;

/** Smallest body judged, m² of skin: under a square millimetre there is nothing to see. */
const SPECK = 1e-6;
/** Volume ÷ area^1.5 beyond which a negative one is no rounding (a ball has 0.094). */
const INWARD = 1e-5;

/** A closed body, or nearly, whose signed volume is negative. Summed from its own first corner:
 *  about the world's origin, rounding decides the sign of a small body far away. What is open has a
 *  volume that depends on that corner, by as much as the hole's area times the way across: only a
 *  volume beyond it has a sign. A fine sheet counts as nearly closed by its edges, and has none. */
function inverted(s: Shell): boolean {
  if (!s.solid || s.area < SPECK) return false;
  const P = s.mesh.positions;
  const [ox = 0, oy = 0, oz = 0] = P;
  let six = 0;
  const open: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < P.length; i += 9) {
    const ax = (P[i] ?? 0) - ox;
    const ay = (P[i + 1] ?? 0) - oy;
    const az = (P[i + 2] ?? 0) - oz;
    const bx = (P[i + 3] ?? 0) - ox;
    const by = (P[i + 4] ?? 0) - oy;
    const bz = (P[i + 5] ?? 0) - oz;
    const cx = (P[i + 6] ?? 0) - ox;
    const cy = (P[i + 7] ?? 0) - oy;
    const cz = (P[i + 8] ?? 0) - oz;
    six += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    open[0] += ((by - ay) * (cz - az) - (bz - az) * (cy - ay)) / 2;
    open[1] += ((bz - az) * (cx - ax) - (bx - ax) * (cz - az)) / 2;
    open[2] += ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
  }
  const { min, max } = s.bounds;
  const across = dmath.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const unsure = (dmath.hypot(open[0], open[1], open[2]) * across) / 3;
  return six / 6 < -INWARD * s.area * Math.sqrt(s.area) - unsure;
}

/** Its faces agree on which side is out: neighbours run their shared edge opposite ways. Two sheets
 *  laid over each other, both facing up, close on their edges and enclose nothing. */
function oriented(s: Shell): boolean {
  const ids = weld(s.mesh);
  const seen = new Set<number>();
  for (let t = 0; t < ids.length; t += 3)
    for (let v = 0; v < 3; v++) {
      const a = ids[t + v] ?? 0;
      const b = ids[t + ((v + 1) % 3)] ?? 0;
      if (a === b) continue;
      const edge = a * ids.length + b;
      if (seen.has(edge)) return false;
      seen.add(edge);
    }
  return true;
}

/** `s` lies inside `host`, a sound solid, and may touch its skin: a bore ends at the mouth. */
function within(s: Shell, host: Shell): boolean {
  for (const k of [0, 1, 2] as const)
    if (host.bounds.min[k] > s.bounds.min[k] || host.bounds.max[k] < s.bounds.max[k]) return false;
  const P = s.mesh.positions;
  const q = probeOf(host);
  const step = Math.max(1, Math.floor(P.length / 9 / TRIED)) * 9;
  let deep = false;
  for (let i = 0; i < P.length; i += step) {
    const [x, y, z] = [P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0];
    if (q.distAt(x, y, z, ON_SKIN) <= ON_SKIN) continue;
    if (!q.insideAt(x, y, z)) return false;
    deep = true;
  }
  return deep;
}

export const insideOut: Gate = (asset: CompiledAsset): Finding[] => {
  const solid = assetShells(asset).filter((s) => s.solid);
  const inward = solid.filter((s) => inverted(s) && oriented(s));
  if (inward.length === 0) return [];
  const sound = solid.filter((s) => !inward.includes(s));
  const found = new Map<string, { bodies: number; tris: number; first: Shell }>();
  for (const s of inward) {
    if (sound.some((h) => within(s, h))) continue;
    const tris = s.mesh.indices.length / 3;
    const f = found.get(s.part);
    if (f) {
      f.bodies++;
      f.tris += tris;
    } else found.set(s.part, { bodies: 1, tris, first: s });
  }
  return [...found].map(([part, { bodies, tris, first }]) => ({
    gate: 'inside-out',
    code: 'T3D_QA_INSIDE_OUT',
    part,
    message: `'${part}': ${bodies === 1 ? 'a closed body' : `${bodies} closed bodies`} (${tris} triangles) with every face looking inward, the first at (${first.centroid.map((v) => v.toFixed(2)).join(', ')}) m: where back faces are culled its far wall shows, not its skin`,
    fix: 'turn the body: swap two indices of every triangle, and negate the normals that look inward too (after a mirror by hand, x → −x, they are right already). Usual cause: a lathe profile that runs down the axis instead of up, often one written for the left side and negated for the right',
  }));
};

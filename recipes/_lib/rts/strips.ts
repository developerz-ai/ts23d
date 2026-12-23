// Saltmarch materials. Assets are authored in flat role colours (BONE, CLOTH, IRON…); `restrip` moves
// each role onto a real library strip (ceramic, canvas, leather, painted or cast steel, brass, oak,
// stone) with the vertex colour that strip wants.

import {
  hex,
  type Mesh,
  mappedOnto,
  type StripId,
  spanOf,
  stripAtV,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';

/** One authoring colour → a strip (+ the vertex colour it wants; default: keep the colour). */
export interface Rule {
  readonly from: Vec3;
  readonly strip: StripId;
  readonly color?: Vec3;
}

/**
 * The vertex colour that makes a library strip (own albedo `stripHex`) read as `target`:
 * target ÷ strip albedo, per channel, capped at 1 (vertex colour only darkens).
 */
export function tintFor(stripHex: string, target: Vec3): Vec3 {
  const a = hex(stripHex);
  const t = (k: 0 | 1 | 2): number => Math.min(1, target[k] / Math.max(1e-3, a[k]));
  return [t(0), t(1), t(2)];
}

/** Library albedos (docs/architecture/materials.md) for `tintFor`. */
export const ALBEDO = {
  canvas: '#cbbea2',
  leather: '#7c5438',
  oak: '#a27b52',
  pine: '#d2b183',
  wood_weathered: '#9b968c',
  iron_cast: '#6c6966',
  rubber: '#2c2c2c',
  brass: '#f5e5ae',
} as const;

/**
 * A role colour on a strip: library strips that carry their own albedo get the tint that makes
 * them read as the role colour; painted strips (plastic, steel_painted, wood_painted) and the
 * greyscale classics take the role colour as the paint.
 */
export function role(from: Vec3, strip: StripId): Rule {
  const base = String(strip).split('~')[0] ?? '';
  const a = (ALBEDO as Readonly<Record<string, string>>)[base];
  return a ? { from, strip, color: tintFor(a, from) } : { from, strip };
}

const near = (m: Mesh, i: number, c: Vec3): boolean =>
  Math.abs((m.colors[i * 3] ?? 0) - c[0]) < 2e-3 &&
  Math.abs((m.colors[i * 3 + 1] ?? 0) - c[1]) < 2e-3 &&
  Math.abs((m.colors[i * 3 + 2] ?? 0) - c[2]) < 2e-3;

/** Move a vertex from the authoring `plain` row onto `to` (V row shift, U rescaled by span).
 *  Vertices already on a chosen strip (iron_rust links, stone plinth) stay where they are. */
function move(uvs: Float32Array, i: number, to: StripId): void {
  const v = uvs[i * 2 + 1] ?? 0;
  // A V exactly on the row's top edge belongs to it too (stripAtV would say the next row).
  const from = stripAtV(v) === 'plain' || stripAtV(v - 1e-6) === 'plain' ? 'plain' : null;
  if (!from) return;
  const a = stripRect(from);
  const b = stripRect(to);
  uvs[i * 2] = b.u0 + (((uvs[i * 2] ?? 0) - a.u0) * spanOf(from)) / spanOf(to);
  uvs[i * 2 + 1] = b.v0 + (v - a.v0);
}

/**
 * Every vertex whose colour matches a rule goes onto that rule's strip; `rest` (optional) takes
 * every unmatched vertex. Geometry and triangle counts are unchanged.
 */
export function restrip(m: Mesh, rules: readonly Rule[], rest?: StripId): Mesh {
  const uvs = new Float32Array(m.uvs);
  const colors = new Float32Array(m.colors);
  const used = new Set<StripId>();
  const n = m.positions.length / 3;
  for (let i = 0; i < n; i++) {
    const rule = rules.find((r) => near(m, i, r.from));
    const to = rule?.strip ?? rest;
    if (!to) continue;
    used.add(to);
    move(uvs, i, to);
    if (rule?.color) colors.set(rule.color, i * 3);
  }
  // The mesh says which materials it wears: a row alone names a different one in every asset.
  return mappedOnto({ ...m, uvs, colors }, ...used);
}

/** The whole mesh on one strip, optionally recoloured (`color`) — a one-material part. */
export const onStrip = (m: Mesh, strip: StripId, color?: Vec3): Mesh => {
  const out = restrip(m, [], strip);
  if (!color) return out;
  const colors = new Float32Array(out.colors.length);
  for (let i = 0; i < colors.length; i += 3) colors.set(color, i);
  return { ...out, colors };
};

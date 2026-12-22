// Gate: moving parts never cut through anything. Each motion root (a spinning wheel/axle group, a
// rotor, a sliding crosshead) is swept through its whole motion; any other part whose surface goes
// deeper than CLASH_EPS into that swept volume fails — wheel vs fender, prop vs cowling, rod vs frame.
// Spins sweep a solid of revolution (clash-sweep.ts); sways sweep only the sector they travel,
// resolved to millimetres (clash-sector.ts); slides use the moving mesh's bounds extended along the stroke (one
// side only for `oneWay`); orbits, cranks and pistons carry the body's box along their real path
// (clash-path.ts). Static parts are sampled every STEP, plus sections through any thin band the
// sweep fills (clash-section.ts), so a 2 cm blade between two samples is still seen.

import {
  type Bounds,
  type CompiledAsset,
  dmath,
  type Mesh,
  merge,
  type Part,
  type Vec3,
  worldMeshes,
  worldTransforms,
} from '../core/index.ts';
import { pathVolume } from './clash-path.ts';
import { sectionSamples } from './clash-section.ts';
import { sectorVolume } from './clash-sector.ts';
import { shave, spinVolume, type Volume } from './clash-sweep.ts';
import { samplePoints } from './geometry.ts';
import { meshBounds } from './geometry-cache.ts';
import { CLASH_EPS, type Finding, type Gate } from './types.ts';

/** Sample spacing on the static parts (m), and the face-interior lattice cap per triangle: 400
 *  points keep a 3.6 m panel triangle at ≤ 7 cm spacing, so a 10 cm rotor blade through its
 *  middle lands samples (a big triangle costs up to 400 inside-tests; most are below 10 cm). */
const STEP = 0.1;
const INTERIOR = 400;

/** `root` and every part below it: what its motion moves. */
export function subtree(parts: readonly Part[], root: string): Set<string> {
  const out = new Set([root]);
  for (const p of parts) if (p.parent && out.has(p.parent)) out.add(p.name);
  return out;
}

function slideVolume(mesh: Mesh, offset: Vec3, oneWay = false): Volume {
  const b = meshBounds(mesh);
  // Two-sided strokes reach ±offset; one-way strokes reach rest..rest + offset.
  const neg = (k: number): number =>
    oneWay ? Math.min(0, offset[k] ?? 0) : -Math.abs(offset[k] ?? 0);
  const pos = (k: number): number =>
    oneWay ? Math.max(0, offset[k] ?? 0) : Math.abs(offset[k] ?? 0);
  // Shave each face by CLASH_EPS, but never the body's own thickness away (a 2 cm door leaf).
  const eps = [0, 1, 2].map((k) => shave((b.max[k] ?? 0) - (b.min[k] ?? 0)));
  const lo = [0, 1, 2].map((k) => (b.min[k] ?? 0) + neg(k) + (eps[k] ?? 0));
  const hi = [0, 1, 2].map((k) => (b.max[k] ?? 0) + pos(k) - (eps[k] ?? 0));
  const spans = [0, 1, 2].map((k) => (hi[k] ?? 0) - (lo[k] ?? 0));
  const thin = spans.indexOf(Math.min(...spans));
  const dir: Vec3 = [thin === 0 ? 1 : 0, thin === 1 ? 1 : 0, thin === 2 ? 1 : 0];
  return {
    min: [lo[0] ?? 0, lo[1] ?? 0, lo[2] ?? 0],
    max: [hi[0] ?? 0, hi[1] ?? 0, hi[2] ?? 0],
    band: { dir, lo: lo[thin] ?? 0, hi: hi[thin] ?? 0 },
    inside: (x, y, z) => [x, y, z].every((v, k) => v > (lo[k] ?? 0) && v < (hi[k] ?? 0)),
  };
}

/** The box of `b` meets the volume's. */
const reaches = (b: Bounds, v: Volume): boolean =>
  b.min[0] <= v.max[0] &&
  b.min[1] <= v.max[1] &&
  b.min[2] <= v.max[2] &&
  b.max[0] >= v.min[0] &&
  b.max[1] >= v.min[1] &&
  b.max[2] >= v.min[2];

/** The samples of a static part that lie in the box of the volume, xyz after xyz. */
function samplesNear(mesh: Mesh, v: Volume): Float64Array {
  const { min, max } = v;
  const out: number[] = [];
  for (const pts of [
    samplePoints(mesh, STEP, 4, INTERIOR),
    v.band ? sectionSamples(mesh, v.band) : [],
  ])
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i] ?? 0;
      const y = pts[i + 1] ?? 0;
      const z = pts[i + 2] ?? 0;
      if (x < min[0] || x > max[0] || y < min[1] || y > max[1] || z < min[2] || z > max[2])
        continue;
      out.push(x, y, z);
    }
  return Float64Array.from(out);
}

export const clashes: Gate = (asset: CompiledAsset): Finding[] => {
  const meshes = worldMeshes(asset.parts);
  const xf = worldTransforms(asset.parts);
  const findings: Finding[] = [];
  // A tread runs round inside its own outline: nothing to sweep.
  for (const root of asset.parts.filter((p) => p.motion && p.motion.kind !== 'tread')) {
    const moving = subtree(asset.parts, root.name);
    const body = merge([...moving].flatMap((n) => meshes.get(n) ?? []));
    const t = xf.get(root.name);
    if (!t || body.indices.length === 0 || !root.motion || root.motion.kind === 'tread') continue;
    const c = dmath.cos(t.yaw);
    const s = dmath.sin(t.yaw);
    const rot = (v: Vec3): Vec3 => [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
    const m = root.motion;
    const peak = m.kind === 'sway' ? (m.degrees * Math.PI) / 180 : 0;
    const vol =
      m.kind === 'orbit' || m.kind === 'crank' || m.kind === 'piston'
        ? pathVolume(body, t.origin, t.yaw, m)
        : m.kind === 'slide'
          ? slideVolume(body, rot(m.offset), m.oneWay)
          : m.kind === 'sway' && (m.oneWay ? peak : 2 * peak) < Math.PI * 2
            ? sectorVolume(body, t.origin, rot(m.axis), m.oneWay ? [0, peak] : [-peak, peak])
            : spinVolume(body, t.origin, rot(m.axis));
    const still = [...meshes].filter(
      ([name, mesh]) =>
        !moving.has(name) && !root.clearOf?.includes(name) && reaches(meshBounds(mesh), vol),
    );
    // A volume that wants to know all it will be asked is told first, and the samples are kept for
    // it; the others see one part's at a time.
    const told = vol.expect && still.map(([, mesh]) => samplesNear(mesh, vol));
    for (const pts of told ?? []) vol.expect?.(pts);
    for (const [i, [name, mesh]] of still.entries()) {
      const pts = told?.[i] ?? samplesNear(mesh, vol);
      let hits = 0;
      for (let k = 0; k < pts.length; k += 3)
        if (vol.inside(pts[k] ?? 0, pts[k + 1] ?? 0, pts[k + 2] ?? 0)) hits++;
      if (hits > 0) {
        findings.push({
          gate: 'clashes',
          code: 'T3D_QA_CLASHES',
          part: name,
          message: `'${name}' cuts into the swept ${root.motion.kind} of '${root.name}' (${hits} sample${hits === 1 ? '' : 's'} deeper than ${CLASH_EPS * 100} cm, or a quarter of a thinner body)`,
          fix: `move/trim '${name}' or '${root.name}' for running clearance; if they are meant to interlock (an axle through its bearing), list it: clearOf: ['${name}'] on '${root.name}'`,
        });
      }
    }
  }
  return findings;
};

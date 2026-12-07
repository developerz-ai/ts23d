// QA `cad` (plan 2026/12/07/101 slice 04): a part tessellated by a CAD kernel is a valid solid at
// this LOD, so an agent can trust it without looking. Per part that carries CAD evidence:
//   open      — every edge is used by exactly two triangles and every vertex has one fan of faces
//               (T3D_CAD_OPEN: a gap, a fin, or two bodies touching at a corner)
//   crossing  — no two triangles cross or overlap in one plane (T3D_CAD_SELF_INTERSECT)
//   winding   — every edge is walked once each way and each closed shell encloses a volume signed
//               by its nesting: positive for a body, negative for a cavity (T3D_CAD_WINDING: a
//               reversed face, or a shell inside out)
//   deviation — the kernel's measured deviation ≤ its declared chord tolerance + 5 %
//               (T3D_CAD_DEVIATION), and the evidence is this LOD's
// Selection is by a part field, as `model` selects by `textures`: a part is CAD-sourced when it
// carries `cad` evidence (the `cad` neural cache entry's record, plan 101 slice 05 sets it).
// Parts without it are never checked.

import type { CadEvidence, CompiledAsset, Lod, Part } from '../core/index.ts';
import { solidCensus } from './cad-mesh.ts';
import type { Finding, Gate } from './types.ts';

/** Measured deviation may exceed the chord tolerance by this factor (the kernel samples it). */
export const DEVIATION_SLACK = 1.05;

const finding = (code: string, part: string, message: string, fix: string): Finding => ({
  gate: 'cad',
  code,
  part,
  message: `${code} ${message}`,
  fix,
});

const mm = (m: number): string => `${(m * 1000).toFixed(3)} mm`;
const rerun = (e: CadEvidence): string =>
  e.key ? `\`t3d neural run\` (cad job ${e.key})` : '`t3d neural run`';

function deviationFindings(name: string, lod: Lod, e: CadEvidence): Finding[] {
  if (e.lod !== lod)
    return [
      finding(
        'T3D_CAD_DEVIATION',
        name,
        `part '${name}' carries LOD${e.lod} evidence at LOD${lod}: its deviation is unchecked`,
        `pass the record's \`lod${lod}\` entry (record.cad.lods.lod${lod}, request.tolerance.lod${lod}) with this LOD's mesh`,
      ),
    ];
  // A NaN, infinite, negative or missing number fails instead of passing.
  if (
    Number.isFinite(e.chord) &&
    Number.isFinite(e.deviation) &&
    e.chord > 0 &&
    e.deviation >= 0 &&
    e.deviation <= e.chord * DEVIATION_SLACK
  )
    return [];
  return [
    finding(
      'T3D_CAD_DEVIATION',
      name,
      `part '${name}' LOD${lod} deviates ${mm(e.deviation)} from the solid; chord tolerance ${mm(e.chord)} (+${Math.round((DEVIATION_SLACK - 1) * 100)} %)`,
      `the kernel exceeded its chord tolerance: re-run ${rerun(e)}; if it persists, lower the angular deflection for LOD${lod} (chord and deviation must be finite, the chord > 0)`,
    ),
  ];
}

function solidFindings(p: Part, e: CadEvidence): Finding[] {
  if (!p.mesh || p.mesh.indices.length < 3)
    return [
      finding(
        'T3D_CAD_OPEN',
        p.name,
        `part '${p.name}' carries CAD evidence but has no triangles`,
        `import the cad job's LOD mesh into the part (re-run ${rerun(e)} if the output is empty)`,
      ),
    ];
  const s = solidCensus(p.mesh);
  const out: Finding[] = [];
  const closed = s.open === 0 && s.nonManifold === 0 && s.pinched === 0;
  if (!closed)
    out.push(
      finding(
        'T3D_CAD_OPEN',
        p.name,
        `part '${p.name}': ${s.open} open edge(s) (one triangle), ${s.nonManifold} non-manifold edge(s) (three or more) and ${s.pinched} non-manifold vertex(es) (separate fans of faces meet at one point): the tessellated solid is not a watertight 2-manifold`,
        'the solid has a gap the kernel tessellated open, or bodies touching only along an edge or at a corner: check the step program for a zero-thickness face, a failed boolean or two solids that just touch (fuse them with overlap, or keep them apart; the adapter report names the step); raise the tolerance only if the open edges are sliver-thin',
      ),
    );
  if (s.crossings.count > 0) {
    const at = s.crossings.at?.map((v) => v.toFixed(3)).join(', ') ?? '';
    out.push(
      finding(
        'T3D_CAD_SELF_INTERSECT',
        p.name,
        `part '${p.name}': ${s.crossings.count} triangle pair(s) cross or overlap in one plane, the first near [${at}] (part frame)`,
        `two bodies were combined without a boolean union (or touch face to face), a sweep or loft folds through itself, or a thin wall's two sides were tessellated through each other: fuse overlapping or touching bodies with a boolean step, keep a sweep's bend radius above its profile, or lower this LOD's chord / angle; then re-run ${rerun(e)}`,
      ),
    );
  }
  if (s.reversed > 0 || (closed && s.inverted > 0))
    out.push(
      finding(
        'T3D_CAD_WINDING',
        p.name,
        s.reversed > 0
          ? `part '${p.name}': ${s.reversed} edge(s) are walked the same way by both their triangles: a face is wound backwards`
          : s.shells === 1
            ? `part '${p.name}' encloses ${s.volume.toExponential(2)} m³: the closed shell is inside out`
            : `part '${p.name}': ${s.inverted} of ${s.shells} closed shells are inside out for their nesting (a body wound inward, or a cavity wound outward)`,
        `the kernel wrote a reversed face (a shell sewn inside out, or a face orientation the export dropped): fix the solid in the step program and re-run ${rerun(e)}; do not flip triangles in code`,
      ),
    );
  return out;
}

/** CAD findings for the parts `evidenceOf` names (the registered gate reads the part's `cad`). */
export function cadFindings(
  asset: CompiledAsset,
  evidenceOf: (p: Part) => CadEvidence | undefined,
): Finding[] {
  return asset.parts.flatMap((p) => {
    const e = evidenceOf(p);
    return e ? [...solidFindings(p, e), ...deviationFindings(p.name, asset.lod, e)] : [];
  });
}

/** Every part carrying CAD evidence; the rest are never checked. */
export const cad: Gate = (asset) => cadFindings(asset, (p) => p.cad);

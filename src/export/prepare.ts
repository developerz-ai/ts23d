// A compiled LOD made ready for writing: worn parts split, merged to pivots (or kept as they are),
// normals of length 1, welded, painted parts reduced to their slot's tones, and last the vertex
// colours raised to go with the sheet in files (raise-colours.ts). `t3d build` writes each LOD alone
// and all of them in one file, so each is made ready once.

import { type CompiledAsset, checkMeshAttributes, type Part } from '../core/index.ts';
import type { Raises } from '../material/index.ts';
import { checkMeshArrays } from './glb-checks.ts';
import type { GlbOptions } from './glb-options.ts';
import type { GlowRule } from './materials.ts';
import { globRe, glowLayer, mergeToPivots } from './merge-pivots.ts';
import { optimizeParts } from './optimize-parts.ts';
import { splitWornParts } from './paint-wear.ts';
import { skinnedToRoot } from './pivot-space.ts';
import { raiseColours, raisesIn } from './raise-colours.ts';
import { unitNormals } from './unit-normals.ts';
import { unpaintParts } from './variants.ts';
import { writtenAs } from './written-as.ts';

type Prepared = ReturnType<typeof prepareUncached>;
// By the (immutable) compiled asset, then by what `prepare` reads from its options.
const prepared = new WeakMap<CompiledAsset, Map<string, Prepared>>();

/** One LOD prepared for writing: merged + optimised parts and its glow-layer lookup (memoised). */
export function prepare(input: CompiledAsset, o: GlbOptions, glow: readonly GlowRule[]): Prepared {
  const raises = raisesIn(input, o.sheet);
  const key = JSON.stringify([
    ...[o.optimize ?? null, o.keepParts === true, glow.map((g) => g.parts)],
    raises.key,
  ]);
  const byKey = prepared.get(input) ?? new Map<string, Prepared>();
  prepared.set(input, byKey);
  const hit = byKey.get(key);
  if (hit) return hit;
  const made = prepareUncached(input, o, glow, raises);
  byKey.set(key, made);
  return made;
}

function prepareUncached(
  input: CompiledAsset,
  o: GlbOptions,
  glow: readonly GlowRule[],
  raises: Raises,
) {
  // Skin / morph attributes must line up before merging and welding reshuffle them.
  for (const p of input.parts)
    if (p.mesh) {
      checkMeshArrays(p.mesh, `part '${p.name}' in '${input.name}'`);
      checkMeshAttributes(p.mesh, `part '${p.name}' in '${input.name}'`);
    }
  const opt = o.optimize === false ? false : o.optimize === true ? {} : (o.optimize ?? {});
  const merged = o.keepParts
    ? skinnedToRoot(splitWornParts(input))
    : mergeToPivots(
        input,
        glow.map((g) => g.parts),
      );
  const sound = {
    ...merged,
    parts: merged.parts.map((p) => (p.mesh ? { ...p, mesh: unitNormals(p.mesh) } : p)),
  };
  const optimized = optimizeParts(sound, opt);
  // optimizeParts copies parts: carry the glow tag across by position.
  const glowRes = glow.map((g) => g.parts.map(globRe));
  const glowOf = (p: Part, i: number): number =>
    glowLayer.get(merged.parts[i] ?? p) ??
    (o.keepParts ? glowRes.findIndex((rs) => rs.some((r) => r.test(p.name))) : -1);
  // Painted parts store colour ÷ slot colour; the slot's material restores it (glow keeps its own).
  const toned = unpaintParts(optimized.asset, (p, i) => glowOf(p, i) >= 0);
  const written = writtenAs(merged);
  const asset = raiseColours(toned, input, written, raises);
  return { asset, report: optimized.report, glowOf, written };
}

// Which exported meshes a clip's morph weights drive, by one rule. A `weights` track is read per clip
// and per LOD as weights of named targets: those of its part, or, on a group, those of the parts that
// move with it, but for the ones the same clip keys themselves. One key names every target that part
// or group has in any LOD, in the order the LODs first name them, LOD0 first; what a LOD dropped is
// passed over, and what a mesh has beyond them stays at 0. Merging may put the targets in several
// meshes, one per material, and cut a worn part in two: each gets the weights of those it holds.

import { type Clip, type CompiledAsset, type Part, type Track, Ts23dError } from '../core/index.ts';
import { bareTwin } from './paint-wear.ts';
import { clipKeyed } from './pivot-space.ts';
import type { Written } from './written-as.ts';

/** The group each part moves with: the first one above it, unless something moves on its own first. */
function groupIn(asset: CompiledAsset): (p: Part) => string | undefined {
  const byName = new Map(asset.parts.map((p) => [p.name, p]));
  return (p) => {
    let above = p.motion || !p.mesh ? undefined : byName.get(p.parent ?? '');
    while (above?.mesh && !above.motion) above = byName.get(above.parent ?? '');
    return above?.mesh === null ? above.name : undefined;
  };
}

/**
 * What a part's targets answer to over all clips: the part once a clip keys it, else its group once
 * a clip keys that. Parts of one answer are driven together in every clip, and no others are.
 */
export function morphDrivers(asset: CompiledAsset): (p: Part) => string | undefined {
  const keyed = clipKeyed(asset, true);
  const groupOf = groupIn(asset);
  return (p) => {
    if (keyed.has(p.name)) return p.name;
    const group = groupOf(p);
    return group !== undefined && keyed.has(group) ? group : undefined;
  };
}

/** A part of one LOD that has targets. */
export interface Morphing {
  readonly part: string;
  /** The group it moves with. */
  readonly group: string | undefined;
  /** Names of its targets. */
  readonly targets: readonly string[];
  /** Exported parts whose meshes hold them. */
  readonly into: readonly string[];
}

/** Every part of `recipe` with targets, in its order, and where they were written. */
export function morphingIn(recipe: CompiledAsset, { into }: Written): Morphing[] {
  const groupOf = groupIn(recipe);
  const own = new Set(recipe.parts.map((p) => p.name));
  return recipe.parts.flatMap((p): Morphing[] => {
    const targets = p.mesh?.morphs?.map((m) => m.name) ?? [];
    if (targets.length === 0) return [];
    const halves = [p.name, bareTwin(p, own, into)];
    const written = halves.flatMap((half) => (half === undefined ? [] : (into.get(half) ?? [])));
    return [{ part: p.name, group: groupOf(p), targets, into: [...new Set(written)] }];
  });
}

/** Of `all`, those a weights track on `name` drives in `clip`. */
export function drivenIn(clip: Clip, name: string, all: readonly Morphing[]): Morphing[] {
  const keyed = new Set(
    clip.tracks.flatMap((t) => ('part' in t && t.path === 'weights' ? [t.part] : [])),
  );
  return all.filter((m) => m.part === name || (m.group === name && !keyed.has(m.part)));
}

/** The targets one key on the part or group `name` gives weights to, in their order: LOD0's first. */
export function targetOrder(lods: readonly CompiledAsset[], name: string): string[] {
  const named = [...lods]
    .sort((a, b) => a.lod - b.lod)
    .flatMap((l) => {
      const groupOf = groupIn(l);
      return l.parts.flatMap((p) =>
        p.mesh?.morphs?.length && (p.name === name || groupOf(p) === name)
          ? p.mesh.morphs.map((m) => m.name)
          : [],
      );
    });
  return [...new Set(named)];
}

/** Weights a key of `t` holds. */
export const weightsPerKey = (t: Track): number => t.values.length / t.times.length;

/**
 * The LODs `targetOrder` reads for a file: the ones being `written`, then the levels only the caller
 * passes `along`. Two of one level must agree on every target that `clips` key without a name.
 */
export function lodsKnown(
  written: readonly CompiledAsset[],
  along: readonly CompiledAsset[] = [],
  clips: readonly Clip[] = [],
): readonly CompiledAsset[] {
  const refuse = (cause: string): never => {
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `\`lods\` holds ${cause}`,
      fix: 'pass compile(asset, { lod }) results of the asset being written, one per LOD',
    });
  };
  const keyed = new Set(
    clips.flatMap((c) =>
      c.tracks.flatMap((t) => ('part' in t && t.path === 'weights' && !t.targets ? [t.part] : [])),
    ),
  );
  const known = new Map(written.map((l) => [l.lod, l]));
  for (const l of along) {
    if (l.name !== written[0]?.name)
      refuse(`LOD${l.lod} of '${l.name}' for a file of '${written[0]?.name}'`);
    const first = known.get(l.lod) ?? l;
    known.set(l.lod, first);
    for (const name of first === l ? [] : keyed) {
      const [is = [], other = []] = [first, l].map((c) => targetOrder([c], name));
      if (is.length === other.length && is.every((n, i) => n === other[i])) continue;
      const [one, two] = [is, other].map((names) => names.join(', ') || 'none');
      refuse(
        `LOD${l.lod} of '${l.name}' twice, with other targets on '${name}': ${one}, then ${two}`,
      );
    }
  }
  return [...known.values()];
}

/** Whether a file of this LOD alone needs the asset's LODs to play the clips (`GlbOptions.lods`). A key
 *  that does not name its targets does: which weight is whose is LOD0's to say, also of a single one,
 *  or another LOD's where their number is not LOD0's. One that names them does in LOD0, for a target
 *  only others have. */
export const needsLod0 = (c: CompiledAsset): boolean =>
  (c.clips ?? []).some((clip) =>
    clip.tracks.some((t) => {
      if (!('part' in t) || t.path !== 'weights') return false;
      const own = targetOrder([c], t.part);
      if (own.length === 0) return false;
      if (t.targets) return c.lod === 0 && t.targets.some((name) => !own.includes(name));
      return c.lod !== 0 || weightsPerKey(t) !== own.length;
    }),
  );

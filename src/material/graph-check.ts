// When a project material's texture graph is checked: before a sheet first paints it, not where it
// is defined. The check paints the graph small (tex/graph.ts `probeGraph`), which was most of the
// cost of importing a recipe, for materials the run often never shows. A graph that fails still
// says which material it is and where that was defined, though the painter is what throws.

import { Ts23dError } from '../core/index.ts';
import type { StripRecipe } from './paint/types.ts';
import { probeGraph } from './tex/graph.ts';

interface Unchecked {
  readonly id: string;
  readonly spanMetres: number;
  /** Made at the definition for its stack, which is read only if the check fails. */
  readonly made: Error;
}
const unchecked = new WeakMap<StripRecipe, Unchecked>();

/** Have `recipe`'s graph (if any) checked before it is painted. Call where material `id` is defined. */
export function checkLater(recipe: StripRecipe, id: string, spanMetres: number): void {
  if (!recipe.graph) return;
  const made = new Ts23dError('T3D_MATERIAL_INVALID', { cause: id, fix: '' });
  unchecked.set(recipe, { id, spanMetres, made });
}

/**
 * `file:line:col` of who called `defineMaterial`, from the stack `checkLater` made: the first frame
 * outside the folder of these two (the library's), else the one under them.
 */
export function callerIn(stack: string): string | undefined {
  const places = stack
    .split('\n')
    .map((l) => /(?:\(|\bat |@)((?:[a-z]+:\/\/)?[^()@]+:\d+:\d+)\)?$/.exec(l.trim())?.[1])
    .filter((p) => p !== undefined);
  const folder = (p: string): string =>
    p.slice(0, Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')));
  const own = folder(places[0] ?? '');
  return places.find((p) => folder(p) !== own) ?? places[2];
}

/** Check `recipe`'s graph unless it passed already; throws T3D_MATERIAL_INVALID naming the material. */
export function checkGraph(recipe: StripRecipe): void {
  const u = unchecked.get(recipe);
  if (!u || !recipe.graph) return;
  const at = callerIn(u.made.stack ?? '');
  const where = `material '${u.id}'${at ? ` (defined at ${at})` : ''}`;
  probeGraph(recipe.graph, u.spanMetres, recipe.scaleMetres, where);
  unchecked.delete(recipe);
}

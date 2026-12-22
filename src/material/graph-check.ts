// When a project material's texture graph is checked: before a sheet first paints it, not where it
// is defined. The check paints the graph small (tex/graph.ts `probeGraph`), which was most of the
// cost of importing a recipe, for materials the run often never shows. A graph that fails still
// says which material it is and where that was defined, though the painter is what throws.
// What was checked is remembered by graph, material and size, not by recipe: a sheet may restyle a
// strip with a copy of its recipe.

import { Ts23dError } from '../core/index.ts';
import type { StripRecipe } from './paint/types.ts';
import { type MaterialGraph, probeGraph } from './tex/graph.ts';

interface Defined {
  /** By material id: made at its definition for the stack, which is read only if the check fails. */
  readonly made: Map<string, Error>;
  /** By `keyOf`: whether the graph passed there. Absent: not painted yet. */
  readonly passed: Map<string, boolean>;
}
const graphs = new WeakMap<MaterialGraph, Defined>();

const keyOf = (id: string, spanMetres: number, scaleMetres: number): string =>
  `${id}|${spanMetres}|${scaleMetres}`;

/** Have `graph` checked before it is painted. Call where material `id` is defined. */
export function checkLater(graph: MaterialGraph, id: string): void {
  const known = graphs.get(graph) ?? { made: new Map(), passed: new Map() };
  known.made.set(id, new Ts23dError('T3D_MATERIAL_INVALID', { cause: id, fix: '' }));
  graphs.set(graph, known);
}

/** One line of a stack: V8's `at f (place)` and `at place`, then Firefox's `f@place`. */
const FRAMES = [
  /^at .*? \((.+:\d+:\d+)\)$/,
  /^at (?:async )?(.+:\d+:\d+)$/,
  /^[^@]*@(.+:\d+:\d+)$/,
] as const;

/**
 * `file:line:col` of who called `defineMaterial`, from the stack `checkLater` made: the first frame
 * outside the folder of these two (the library's), else the one under them.
 */
export function callerIn(stack: string): string | undefined {
  const places = stack.split('\n').flatMap((l) => {
    for (const f of FRAMES) {
      const place = f.exec(l.trim())?.[1];
      if (place) return [place];
    }
    return [];
  });
  const folder = (p: string): string =>
    p.slice(0, Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')));
  const own = folder(places[0] ?? '');
  return places.find((p) => folder(p) !== own) ?? places[2];
}

/**
 * Check the graph `recipe` paints strip `id` with, unless it passed at this size already; throws
 * T3D_MATERIAL_INVALID naming the material. Graphs of the library's own strips are not checked.
 */
export function checkGraph(recipe: StripRecipe, id: string, spanMetres: number): void {
  const { graph, scaleMetres } = recipe;
  const known = graph && graphs.get(graph);
  if (!known) return;
  const key = keyOf(id, spanMetres, scaleMetres);
  if (known.passed.get(key)) return;
  known.passed.set(key, false);
  const at = callerIn(known.made.get(id)?.stack ?? '');
  const where = `material '${id}'${at ? ` (defined at ${at})` : ''}`;
  probeGraph(graph, spanMetres, scaleMetres, where);
  known.passed.set(key, true);
}

/** Whether `recipe`'s graph was painted for material `id` and failed its check. */
export const graphFailed = (recipe: StripRecipe, id: string, spanMetres: number): boolean =>
  recipe.graph !== undefined &&
  graphs.get(recipe.graph)?.passed.get(keyOf(id, spanMetres, recipe.scaleMetres)) === false;

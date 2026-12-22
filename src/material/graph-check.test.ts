// A project material's graph is checked when a sheet first paints it: a bad one costs nothing until
// then, stops every sheet that holds it, and says which material it is and where it was defined.

import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { sheetWith } from './asset-sheet.ts';
import { defineMaterial, materialSnapshot, resetMaterials } from './define.ts';
import { DEFAULT_SHEET } from './generator.ts';
import { callerIn } from './graph-check.ts';
import { tex } from './tex/index.ts';

const recipe = { ...DEFAULT_SHEET, size: 512 } as const;
const restoreMaterials = materialSnapshot();
afterAll(restoreMaterials);
beforeEach(resetMaterials);

/** A flat graph of albedo `v`, counting how often it is evaluated. */
function flat(v: number): { graph: ReturnType<typeof tex.material>; evals: () => number } {
  let n = 0;
  const albedo = tex.fn(() => v);
  const run = albedo.eval.bind(albedo);
  Object.assign(albedo, {
    eval: (ctx: Parameters<typeof run>[0]) => {
      n++;
      return run(ctx);
    },
  });
  const height = tex.constant(0.5);
  return { graph: tex.material({ height, albedo, roughness: 0.5 }), evals: () => n };
}

describe('checking a material graph', () => {
  it('refuses a bad graph at every sheet it is painted on, naming the material and its definition', () => {
    const id = defineMaterial({ id: 'graph_bad', roughness: 0.5, graph: flat(3).graph });
    const said =
      /T3D_MATERIAL_INVALID: material 'graph_bad' \(defined at .*graph-check\.test\.ts:\d+:\d+\).*'albedo'.*outside 0\.\.1/;
    for (let k = 0; k < 2; k++) expect(() => sheetWith([id], recipe)).toThrow(said);
    // An asset that does not use it is not held up by it.
    expect(() => sheetWith([], recipe)).not.toThrow();
  });

  it('evaluates nothing at the definition, and checks a good graph once', () => {
    const { graph, evals } = flat(0.4);
    const id = defineMaterial({ id: 'graph_good', roughness: 0.5, graph });
    expect(evals()).toBe(0);
    sheetWith([id], recipe);
    const first = evals();
    expect(first).toBeGreaterThan(1);
    sheetWith([id], { ...recipe, seed: 99 });
    expect(evals()).toBe(first + first - 1);
  });
});

describe('callerIn', () => {
  it("finds the first frame outside the folder of the top one, in each engine's format", () => {
    const v8 = `Error: x
    at checkLater (/lib/src/material/graph-check.ts:24:16)
    at defineMaterial (/lib/src/material/define.ts:99:3)
    at <anonymous> (/my project/assets/teak/teak.ts:7:20)`;
    expect(callerIn(v8)).toBe('/my project/assets/teak/teak.ts:7:20');
    const bare = 'Error: x\n    at f (/p/dist/chunk-1.js:1:2)\n    at /p/assets/a.ts:3:4';
    expect(callerIn(bare)).toBe('/p/assets/a.ts:3:4');
    const firefox = 'f@https://x.dev/lib/a.js:1:2\ng@https://x.dev/recipes/b.js:5:6';
    expect(callerIn(firefox)).toBe('https://x.dev/recipes/b.js:5:6');
    expect(callerIn('')).toBeUndefined();
  });
});

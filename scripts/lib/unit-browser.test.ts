// What passes in Bun and fails on a visitor's page is a finding of the gate, with the asset, the LOD
// and the place; and the check itself can neither hang nor be skipped where it counts.

import { afterEach, describe, expect, it } from 'bun:test';
import { rm } from 'node:fs/promises';
import { browserGate, nodePath } from './unit-browser.ts';

const root = 'tmp/unit-browser-test';
const unit = { dir: `${root}/crate`, file: `${root}/crate/crate.ts` };
const node = nodePath();
afterEach(() => rm(root, { recursive: true, force: true }));

/** Two assets: `plain`, and `crate`, whose build runs `code`; it sees `ctx` and the module `uses`. */
const recipe = (code: string, uses: string): string => `import * as uses from '${uses}';
import { box, defineAsset } from '../../../src/index.ts';
const rest = { kind: 'prop', budget: { triangles: [24, 24, 24] } } as const;
const part = (ctx) => ctx.part('box', box({ size: [1, 1, 1], color: [1, 1, 1] }));
export const plain = defineAsset({ ...rest, name: 'plain', build: part });
export const crate = defineAsset({ ...rest, name: 'crate', build: (ctx) => { ${code}
  part(ctx);
} });
`;
const gate = async (
  code: string,
  assets = ['plain', 'crate'],
  deadline?: number,
  uses = '../../../src/index.ts',
) => {
  await Bun.write(unit.file, recipe(code, uses));
  return browserGate(unit, assets, node, {}, deadline);
};

it('CI fails without Node; elsewhere the run says so once and stays green', async () => {
  const ci = await browserGate(unit, ['crate'], null, { CI: 'true' });
  expect(ci.violations.map((v) => v.message).join()).toContain('CI found no Node');
  expect((await browserGate(unit, ['crate'], null, {})).violations).toEqual([]);
  if (process.env['CI']) expect(node).not.toBeNull();
});

describe.skipIf(node === null)('a recipe that a browser cannot compile', () => {
  it('is a finding for the asset and LOD that needs Node, with the line that does', async () => {
    const { violations } = await gate("if (ctx.lod === 1) Buffer.from('x');");
    expect(violations.map((v) => v.message.split('\n')[0])).toEqual([
      'crate LOD1 does not compile in a browser: ReferenceError: Buffer is not defined',
    ]);
    expect(violations[0]?.message).toContain('crate/crate.ts:6');
    expect(violations[0]?.fix).toMatch(/Buffer.*Math\.max\(\.\.\./);
  }, 60_000);

  it('is a finding for a module of Node or Bun that the site has no stand-in for, when it is used', async () => {
    const code = `if (ctx.lod === 2) uses.createHash('sha256');`;
    for (const uses of ['node:crypto', 'bun:sqlite']) {
      const { violations } = await gate(code, ['crate'], undefined, uses);
      expect(violations.map((v) => v.message.split('\n')[0])).toEqual([
        expect.stringContaining(`crate LOD2 does not compile in a browser: Error: ${uses} has no`),
      ]);
    }
  }, 60_000);

  it('is a finding for what only a timer of Node can do: in a browser it is a number', async () => {
    const { violations } = await gate(
      'if (ctx.lod === 1) (setTimeout(() => {}, 0) as unknown as { unref(): void }).unref();',
    );
    expect(violations.map((v) => v.message.split('\n')[0])).toEqual([
      expect.stringMatching(/^crate LOD1 .*TypeError: .*unref is not a function/),
    ]);
    const cleared = `const n = [setTimeout(() => { throw new Error('not cleared'); }, 1), setInterval(() => { throw new Error('not cleared'); }, 1)];
if (n.some((x) => typeof x !== 'number')) throw new Error('no numbers');
clearTimeout(n[0]); clearInterval(n[1]);`;
    expect((await gate(cleared)).violations).toEqual([]);
  }, 60_000);

  it('is a finding for a material that needs Node only when its texture is painted', async () => {
    // It compiles: nothing asks the painter before the page paints the sheet.
    const text = recipe('', '../../../src/index.ts')
      .replace('box, defineAsset', 'box, defineAsset, defineMaterial, stripRect')
      .replace(
        'const part =',
        `const paint = () => { throw new Error('painted ' + typeof Buffer); };
const oak = defineMaterial({ id: 'crate_oak', roughness: 0.6, paint });
const part =`,
      )
      .replace('color: [1, 1, 1] }', 'color: [1, 1, 1], uv: stripRect(oak) }');
    await Bun.write(unit.file, text);
    const { violations } = await browserGate(unit, ['crate'], node, {});
    expect(violations.map((v) => v.message.split('\n')[0])).toEqual([
      'crate LOD0 does not compile in a browser: painting its texture sheet: Error: painted undefined',
    ]);
  }, 60_000);

  it('is a finding for a call with more arguments than its stack holds, which Bun allows', async () => {
    const code = 'if (ctx.lod === 0) Math.max(...new Array(70_000).fill(1));';
    expect(Math.max(...new Array(70_000).fill(1))).toBe(1);
    const { violations } = await gate(code);
    expect(violations.map((v) => v.message.split('\n')[0])).toEqual([
      'crate LOD0 does not compile in a browser: RangeError: Maximum call stack size exceeded',
    ]);
  }, 60_000);

  it('is every asset that has no answer: one the entry does not export, a run past its deadline', async () => {
    const missing = await gate('', ['plain', 'cask']);
    expect(missing.violations.map((v) => v.message.split('\n')[0])).toEqual([
      "cask LOD0, LOD1, LOD2 does not compile in a browser: Error: recipes/crate/crate.ts exports no asset named 'cask'",
    ]);
    const hung = await gate('if (ctx.lod === 1) for (;;);', ['crate'], 3000);
    expect(hung.violations.length).toBe(1);
    // (On a busy machine three seconds may not even do for LOD0.)
    expect(hung.violations[0]?.message).toMatch(
      /^crate (LOD0, )?LOD1, LOD2 does not compile in a browser: no answer: the run was killed by SIGKILL \(its deadline is 3 s\)$/,
    );
  }, 60_000);

  it('is one whose run breaks after its last answer: something it left running failed', async () => {
    const later = "if (ctx.lod === 2) setTimeout(() => { throw new Error('too late'); }, 1);";
    const { violations } = await gate(later);
    expect(violations.map((v) => v.message.split('\n')[0])).toEqual([
      'crate LOD2 does not compile in a browser: after the last answer the run ended with exit 1',
    ]);
    expect(violations[0]?.message).toContain('too late');
  }, 60_000);

  it('is none of these when it needs nothing but the language, and says what the run cost', async () => {
    // What a recipe prints is no answer, whatever it looks like.
    const run = await gate("new Uint8Array(8).fill(1); console.log('{');");
    expect(run.violations).toEqual([]);
    expect([run.cpu > 0, run.rss > 1e6]).toEqual([true, true]);
  }, 60_000);
});

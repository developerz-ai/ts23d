// A model is shown when its trim sheet is painted. Failure first: it came on screen without, and a tree
// was white paper for three seconds. A sheet that fails or never comes may not keep the model away.

import { afterAll, afterEach, expect, it, mock, spyOn } from 'bun:test';
import type { BuildRequest, BuildResult, Sheet } from './compile-protocol.ts';
import type { Subject } from './subject.ts';

const sealed = Math.random;
// three.js mints UUIDs from Math.random, which the test preload seals, some while it is imported.
let tick = 0;
Math.random = () => (tick++ % 997) / 997;
// The stage asks for the colour scheme and for a style once, while it is imported.
const page = globalThis as unknown as Record<string, unknown>;
page['window'] = { matchMedia: () => ({ matches: false, addEventListener: () => {} }) };
const { Group } = await import('three');
const compile = await import('./compile.ts');
const built = await import('./load-built.ts');
const { loadStaged } = await import('./viewer-load.ts');

const request = {
  target: { kind: 'recipe', name: 'oak', file: 'oak/oak.ts' },
  lod: 0,
} as BuildRequest;
const oak = { name: 'oak', kind: 'tree' } as Subject;
const result = (regions: readonly number[]): BuildResult => ({
  glb: new Uint8Array(),
  triangles: 1,
  budget: 1,
  ms: 1,
  parts: [],
  materials: [],
  regions,
});

afterAll(() => {
  Math.random = sealed;
  delete page['window'];
});
afterEach(() => mock.restore());

/** Loads an asset that samples `regions` of a sheet that is painted as `paint` says. */
function load(
  regions: readonly number[],
  paint: () => Promise<Sheet>,
  size: () => 2048 | null = () => 2048,
) {
  spyOn(compile, 'build').mockResolvedValue(result(regions));
  const asked = spyOn(compile, 'trimSheet').mockImplementation(paint);
  spyOn(built, 'loadBuilt').mockResolvedValue({
    scene: new Group(),
    animations: [],
    built: result(regions),
  });
  return { asked, staged: loadStaged(oak, request, false, size) };
}
const never = (): Promise<Sheet> => new Promise(() => {});

it('waits until the sheet is painted', async () => {
  let paint = (_: Sheet): void => {};
  const { staged, asked } = load(
    [4],
    () =>
      new Promise((done) => {
        paint = done;
      }),
  );
  let there = false;
  void staged.then(() => {
    there = true;
  });
  await Bun.sleep(120);
  expect([asked.mock.calls.length, there]).toEqual([1, false]);
  const sheet = { size: 2048 } as Sheet;
  paint(sheet);
  const { settled, sheet: got } = await staged;
  expect([settled, await got]).toEqual([true, sheet]);
});

it('asks for no sheet that nothing would show: textures of its own, the toggle off, a visitor gone', async () => {
  for (const make of [() => load([], never), () => load([4], never, () => null)]) {
    const { asked, staged } = make();
    expect(await staged).toMatchObject({ sheet: null, settled: false });
    expect(asked).not.toHaveBeenCalled();
    mock.restore();
  }
});

it('asks for one that is wanted only once the build is there', async () => {
  let wanted = false;
  const { asked, staged } = load(
    [4],
    () => Promise.resolve({} as Sheet),
    () => (wanted ? 2048 : null),
  );
  wanted = true; // ticked while it compiled
  expect((await staged).settled).toBe(true);
  expect(asked).toHaveBeenCalledTimes(1);
});

it('stops waiting when the sheet is no longer wanted, or fails, and gives one that hangs six seconds', async () => {
  let wanted = true;
  const left = load([4], never, () => (wanted ? 2048 : null));
  await Bun.sleep(20);
  wanted = false;
  expect((await left.staged).settled).toBe(false);
  mock.restore();

  // The viewer gets the failure, and does not ask for the same sheet again.
  const failed = load([4], () => Promise.reject(new Error('no such row')));
  const { settled, sheet } = await failed.staged;
  expect(settled).toBe(true);
  expect(sheet).rejects.toThrow('no such row');
  mock.restore();

  const now = spyOn(performance, 'now');
  let clock = 0;
  now.mockImplementation(() => clock);
  const { staged } = load([4], never);
  await Bun.sleep(20);
  clock = 6001;
  expect((await staged).settled).toBe(false);
});

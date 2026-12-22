import { describe, expect, test } from 'bun:test';
import { FACTS, itemOf } from './fixture.ts';
import { buildCommands, godotSnippet, threeSnippet, useHtml } from './use.ts';

const tank = itemOf('tank');
const STILL = { ...FACTS, clips: [], pivots: [] };

describe('snippets', () => {
  test('a still asset with one part gets no animation or pivot lines', () => {
    for (const text of [threeSnippet(tank, STILL), godotSnippet(tank, STILL)])
      expect(text).not.toMatch(/undefined|mixer|Mixer|player|pivot/);
  });

  test('name the asset’s own file, clip and pivot; the asset’s motion wins over a one-off', () => {
    const three = threeSnippet(tank, FACTS);
    expect(three).toContain("'/models/tank_lod0.glb'");
    expect(three).toContain("a.name === 'run'");
    expect(three).toContain("getObjectByName('turret')");
    expect(godotSnippet(tank, FACTS)).toContain('loop_mode = Animation.LOOP_LINEAR');
  });

  test('a clip that does not loop is not made to', () => {
    const once = { ...FACTS, clips: [{ name: 'strike_0', loop: false }] };
    expect(godotSnippet(tank, once)).toContain('player.play("strike_0")');
    expect(godotSnippet(tank, once)).not.toContain('LOOP_LINEAR');
    expect(threeSnippet(tank, once)).toContain("import { AnimationMixer, LoopOnce } from 'three';");
    expect(threeSnippet(tank, once)).toContain('.setLoop(LoopOnce, 1).play();');
    expect(threeSnippet(tank, FACTS)).not.toContain('LoopOnce');
  });
});

describe('buildCommands', () => {
  test('a model tier is built from the repository: the package leaves its outputs out', () => {
    const text = buildCommands(tank, true);
    expect(text).toContain('git clone');
    expect(text).not.toContain('node_modules');
  });

  test('the installed binary is run, never fetched: `bunx t3d` is an unrelated package', () => {
    const text = buildCommands(tank, false);
    expect(text).not.toContain('bunx');
    expect(text).toBe(
      [
        'bun add -d @developerz.ai/ts23d',
        'bun run t3d build node_modules/@developerz.ai/ts23d/recipes/tank/tank.ts --out models',
      ].join('\n'),
    );
  });
});

test('one engine is picked, and each has its instructions', () => {
  const out = useHtml(tank, FACTS, false).text;
  expect(out.match(/ checked/g)).toHaveLength(1);
  for (const id of ['three', 'godot', 'unity', 'unreal']) {
    expect(out).toContain(`value="${id}"`);
    expect(out).toContain(`data-engine="${id}"`);
  }
});

test('says how the file names of a build differ from the downloads the code names', () => {
  expect(useHtml(tank, FACTS, false).text).toContain('<code>models/tank/lod0.glb</code>');
});

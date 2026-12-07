// The recipe README preview block: what it links, where it goes, and that a stale one is caught.

import { describe, expect, it } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ts23dError } from '../src/core/index.ts';
import {
  assetsIn,
  CLOSE,
  expected,
  GALLERY,
  OPEN,
  previewBlock,
  readmePreviews,
  withBlock,
} from './recipe-readmes.ts';

const all = (): boolean => true;

describe('previewBlock', () => {
  it('is empty when the folder renders nothing, so no block points at missing renders', () => {
    expect(previewBlock([], all)).toBe('');
  });

  it('links each asset in the gallery and shows its hero and contact sheet', () => {
    const b = previewBlock(['tiger_1'], all);
    expect(b.startsWith(OPEN)).toBe(true);
    expect(b.endsWith(CLOSE)).toBe(true);
    expect(b).toContain(`(${GALLERY}#tiger_1)`);
    expect(b).toContain('[![tiger_1 beauty render](out/tiger_1/hero.png)](out/tiger_1/hero.png)');
    expect(b).toContain('[![tiger_1 contact sheet](out/tiger_1/sheet.png)](out/tiger_1/sheet.png)');
  });

  it('leaves a blank cell instead of a broken image when one render is not committed', () => {
    const b = previewBlock(['boxcar'], (p) => p.endsWith('sheet.png'));
    expect(b).not.toContain('hero.png');
    expect(b).toContain('out/boxcar/sheet.png');
  });

  it('gives every asset of a multi-asset folder its own row', () => {
    const rows = previewBlock(['t34', 't34_1941'], all)
      .split('\n')
      .filter((l) => l.startsWith('| [**'));
    expect(rows).toHaveLength(2);
    expect(rows[1]).toContain('#t34_1941');
  });
});

describe('withBlock', () => {
  const block = previewBlock(['fox'], all);

  it('goes right under the title, leaving the dossier intact', () => {
    const out = withBlock('# Fox\n\n## Identity\nRed.\n', block);
    expect(out).toBe(`# Fox\n\n${block}\n\n## Identity\nRed.\n`);
  });

  it('replaces an old block instead of stacking a second one', () => {
    const once = withBlock('# Fox\n\n## Identity\n', previewBlock(['old'], all));
    const twice = withBlock(once, block);
    expect(twice.split(OPEN)).toHaveLength(2);
    expect(twice).toContain('#fox');
    expect(twice).not.toContain('#old');
    expect(withBlock(twice, block)).toBe(twice);
  });

  it('removes a block when the folder no longer renders anything', () => {
    const out = withBlock(withBlock('# Fox\n\n## Identity\n', block), '');
    expect(out).toBe('# Fox\n\n## Identity\n');
  });

  it('refuses unbalanced markers rather than guessing what to cut', () => {
    expect(() => withBlock(`# Fox\n\n${OPEN}\n## Identity\n`, block)).toThrow(Ts23dError);
  });
});

describe('a recipe folder on disk', () => {
  it('reports a README without the block as stale and writes the one it expects', async () => {
    const dir = await mkdtemp(join(tmpdir(), 't3d-readme-'));
    try {
      await mkdir(join(dir, 'out', 'fox'), { recursive: true });
      await mkdir(join(dir, 'out', 'empty'), { recursive: true });
      await writeFile(join(dir, 'out', 'fox', 'hero.png'), '');
      await writeFile(join(dir, 'README.md'), '# Fox\n\n## Identity\n');
      expect(assetsIn(dir)).toEqual(['fox']);
      const e = await expected(dir);
      expect(e?.text).not.toBe(e?.now);
      expect(e?.text).toContain('out/fox/hero.png');
      expect(e?.text).not.toContain('out/fox/sheet.png');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('turns each stale README into a conventions finding with the fix', () => {
    const [v] = readmePreviews(['recipes/fox/README.md']);
    expect(v?.file).toBe('recipes/fox/README.md');
    expect(v?.fix).toBe('bun run readmes');
  });
});

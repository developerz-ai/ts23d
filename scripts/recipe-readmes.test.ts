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
  untrackedLinks,
  withBlock,
  writeReadme,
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
    expect(b).toContain(`(${GALLERY}tiger_1/)`);
    expect(b).toContain('[![tiger_1 beauty render](out/tiger_1/hero.png)](out/tiger_1/hero.png)');
    expect(b).toContain('[![tiger_1 contact sheet](out/tiger_1/sheet.png)](out/tiger_1/sheet.png)');
  });

  it('states the triangles per LOD the manifest measured, and nothing without a manifest', () => {
    const counts = { fox: [90862, 27496, 3866] } as Record<string, number[]>;
    const b = previewBlock(['fox', 'owl'], all, (a) => counts[a] ?? []);
    expect(b).toContain(`(${GALLERY}fox/)<br>90.9k / 27.5k / 3.87k triangles |`);
    expect(b).toContain(`(${GALLERY}owl/) |`);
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
    expect(rows[1]).toContain('t34_1941/)');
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
    expect(twice).toContain('ts23d/fox/)');
    expect(twice).not.toContain('ts23d/old/');
    expect(withBlock(twice, block)).toBe(twice);
  });

  it('removes a block when the folder no longer renders anything', () => {
    const out = withBlock(withBlock('# Fox\n\n## Identity\n', block), '');
    expect(out).toBe('# Fox\n\n## Identity\n');
  });

  it('refuses two openers before one closer instead of deleting the dossier text between them', () => {
    const readme = `# Fox\n\n${OPEN}\nhand-written notes\n${OPEN}\n${CLOSE}\n## Identity\n`;
    expect(() => withBlock(readme, block)).toThrow(Ts23dError);
  });

  it('moves a block that drifted into a code fence back under the title', () => {
    const fenced = `# Fox\n\n## Identity\n\n\`\`\`md\n\n${block}\n\n\`\`\`\n`;
    const out = withBlock(fenced, block);
    expect(out).not.toBe(fenced);
    expect(out.startsWith(`# Fox\n\n${block}\n\n## Identity`)).toBe(true);
  });

  it('keeps the block at the top of a titleless README whose only `# ` line is in a code fence', () => {
    const readme = 'Notes.\n\n```sh\n# Install\nbun i\n```\n';
    const out = withBlock(readme, block);
    expect(out).toBe(`${block}\n\n${readme}`);
    expect(withBlock(out, block)).toBe(out);
  });

  it('skips a fenced `# ` line and puts the block under the real title', () => {
    const readme = '```sh\n# Install\n```\n\n# Fox\n\nRed.\n';
    expect(withBlock(readme, block)).toBe(
      `\`\`\`sh\n# Install\n\`\`\`\n\n# Fox\n\n${block}\n\nRed.\n`,
    );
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

  it('writes the block to disk once, then reports nothing left to change', async () => {
    const dir = await mkdtemp(join(tmpdir(), 't3d-readme-'));
    try {
      await mkdir(join(dir, 'out', 'fox'), { recursive: true });
      await writeFile(join(dir, 'out', 'fox', 'sheet.png'), '');
      await writeFile(join(dir, 'README.md'), '# Fox\n\n## Identity\n');
      expect(await writeReadme(dir)).toBe(true);
      expect(await Bun.file(join(dir, 'README.md')).text()).toContain('out/fox/sheet.png');
      expect(await writeReadme(dir)).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('flags a linked render git does not track, which GitHub would show broken', () => {
    const readme = withBlock('# Fox\n', previewBlock(['fox'], all));
    const file = 'recipes/fox/README.md';
    const found = untrackedLinks(file, readme, new Set(['recipes/fox/out/fox/hero.png']));
    expect(found.map((v) => v.message)).toEqual([
      'preview links out/fox/sheet.png, which git does not track (a broken image on GitHub)',
    ]);
    const both = new Set(['recipes/fox/out/fox/hero.png', 'recipes/fox/out/fox/sheet.png']);
    expect(untrackedLinks(file, readme, both)).toEqual([]);
  });

  it('turns each stale README into a conventions finding with the fix', () => {
    const [v] = readmePreviews(['recipes/fox/README.md']);
    expect(v?.file).toBe('recipes/fox/README.md');
    expect(v?.fix).toBe('bun run readmes');
  });
});

describe('a manifest without three triangle counts', () => {
  it('is named with its path and what to run, never published or a TypeError', async () => {
    const root = await mkdtemp(join(tmpdir(), 'readme-manifest-'));
    try {
      const out = join(root, 'out', 'owl');
      await mkdir(out, { recursive: true });
      await writeFile(join(root, 'README.md'), '# Owl\n');
      await writeFile(join(out, 'hero.png'), '');
      for (const text of ['null', '{', '{"triangles":[42]}', '{"triangles":[3,2,-1]}']) {
        await writeFile(join(out, 'manifest.json'), text);
        const e = await expected(root).catch((x: unknown) => x);
        expect(String(e)).toContain(join('out', 'owl', 'manifest.json'));
        expect((e as Ts23dError).fix).toContain('bun run shots');
      }
      await writeFile(join(out, 'manifest.json'), '{"triangles":[300,20,1]}');
      expect((await expected(root))?.text).toContain('300 / 20 / 1 triangles');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

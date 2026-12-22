import { expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ts23dError } from '../../core/index.ts';
import { packageRoot } from '../package-root.ts';
import { explain, explainIn } from './explain.ts';

const codeOf = async (p: Promise<unknown>): Promise<string | undefined> =>
  p.then(
    () => undefined,
    (e: unknown) => (e instanceof Ts23dError ? e.code : 'other'),
  );

it('refuses a malformed or undocumented code with a fix', async () => {
  expect(await codeOf(explain('rm -rf'))).toBe('T3D_CLI_USAGE');
  expect(await codeOf(explain('T3D_NO_SUCH_CODE'))).toBe('T3D_CLI_USAGE');
});

it('one doc missing from the package: the other still answers, else the fix is to reinstall', async () => {
  const root = await mkdtemp(join(tmpdir(), 't3d-explain-'));
  try {
    const doc = await Bun.file(join(packageRoot(), 'docs/architecture/errors.md')).text();
    await Bun.write(join(root, 'docs/architecture/errors.md'), doc);
    expect((await explain('T3D_PART_UNKNOWN', root))[0]?.section).toBe('Library codes');
    const e = await explain('T3D_NO_SUCH_CODE', root).catch((x: unknown) => x);
    expect(e instanceof Ts23dError && [e.code, e.message, e.fix]).toEqual([
      'T3D_CLI_USAGE',
      expect.stringContaining('docs/idea/06-qa.md cannot be read'),
      expect.stringContaining('bun add'),
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('names the closest documented code for a typo', async () => {
  const e = await explain('T3D_QA_FLOATNG').catch((x: unknown) => x);
  expect(e instanceof Ts23dError && e.fix).toContain('T3D_QA_FLOATING_PARTS');
});

it('explains every QA code the docs name: the ones an agent sees most', async () => {
  const doc = await Bun.file(join(import.meta.dir, '../../../docs/idea/06-qa.md')).text();
  const codes = [...new Set(doc.match(/T3D_QA_[A-Z_]*[A-Z]/g))].filter((c) => c !== 'T3D_QA_X');
  expect(codes.length).toBeGreaterThan(15);
  const silent: string[] = [];
  for (const code of codes) await explain(code).catch(() => silent.push(code));
  expect(silent).toEqual([]);
  const [row] = await explain('T3D_QA_FLOATING_PARTS');
  expect(row?.columns['Fix line it prints']).toContain('Move it onto what holds it');
});

it('reads cause and fix from the shipped errors doc', async () => {
  const [row] = await explain('T3D_PART_UNKNOWN');
  expect(row?.section).toBe('Library codes');
  expect(row?.columns['Fix']).toContain('parent');
  expect(row?.columns['Cause']).toBeDefined();
});

it('names columns by each table header', () => {
  const doc = [
    '## A',
    '| Code | Cause | Fix |',
    '|---|---|---|',
    '| `T3D_X` | it broke | mend it |',
    '',
    '### B',
    '| Code | Assertion | Cause |',
    '|---|---|---|',
    '| `T3D_X` | assertX | again |',
  ].join('\n');
  expect(explainIn(doc, 'T3D_X')).toEqual([
    { code: 'T3D_X', section: 'A', columns: { Cause: 'it broke', Fix: 'mend it' } },
    { code: 'T3D_X', section: 'B', columns: { Assertion: 'assertX', Cause: 'again' } },
  ]);
  expect(explainIn(doc, 'T3D_Y')).toEqual([]);
});

import { describe, expect, it } from 'bun:test';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CRITERIA } from '../../src/qa/critique.ts';
import {
  calibratedViolations,
  critiqueViolations,
  FLAGSHIP_FLOOR,
  FLAGSHIPS,
  FLOOR_ENFORCED,
  keepCritiques,
  ratchet,
} from './critique.ts';

const sha = (s: string): string => new Bun.CryptoHasher('sha256').update(s).digest('hex');

async function recipe(critique?: (h: Record<string, string>) => unknown): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ts23d-critique-'));
  const out = join(dir, 'out', 'crate');
  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'hero.png'), 'HERO');
  await writeFile(join(out, 'sheet.png'), 'SHEET');
  const hashes = { 'hero.png': sha('HERO'), 'sheet.png': sha('SHEET') };
  if (critique) await writeFile(join(out, 'critique.json'), JSON.stringify(critique(hashes)));
  return dir;
}

const scored = (score: number, renders: Record<string, string>) => ({
  asset: 'crate',
  reviewer: 'agent',
  overall: score,
  scores: Object.fromEntries(CRITERIA.map((c) => [c, { score, reason: 'r', fixes: ['f'] }])),
  renders,
});

describe('critiqueViolations', () => {
  it('fails an asset nobody judged: no critique, unparsable JSON, or another asset’s', async () => {
    const none = await critiqueViolations(await recipe(), 'recipes/crate/crate.ts', 'crate');
    expect(none.enforced).toHaveLength(1);
    expect(none.enforced[0]?.fix).toContain('t3d critique recipes/crate/crate.ts');
    const broken = await recipe();
    await writeFile(join(broken, 'out', 'crate', 'critique.json'), '{nope');
    const v = await critiqueViolations(broken, 'x.ts', 'crate');
    expect(v.enforced[0]?.message).toContain('not a JSON object');
    const other = await recipe((h) => ({ ...scored(9, h), asset: 'barrel' }));
    expect((await critiqueViolations(other, 'x.ts', 'crate')).enforced).not.toEqual([]);
  });

  it('prints a stale critique and low scores without failing on them', async () => {
    const dir = await recipe((h) => scored(9, h));
    await writeFile(join(dir, 'out', 'crate', 'hero.png'), 'HERO v2');
    const stale = await critiqueViolations(dir, 'x.ts', 'crate');
    expect(stale.enforced).toEqual([]);
    expect(stale.warned.map((x) => x.message)).toEqual([
      expect.stringContaining('crate: critique is stale — hero.png changed'),
    ]);
    const low = await critiqueViolations(await recipe((h) => scored(7, h)), 'x.ts', 'crate');
    expect(low.enforced).toEqual([]);
    expect(low.warned).toHaveLength(CRITERIA.length);
  });

  it('D1314: an overall that is not the mean of the scores fails, a panel median does not', async () => {
    const claimed = await recipe((h) => ({ ...scored(8, h), overall: 8.4 }));
    const v = await critiqueViolations(claimed, 'x.ts', 'crate');
    expect(v.enforced).toHaveLength(1);
    expect(v.enforced[0]?.message).toContain('overall 8.4 is not the mean of its seven scores (8)');
    expect(v.enforced[0]?.fix).toContain('"overall": 8 in');
    const panel = await recipe((h) => ({
      ...scored(8, h),
      overall: 8.4,
      reviewer: 'agent-panel',
    }));
    expect((await critiqueViolations(panel, 'x.ts', 'crate')).enforced).toEqual([]);
  });

  it('is silent on a fresh critique at the mark', async () => {
    const good = await critiqueViolations(await recipe((h) => scored(8, h)), 'x.ts', 'crate');
    expect(good).toEqual({ enforced: [], warned: [] });
  });
});

describe('keepCritiques', () => {
  it('carries both attestations into the fresh render only for assets still exported', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ts23d-keep-'));
    const out = join(root, 'out');
    const tmp = join(root, '.out-tmp');
    for (const a of ['crate', 'gone']) {
      await mkdir(join(out, a), { recursive: true });
      await writeFile(join(out, a, 'critique.json'), `{"asset":"${a}"}`);
      await writeFile(join(out, a, 'review.json'), '{}');
    }
    await mkdir(join(tmp, 'crate'), { recursive: true });
    await writeFile(join(tmp, 'crate', 'manifest.json'), '{}');
    expect(await keepCritiques(out, tmp)).toEqual(['crate/critique.json', 'crate/review.json']);
    expect(await readFile(join(tmp, 'crate', 'critique.json'), 'utf8')).toBe('{"asset":"crate"}');
    expect(await readFile(join(tmp, 'crate', 'review.json'), 'utf8')).toBe('{}');
    for (const f of ['critique.json', 'review.json'])
      expect(await Bun.file(join(tmp, 'gone', f)).exists()).toBe(false);
    expect(await keepCritiques(join(root, 'none'), tmp).catch(() => 'threw')).toEqual([]);
  });
});

describe('calibratedViolations', () => {
  const base = { file: 'recipes/x/x.ts', readme: '# x' };
  const codes = (v: { message: string }[]): string[] => v.map((x) => x.message.split(' ')[0] ?? '');

  it('fires T3D_CRITIQUE_INFLATED when the claim is > 1.5 over the prediction', () => {
    const v = calibratedViolations({ ...base, asset: 'human_head', predicted: 3.8, claimed: 6 });
    expect(codes(v.enforced)).toEqual(['T3D_CRITIQUE_INFLATED']);
    const ok = calibratedViolations({ ...base, asset: 'human_head', predicted: 4.5, claimed: 6 });
    expect(codes(ok.enforced)).toEqual([]);
  });

  it('fails an inflated flagship, only prints it elsewhere', () => {
    const crate = { ...base, asset: 'crate', predicted: 3, claimed: 8 };
    expect(codes(calibratedViolations(crate).warned)).toEqual(['T3D_CRITIQUE_INFLATED']);
    expect(calibratedViolations(crate).enforced).toEqual([]);
  });

  it('fires T3D_CRITIQUE_REGRESSED below baseline − 0.5 unless the README says why', () => {
    const drop = { ...base, asset: 'crate', predicted: 5.4, baseline: 6 };
    expect(codes(calibratedViolations(drop).enforced)).toEqual(['T3D_CRITIQUE_REGRESSED']);
    const why = { ...drop, readme: '# x\n\nCritique why: rebuilt on the C2 kernel, forms first' };
    expect(calibratedViolations(why).enforced).toEqual([]);
    expect(calibratedViolations({ ...drop, predicted: 5.5 }).enforced).toEqual([]);
  });

  it('reports T3D_CRITIQUE_BELOW_FLOOR for flagships only, as a warning until slice 17', () => {
    expect(FLAGSHIPS).toContain('human_head');
    expect(FLAGSHIP_FLOOR).toBeGreaterThanOrEqual(8.5);
    const floor = (v: ReturnType<typeof calibratedViolations>) =>
      codes(FLOOR_ENFORCED ? v.enforced : v.warned);
    // No fresh panel: the floor cannot be shown met, whatever the metrics say.
    const none = calibratedViolations({ ...base, asset: 'wolf', predicted: 9.5 });
    expect(floor(none)).toEqual(['T3D_CRITIQUE_BELOW_FLOOR']);
    expect(none.warned[0]?.message).toContain('no fresh agent-panel critique');
    // The deciding score is the blind panel median.
    const low = calibratedViolations({ ...base, asset: 'wolf', predicted: 7, panel: 8.4 });
    expect(low.warned[0]?.message).toContain('agent-panel median 8.4');
    const met = { ...base, asset: 'wolf', predicted: 7, panel: 8.6 };
    expect(floor(calibratedViolations(met))).toEqual([]);
    expect(calibratedViolations({ ...base, asset: 'crate', predicted: 5 }).warned).toEqual([]);
  });

  it('gives a blind agent panel a 2.5 inflation band, a self-score 1.5', () => {
    const panel = { ...base, asset: 'human_head', predicted: 3.8, reviewer: 'agent-panel' };
    expect(codes(calibratedViolations({ ...panel, claimed: 6.2 }).enforced)).toEqual([]);
    expect(codes(calibratedViolations({ ...panel, claimed: 6.4 }).enforced)).toEqual([
      'T3D_CRITIQUE_INFLATED',
    ]);
    const self = { ...panel, reviewer: 'agent', claimed: 5.4 };
    expect(codes(calibratedViolations(self).enforced)).toEqual(['T3D_CRITIQUE_INFLATED']);
  });
});

describe('ratchet', () => {
  it('only ever raises a recorded score and adds new assets', () => {
    expect(ratchet({ a: 5, b: 7 }, { a: 4.2, b: 7.5, c: 3 })).toEqual({ a: 5, b: 7.5, c: 3 });
  });
});

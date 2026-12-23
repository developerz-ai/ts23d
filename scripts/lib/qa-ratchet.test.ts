import { describe, expect, it } from 'bun:test';
import { QA_BASELINE, type QaBaseline } from './qa-baseline.ts';
import { applyQaBaseline, onlyKnown, type Seen } from './qa-ratchet.ts';

const seen = (part: string, code = 'T3D_CONNECT_FAR'): Seen => ({
  at: '',
  finding: { gate: 'connections-far', code, part, message: 'LOD1: a piece hangs', fix: 'sink it' },
});
const listed: QaBaseline = {
  lamp: [{ code: 'T3D_CONNECT_FAR', part: 'globe', next: 'raise the globe' }],
};
const run = (found: Seen[], baseline: QaBaseline = listed) =>
  applyQaBaseline('recipes/lamp/lamp.ts', 'lamp', found, baseline);

describe('applyQaBaseline', () => {
  it('fails a finding nobody listed, on another part or with another code', () => {
    expect(run([seen('globe')], {}).enforced[0]?.message).toBe(
      'lamp connections-far [globe]: LOD1: a piece hangs',
    );
    const { enforced, warned } = run([seen('globe'), seen('post'), seen('globe', 'T3D_QA_SKIN')]);
    expect(enforced).toHaveLength(2);
    expect(warned).toHaveLength(1);
  });

  it('warns for a listed one and says what comes next', () => {
    const { enforced, warned } = run([seen('globe'), seen('globe')]);
    expect(enforced).toEqual([]);
    expect(warned).toHaveLength(2);
    expect(warned[0]?.message).toContain('next: raise the globe');
  });

  it('fails an entry whose finding is gone', () => {
    const { enforced } = run([]);
    expect(enforced).toHaveLength(1);
    expect(enforced[0]?.message).toContain('stale baseline entry lamp T3D_CONNECT_FAR [globe]');
    expect(enforced[0]?.fix).toContain('delete the entry');
  });
});

describe('onlyKnown', () => {
  it('is false for one finding too many, and for none', () => {
    const globe = { code: 'T3D_CONNECT_FAR', part: 'globe' };
    expect(onlyKnown('lamp', [globe, { ...globe, part: 'post' }], listed)).toBe(false);
    expect(onlyKnown('post', [globe], listed)).toBe(false);
    expect(onlyKnown('lamp', [], listed)).toBe(false);
    expect(onlyKnown('lamp', [globe, globe], listed)).toBe(true);
  });
});

it('an asset named like something every object has is one nobody listed', () => {
  for (const asset of ['constructor', 'toString', '__proto__']) {
    expect(applyQaBaseline('x.ts', asset, [])).toEqual({ enforced: [], warned: [] });
    expect(applyQaBaseline('x.ts', asset, [seen('globe')]).enforced).toHaveLength(1);
    expect(onlyKnown(asset, [{ code: 'T3D_CONNECT_FAR', part: 'globe' }])).toBe(false);
  }
});

it('the list is empty and stays so: fix the asset, never add a line', () => {
  expect(QA_BASELINE).toEqual({});
});

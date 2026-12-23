// Review warnings carry stable T3D_REVIEW_* codes that `explain_error` resolves from errors.md.

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { warningsOf } from './review-warnings.ts';

const view = { view: 'SIDE', lod0: { coverage: 0.3, bboxFill: 0.8 }, lodIoU: 0.5 };
const backs = (share: number) => ({
  view: 'TOP',
  share,
  parts: [{ part: 'lid', share, area: share, at: [0, 0, 1] as const }],
});
const metrics = (mean: number) => ({
  asset: 'x',
  triangles: [1, 1, 1],
  hero: { coverage: 0.3, span: 0.1, mean, contrast: 0.01, nearBlack: 0.5, nearWhite: 0.5 },
  views: [{ ...view, lod2: view.lod0, lodIoUExact: 0.5 }],
  backs: [{ lod: 2 as const, views: [backs(0.3)] }],
});

describe('review warnings', () => {
  it('every warning has a T3D_REVIEW_* code with a row in docs/architecture/errors.md', () => {
    const codes = [...warningsOf(metrics(0.05)), ...warningsOf(metrics(0.95))].map((w) => w.code);
    const doc = readFileSync(join(import.meta.dir, '../../docs/architecture/errors.md'), 'utf8');
    expect(new Set(codes).size).toBe(8);
    for (const code of codes) {
      expect(code).toMatch(/^T3D_REVIEW_[A-Z_]+$/);
      expect(doc).toContain(`| \`${code}\` |`);
    }
  });

  it('names the part, the LOD and the view of a back over 1 %, and lets 1 % pass', () => {
    const of = (share: number) =>
      warningsOf({ ...metrics(0.5), backs: [{ lod: 2, views: [backs(share)] }] }).filter(
        (w) => w.code === 'T3D_REVIEW_BACKS',
      );
    expect(of(0.01)).toEqual([]);
    expect(of(0.3)).toHaveLength(1);
    expect(of(0.3)[0]?.message).toStartWith(
      "LOD2: 'lid' shows its back: 30.0 % of the asset in TOP",
    );
    expect(of(0.3)[0]?.fix).toContain('doubleSided: true');
  });

  it('has nothing to say of backs in a review made before they were counted', () => {
    const { backs: _none, ...older } = metrics(0.5);
    expect(warningsOf(older).map((w) => w.code)).not.toContain('T3D_REVIEW_BACKS');
  });
});

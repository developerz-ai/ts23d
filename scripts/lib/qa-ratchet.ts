// The QA ratchet: a finding listed in qa-baseline.ts warns, one that is not listed fails, and so
// does an entry whose finding is gone.

import type { Finding } from '../../src/qa/index.ts';
import type { Violation } from './files.ts';
import { QA_BASELINE, type QaBaseline, type QaException } from './qa-baseline.ts';

const BASELINE = 'scripts/lib/qa-baseline.ts';

/** A finding of one asset and where it was seen (`LOD1`, empty for a gate over the whole chain). */
export interface Seen {
  readonly at: string;
  readonly finding: Finding;
}

type Named = Pick<Finding, 'code' | 'part'>;

/** The entry that lists this finding. */
const entryOf = (known: readonly QaException[], f: Named): QaException | undefined =>
  known.find((k) => k.code === f.code && k.part === f.part);

/** An asset may be called `constructor`: only what the list itself holds counts. */
const listedFor = (baseline: QaBaseline, asset: string): readonly QaException[] =>
  Object.hasOwn(baseline, asset) ? (baseline[asset] ?? []) : [];

/** The asset has findings and the baseline lists every one: its renders may still be refreshed. */
export const onlyKnown = (
  asset: string,
  findings: readonly Named[],
  baseline: QaBaseline = QA_BASELINE,
): boolean =>
  findings.length > 0 &&
  findings.every((f) => entryOf(listedFor(baseline, asset), f) !== undefined);

/** The findings of one asset, split by the baseline. */
export function applyQaBaseline(
  file: string,
  asset: string,
  seen: readonly Seen[],
  baseline: QaBaseline = QA_BASELINE,
): { enforced: Violation[]; warned: Violation[] } {
  const known = listedFor(baseline, asset);
  const enforced: Violation[] = [];
  const warned: Violation[] = [];
  const used = new Set<QaException>();
  for (const { at, finding: f } of seen) {
    const head = `${asset} ${at ? `${at} ` : ''}${f.gate}${f.part ? ` [${f.part}]` : ''}: ${f.message}`;
    const e = entryOf(known, f);
    if (e) used.add(e);
    (e ? warned : enforced).push({
      file,
      line: 1,
      message: e ? `${head}; next: ${e.next}` : head,
      fix: f.fix,
    });
  }
  for (const e of known)
    if (!used.has(e))
      enforced.push({
        file: BASELINE,
        line: 1,
        message: `stale baseline entry ${asset} ${e.code} [${e.part}]: the finding is gone`,
        fix: `delete the entry from QA_BASELINE (the baseline only shrinks)`,
      });
  return { enforced, warned };
}

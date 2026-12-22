// `t3d explain <code>` and the MCP tool `explain_error`: a T3D_* code → what the shipped docs say
// about it, so the answer is the documented one, not a copy. Two docs hold the rows:
// docs/architecture/errors.md (thrown codes, warnings; first cell = the code) and docs/idea/06-qa.md
// (QA gates; first cell = the gate, and `floating-parts` is `T3D_QA_FLOATING_PARTS`). Columns are
// named by each table's own header.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Ts23dError } from '../../core/index.ts';
import { packageRoot } from '../package-root.ts';
import { closest } from '../suggest.ts';

const DOCS = [
  ['docs', 'idea', '06-qa.md'],
  ['docs', 'architecture', 'errors.md'],
] as const;

export interface Explained {
  readonly code: string;
  /** The `##`/`###` heading the row sits under. */
  readonly section: string;
  /** Header → cell, e.g. { Cause: '…', Fix: '…' }. */
  readonly columns: Readonly<Record<string, string>>;
}

const cells = (row: string): string[] =>
  row
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim());

/** `T3D_QA_FLOATING_PARTS` → `floating-parts`; undefined for a code no gate owns. */
const gateOf = (code: string): string | undefined =>
  /^T3D_QA_([A-Z0-9_]+)$/.exec(code)?.[1]?.toLowerCase().replaceAll('_', '-');

/** Every documented row for `code` in `doc` (markdown). */
export function explainIn(doc: string, code: string): Explained[] {
  const gate = gateOf(code);
  const names = (cell = ''): boolean =>
    cell === `\`${code}\`` || (gate !== undefined && cell.startsWith(`\`${gate}\``));
  const found: Explained[] = [];
  let section = '';
  let header: string[] = [];
  for (const line of doc.split('\n')) {
    if (line.startsWith('#')) section = line.replace(/^#+\s*/, '');
    if (!line.startsWith('|')) {
      header = [];
      continue;
    }
    const row = cells(line);
    if (header.length === 0) {
      header = row;
      continue;
    }
    if (!names(row[0])) continue;
    const columns: Record<string, string> = {};
    header.forEach((h, i) => {
      const cell = row[i];
      // The cell that only repeats the code says nothing about it.
      if (i > 0 && cell !== undefined && cell !== `\`${code}\``) columns[h] = cell;
    });
    if (Object.keys(columns).length > 0) found.push({ code, section, columns });
  }
  return found;
}

/** Paragraphs of `doc` that name `code`: opt-in gates and a few warnings have no table row. */
function mentionsIn(doc: string, code: string): Explained[] {
  let section = '';
  return doc.split('\n').flatMap((line) => {
    if (line.startsWith('#')) section = line.replace(/^#+\s*/, '');
    const says = !/^[|#]/.test(line) && line.includes(`\`${code}\``);
    return says ? [{ code, section, columns: { Note: line.trim() } }] : [];
  });
}

/** The documented rows for `code`; an unknown or malformed code is T3D_CLI_USAGE with the fix. */
export async function explain(code: string, root = packageRoot()): Promise<Explained[]> {
  if (!/^T3D_[A-Z0-9_]+$/.test(code))
    throw new Ts23dError('T3D_CLI_USAGE', {
      cause: `'${code}' is not a ts23d error code`,
      fix: 'pass the code as printed, e.g. T3D_PART_UNKNOWN (upper case, T3D_ prefix)',
    });
  const gone: string[] = [];
  const docs = await Promise.all(
    DOCS.map((d) => {
      const file = join(root, ...d);
      return readFile(file, 'utf8').catch(() => {
        gone.push(file);
        return '';
      });
    }),
  );
  const rows = docs.flatMap((d) => explainIn(d, code));
  if (rows.length > 0) return rows;
  const mentions = docs.flatMap((d) => mentionsIn(d, code));
  if (mentions.length > 0) return mentions;
  if (gone.length > 0)
    throw new Ts23dError('T3D_CLI_USAGE', {
      cause: `cannot look up ${code}: ${gone.join(' and ')} cannot be read`,
      fix: 'install the package again: bun add -d @developerz.ai/ts23d (in a checkout: restore the file)',
    });
  const known = [...new Set(docs.join('\n').match(/T3D_[A-Z0-9_]*[A-Z0-9]/g) ?? [])].sort();
  throw new Ts23dError('T3D_CLI_USAGE', {
    cause: `${code} is not in docs/architecture/errors.md or docs/idea/06-qa.md`,
    fix: `did you mean ${closest(code, known)}? For a code newer than the docs, the \`fix:\` printed with it is the authority`,
  });
}

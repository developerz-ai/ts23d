// `t3d explain <T3D_CODE…>`: what the docs say about an error code, a QA finding or a review
// warning, without opening them. The rows come from mcp/explain.ts, which the MCP tool
// `explain_error` uses too.

import { isTs23dError } from '../core/index.ts';
import { wrap } from './flag-help.ts';
import { usage } from './flags.ts';
import { type Explained, explain } from './mcp/explain.ts';
import { envelope, printError } from './report.ts';
import { unknownWord } from './suggest.ts';

/** `qa_gaps`, `T3D-QA-GAPS`, `T3D_QA_GAPS:` → `T3D_QA_GAPS`. */
const codeOf = (word: string): string => {
  const bare = word.toUpperCase().replaceAll('-', '_').replace(/:$/, '');
  return bare.startsWith('T3D_') ? bare : `T3D_${bare}`;
};

function wanted(argv: readonly string[]): string[] {
  const words = argv.filter((a) => a !== '--json');
  const flag = words.find((a) => a.startsWith('-'));
  if (flag) throw unknownWord('flag', flag, ['--json', '--help'], ['explain', ...argv]);
  if (words.length === 0)
    throw usage('t3d explain needs an error code', 't3d explain T3D_QA_FLOATING_PARTS');
  return words.map(codeOf);
}

/** Markdown cell → terminal text: links keep their words. */
const plain = (cell: string): string =>
  cell.replaceAll(/\[([^\]]+)\]\([^)]+\)/g, '$1').replaceAll('\\|', '|');

function print(rows: readonly Explained[]): void {
  for (const r of rows) {
    console.log(`${r.code}   (${plain(r.section)})`);
    for (const [name, cell] of Object.entries(r.columns))
      console.log(`  ${wrap(`${name.toLowerCase()}: ${plain(cell)}`, 4)}`);
  }
}

export async function explainMain(argv: readonly string[], json: boolean): Promise<number> {
  try {
    const explained: Explained[] = [];
    for (const code of wanted(argv)) explained.push(...(await explain(code)));
    if (json) envelope(true, { explained });
    else print(explained);
    return 0;
  } catch (e) {
    if (isTs23dError(e)) return printError(e, json);
    throw e;
  }
}

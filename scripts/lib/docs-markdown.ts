// The little markdown scripts/docs-refs.ts needs: links, code (spans and fenced blocks) and heading
// anchors, each with its line.

export interface DocPage {
  /** Path from the repository root. */
  readonly file: string;
  readonly text: string;
}

interface Code {
  readonly code: string;
  /** A block's is its first code line. */
  readonly line: number;
  /** A `span` in prose, not a fenced block. */
  readonly inline: boolean;
}

interface Row {
  readonly text: string;
  readonly line: number;
  /** Which fenced block this row belongs to; undefined in prose. The fence rows are dropped. */
  readonly block: number | undefined;
}

const SPAN = /(`+)(.+?)\1(?!`)/g;

/** The rows of a page, each marked prose or code. */
function rowsOf(text: string): Row[] {
  let fence: string | undefined;
  let block = 0;
  return text.split('\n').flatMap((row, i) => {
    const mark = /^\s*(```+|~~~+)/.exec(row)?.[1];
    if (mark && !fence) {
      fence = mark;
      block++;
      return [];
    }
    if (fence && mark?.startsWith(fence)) {
      fence = undefined;
      return [];
    }
    return [{ text: row, line: i + 1, block: fence ? block : undefined }];
  });
}

const parsed = new Map<string, readonly Code[]>();

/** Every code span, and every fenced block as one entry. */
export function codeOf(text: string): readonly Code[] {
  const known = parsed.get(text);
  if (known) return known;
  const blocks = new Map<number, Row[]>();
  const out: Code[] = [];
  for (const row of rowsOf(text)) {
    if (row.block !== undefined) blocks.set(row.block, [...(blocks.get(row.block) ?? []), row]);
    else
      for (const m of row.text.matchAll(SPAN))
        out.push({ code: (m[2] ?? '').trim(), line: row.line, inline: true });
  }
  for (const rows of blocks.values())
    out.push({ code: rows.map((r) => r.text).join('\n'), line: rows[0]?.line ?? 1, inline: false });
  parsed.set(text, out);
  return out;
}

/** `[text](target)` and `[ref]: target` in prose; a link inside a code span is text. */
export function linksOf(text: string): { target: string; line: number }[] {
  return rowsOf(text)
    .filter((r) => r.block === undefined)
    .flatMap(({ text: row, line }) =>
      [
        ...row
          .replace(SPAN, (s) => ' '.repeat(s.length))
          .matchAll(/\]\(\s*<?([^)\s>]+)>?[^)]*\)|^\[[^\]]+\]:\s*(\S+)/g),
      ].map((m) => ({ target: m[1] ?? m[2] ?? '', line })),
    );
}

/** GitHub's anchor for every heading (`-1`, `-2` for repeats), and every `<a id>`. */
export function slugsOf(text: string): Set<string> {
  const out = new Set<string>();
  for (const { text: row, block } of rowsOf(text)) {
    if (block !== undefined) continue;
    for (const m of row.matchAll(/<a (?:id|name)="([^"]+)"/g)) out.add(m[1] ?? '');
    const heading = /^#{1,6}\s+(.*?)\s*#*$/.exec(row)?.[1];
    if (heading === undefined) continue;
    const slug = heading
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[`*]|<[^>]+>/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .trim()
      .replace(/\s/g, '-');
    let anchor = slug;
    for (let n = 1; out.has(anchor); n++) anchor = `${slug}-${n}`;
    out.add(anchor);
  }
  return out;
}

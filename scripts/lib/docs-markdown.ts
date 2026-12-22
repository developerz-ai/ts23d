// The little markdown scripts/docs-refs.ts needs: links (markdown and HTML), code (spans and fenced
// blocks) and heading anchors, each with its line.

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
/** A row that opens a block: the info string of a backtick fence holds no backtick. */
const OPENS = /^\s*(?:(`{3,})[^`]*|(~{3,}).*)$/;
const FENCE_ONLY = /^\s*(`{3,}|~{3,})\s*$/;

/** The rows of a page, each marked prose or code. */
function rowsOf(text: string): Row[] {
  let fence: string | undefined;
  let block = 0;
  return text.split('\n').flatMap((row, i) => {
    if (fence === undefined) {
      const open = OPENS.exec(row);
      if (open) {
        fence = open[1] ?? open[2];
        block++;
        return [];
      }
    } else if (FENCE_ONLY.exec(row)?.[1]?.startsWith(fence)) {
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
    if (row.block !== undefined) {
      const rows = blocks.get(row.block);
      if (rows) rows.push(row);
      else blocks.set(row.block, [row]);
    } else
      for (const m of row.text.matchAll(SPAN))
        out.push({ code: (m[2] ?? '').trim(), line: row.line, inline: true });
  }
  for (const rows of blocks.values())
    out.push({ code: rows.map((r) => r.text).join('\n'), line: rows[0]?.line ?? 1, inline: false });
  parsed.set(text, out);
  return out;
}

const OPEN = /\]\(\s*/g;
const REFERENCE = /^\[[^\]]+\]:[ \t]*<?([^\s>]+)/gm;
const TAG = /<[a-z](?:[^<>"']|"[^"]*"|'[^']*')*>/gi;
/** One HTML attribute, read whole: a value that quotes `href=` is no link. It may go without quotes. */
const ATTRIBUTE = /\s([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

/** The target of `](target "title")` that starts at `from`; undefined when no bracket closes it. */
function targetAt(text: string, from: number): string | undefined {
  const angled = /^<([^<>\n]*)>/.exec(text.slice(from, from + 500))?.[1];
  let end = from + (angled === undefined ? 0 : angled.length + 2);
  if (angled === undefined)
    for (let depth = 0; end < text.length && !/\s/.test(text[end] ?? ''); end++) {
      if (text[end] === '(') depth++;
      else if (text[end] === ')' && depth-- === 0) break;
    }
  const closes = /^\s*(?:"[^"]*"|'[^']*')?\s*\)/.test(text.slice(end, end + 500));
  return closes ? (angled ?? text.slice(from, end)) : undefined;
}

/** `s` as blanks: what follows keeps its place and its line. */
const blank = (s: string): string => s.replace(/[^\n]/g, ' ');

/** Every link and image in prose, markdown or HTML; one in code or in an HTML comment is text. */
export function linksOf(text: string): { target: string; line: number }[] {
  const rows = text.split('\n').map(() => '');
  for (const r of rowsOf(text))
    if (r.block === undefined) rows[r.line - 1] = r.text.replace(SPAN, blank);
  const prose = rows.join('\n').replace(/<!--.*?-->/gs, blank);
  const found: { target: string; at: number }[] = [];
  for (const m of prose.matchAll(OPEN)) {
    const target = targetAt(prose, m.index + m[0].length);
    if (target) found.push({ target, at: m.index });
  }
  for (const m of prose.matchAll(REFERENCE)) found.push({ target: m[1] ?? '', at: m.index });
  for (const tag of prose.matchAll(TAG))
    for (const m of tag[0].matchAll(ATTRIBUTE)) {
      const target = m[2] ?? m[3] ?? m[4] ?? '';
      if (target && /^(?:href|src)$/i.test(m[1] ?? ''))
        found.push({ target, at: tag.index + m.index });
    }
  let [line, from] = [1, 0];
  return found
    .sort((a, b) => a.at - b.at)
    .map(({ target, at }) => {
      for (; from < at; from++) if (prose[from] === '\n') line++;
      return { target, line };
    });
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

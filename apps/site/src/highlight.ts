// Light syntax colouring for the recipe source and the engine snippets: comments, strings, numbers
// and keywords, as `tok-*` spans. Pure text in, escaped HTML out.

import { escapeHtml, Html } from './page/html.ts';

const KEYWORDS =
  /\b(import|from|export|const|let|for|of|if|else|return|function|as|type|interface|new|await|var|true|false|null|undefined)\b/;
// Order matters: comments and strings swallow anything that looks like a keyword inside them.
const token = (comment: string): RegExp =>
  new RegExp(
    [
      comment,
      String.raw`('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|\x60(?:\\.|[^\x60\\])*\x60)`,
      String.raw`\b(\d+(?:\.\d+)?)\b`,
      KEYWORDS.source,
    ].join('|'),
    'g',
  );
const TOKENS = {
  ts: token(String.raw`(\/\/[^\n]*|\/\*[\s\S]*?\*\/)`),
  /** GDScript and shell: `#` starts a comment. */
  hash: token(String.raw`(#[^\n]*)`),
} as const;
const CLASSES = ['tok-comment', 'tok-string', 'tok-number', 'tok-keyword'];

export function highlight(source: string, syntax: keyof typeof TOKENS = 'ts'): Html {
  let out = '';
  let last = 0;
  for (const m of source.matchAll(TOKENS[syntax])) {
    out += escapeHtml(source.slice(last, m.index));
    const group = m.slice(1).findIndex((g) => g !== undefined);
    out += `<span class="${CLASSES[group] ?? ''}">${escapeHtml(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  return new Html(out + escapeHtml(source.slice(last)));
}

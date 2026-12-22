import { expect, test } from 'bun:test';
import { highlight } from './highlight.ts';

test('source text is escaped, inside and outside tokens', () => {
  const out = highlight(`const a = '<b>'; // <script>\na < b`).text;
  expect(out).not.toMatch(/<(?!\/?span)/);
  expect(out).toContain(`<span class="tok-string">&#39;&lt;b&gt;&#39;</span>`);
  expect(out).toContain('<span class="tok-comment">// &lt;script&gt;</span>\na &lt; b');
});

test('a keyword inside a comment or string is not coloured twice', () => {
  expect(highlight('// return 1').text).toBe('<span class="tok-comment">// return 1</span>');
});

test('# is a comment in GDScript and shell only', () => {
  expect(highlight('play() # now', 'hash').text).toContain(
    '<span class="tok-comment"># now</span>',
  );
  expect(highlight('x.#y', 'ts').text).not.toContain('tok-comment');
});

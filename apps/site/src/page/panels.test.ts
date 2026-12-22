import { describe, expect, test } from 'bun:test';
import { FACTS, itemOf } from './fixture.ts';
import { delta, linked, measuresHtml, qualityHtml, rendersHtml, sourcesHtml } from './panels.ts';

const NONE = { ...FACTS, measures: [], sources: [], images: {} };

test('a panel with nothing to say is empty, so the page hides it', () => {
  expect(measuresHtml(NONE).text).toBe('');
  expect(sourcesHtml(NONE).text).toBe('');
  expect(rendersHtml(itemOf('a'), NONE).text).toBe('');
  const bare = itemOf('a', { media: null });
  expect(qualityHtml(bare, NONE).text).toBe('');
});

describe('measures', () => {
  const out = measuresHtml(FACTS).text;

  test('only a figure inside the 2 % gate reads as ok; a missing one shows no number', () => {
    expect(out).toContain('<td class="ok">+1.4%</td>');
    expect(out).toContain('<td>+10.0%</td>');
    expect(out).toContain('<th scope="row">keel</th><td>1.00 m</td><td>–</td><td>–</td><td></td>');
  });

  test('labels are escaped and rows are headed', () => {
    expect(out).toContain('<th scope="row">hull &lt;length&gt;</th>');
  });

  test('a difference that rounds to nothing has no sign', () => {
    expect(delta(3, 3.0001)).toBe('0.0%');
    expect(delta(3, 2.9999)).toBe('0.0%');
    expect(delta(2, 1.9)).toBe('-5.0%');
  });
});

test('every address in a source is a link, named by its host; the rest stays text', () => {
  expect(linked('x (https://www.a.example/p) · https://b.example/q').text).toBe(
    'x (<a href="https://www.a.example/p" rel="noopener">a.example</a>) · ' +
      '<a href="https://b.example/q" rel="noopener">b.example</a>',
  );
  expect(linked('https://').text).toBe('https://');
});

test('a render reserves its place: natural size, and the PNG behind it', () => {
  const out = rendersHtml(itemOf('a'), FACTS).text;
  expect(out).toContain('src="/s/sheet.webp" width="1200" height="840"');
  expect(out).toContain('<a href="/s/sheet.png" target="_blank"');
});

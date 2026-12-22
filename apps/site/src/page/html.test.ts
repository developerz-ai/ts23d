import { describe, expect, test } from 'bun:test';
import { external, html } from './html.ts';

describe('html', () => {
  test('a value can never open a tag or leave an attribute', () => {
    const evil = `"><img src=x onerror=alert(1)>'&`;
    expect(html`<a title="${evil}">${evil}</a>`.text).toBe(
      '<a title="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;&#39;&amp;">' +
        '&quot;&gt;&lt;img src=x onerror=alert(1)&gt;&#39;&amp;</a>',
    );
  });

  test('nested html and lists pass through once; missing values print nothing', () => {
    const items = ['a', 'b & c'].map((x) => html`<li>${x}</li>`);
    expect(html`<ul>${items}</ul>${null}${undefined}${false}${0}`.text).toBe(
      '<ul><li>a</li><li>b &amp; c</li></ul>0',
    );
  });
});

describe('external', () => {
  test('a source that is not a web address is text, never a link', () => {
    expect(external('javascript:alert(1)', 'x').text).toBe('x');
    expect(external('https://a.example/?a=1&b=2', 'a').text).toBe(
      '<a href="https://a.example/?a=1&amp;b=2" rel="noopener">a</a>',
    );
  });
});

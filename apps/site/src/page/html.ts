// HTML as text, escaped by default: the page's cards and asset facts are rendered by the same pure
// functions at build (static pages for crawlers, agents and visitors without JavaScript) and in the
// browser (moving from asset to asset). Values are escaped; only `Html` made here passes through.

/** Markup made by `html`: safe to put into a page as it is. */
export class Html {
  constructor(readonly text: string) {}
  toString(): string {
    return this.text;
  }
}

export type Value = Html | string | number | null | undefined | false | readonly Value[];

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

const render = (v: Value): string => {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Html) return v.text;
  if (typeof v === 'object') return v.map(render).join('');
  return escapeHtml(String(v));
};

/** Tagged template: every value is escaped unless it is `Html` (or a list of it). */
export const html = (parts: TemplateStringsArray, ...values: readonly Value[]): Html =>
  new Html(parts.reduce((out, part, i) => out + render(values[i - 1]) + part));

/** Nothing: a slot with no content (its panel hides itself). */
export const EMPTY = new Html('');

/** A link that leaves the site. Anything but http(s) renders as plain text. */
export const external = (href: string, text: string): Html =>
  /^https?:\/\//.test(href) ? html`<a href="${href}" rel="noopener">${text}</a>` : html`${text}`;

// The links on the pages the npm package ships. A page links to its neighbours in the repository, and
// the package leaves some of them out (renders, plans, contributor pages): there a relative link is
// dead. Such a link becomes GitHub's address of the same file at the release's tag; a link to a file
// the package holds stays relative. scripts/pack.ts applies this to the packed bytes, never to the
// working tree, and scripts/pack-smoke.ts counts what is dead in the result.

import { resolve } from './docs-refs.ts';
import { type DocPage, targetsOf } from './lib/docs-markdown.ts';

/** Where the repository can be read at the version being packed. */
export interface Source {
  /** `owner/name` on GitHub. */
  readonly repo: string;
  /** The release's tag, `vX.Y.Z`. */
  readonly tag: string;
}

export interface PageLink {
  readonly file: string;
  readonly line: number;
  readonly target: string;
  /** The path from the package's (and the repository's) root it leads to. */
  readonly to: string;
}

export const isPage = (path: string): boolean => path.endsWith('.md') || path === 'llms.txt';

/** The files of a listing and every folder above one: what a relative link can lead to. */
export function places(files: Iterable<string>): ReadonlySet<string> {
  const out = new Set(['']);
  for (const f of files)
    for (let p = f; !out.has(p); p = p.slice(0, Math.max(0, p.lastIndexOf('/')))) out.add(p);
  return out;
}

interface Found extends PageLink {
  readonly start: number;
  /** `#anchor` or `?query`, kept as it is. */
  readonly rest: string;
}

/** The relative links of a page that lead to nothing in `shipped`. */
function leading(page: DocPage, shipped: ReadonlySet<string>): Found[] {
  return targetsOf(page.text).flatMap(({ target, line, start }) => {
    if (/^(?:[a-z][a-z+.-]*:|\/\/|#)/i.test(target)) return [];
    const path = target.replace(/[#?].*$/s, '');
    const to = resolve(page.file, path);
    if (shipped.has(to)) return [];
    return [{ file: page.file, line, target, to, start, rest: target.slice(path.length) }];
  });
}

/** Every relative link on `pages` whose target the package lacks. */
export const deadLinks = (pages: readonly DocPage[], shipped: ReadonlySet<string>): PageLink[] =>
  pages.flatMap((p) =>
    leading(p, shipped).map(({ file, line, target, to }) => ({ file, line, target, to })),
  );

const IMAGE = /\.(?:png|jpe?g|webp|gif|svg)$/i;

function addressOf(to: string, { repo, tag }: Source, tracked: ReadonlySet<string>): string {
  // Name by name: `encodeURI` leaves a `#` or `?` of a file's name to cut the address short. And a
  // bracket would end a Markdown link, an apostrophe an attribute of a tag.
  const path = to
    .split('/')
    .map((name) =>
      encodeURIComponent(name).replace(/[()']/g, (c) => `%${c.charCodeAt(0).toString(16)}`),
    )
    .join('/');
  const folder = [...tracked].some((f) => f.startsWith(`${to}/`));
  if (IMAGE.test(to) && !folder) return `https://raw.githubusercontent.com/${repo}/${tag}/${path}`;
  return `https://github.com/${repo}/${folder ? 'tree' : 'blob'}/${tag}/${path}`;
}

/**
 * `page` with each link the package cannot follow pointing at GitHub; everything between two links
 * is copied. `lost`: links to what the repository does not hold either, which no address would mend.
 */
export function mendLinks(
  page: DocPage,
  shipped: ReadonlySet<string>,
  tracked: ReadonlySet<string>,
  source: Source,
): { readonly text: string; readonly lost: readonly PageLink[] } {
  let text = '';
  let from = 0;
  const lost: PageLink[] = [];
  for (const { start, rest, ...link } of leading(page, shipped)) {
    if (!tracked.has(link.to)) {
      lost.push(link);
      continue;
    }
    text += page.text.slice(from, start) + addressOf(link.to, source, tracked) + rest;
    from = start + link.target.length;
  }
  return { text: text + page.text.slice(from), lost };
}

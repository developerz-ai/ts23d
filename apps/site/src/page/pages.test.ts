import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { scan, scanNeural, unrendered } from '../../media-scan.ts';
import { viewKey, viewOf } from '../tier-toggle.ts';
import { FACTS, itemOf } from './fixture.ts';
import { clip } from './head.ts';
import { html } from './html.ts';
import { FEATURED } from './lead.ts';
import { assetPage, assetPages, fill, homePage, type Site } from './pages.ts';

const SHELL = await Bun.file(join(import.meta.dir, '../../index.html')).text();
const RECIPES = join(import.meta.dir, '../../../../recipes');
const evil = itemOf('zz_evil', { title: '</script><b>"x"' });
const site: Site = {
  base: '/s/',
  items: [itemOf('tiger_1'), itemOf('roadster_v10'), evil],
  neural: {},
  factsOf: () => FACTS,
};
const pageOf = (name: string): string => {
  const v = viewOf(name, null, site.items, site.neural);
  if (!v) throw new Error(`no view of ${name}`);
  return assetPage(SHELL, site, v);
};

describe('fill', () => {
  test('a slot the shell lost, or has twice, fails instead of dropping content', () => {
    const slots = { title: html`x` };
    expect(() => fill('<p></p>', slots)).toThrow('found 0');
    expect(() => fill('<p data-slot="title"></p><b data-slot="title"></b>', slots)).toThrow(
      'found 2',
    );
  });

  test('content is taken as it is, `$&` included', () => {
    expect(fill('<p class="a" data-slot="t" id="b"></p>', { t: html`${'$& $1'}` })).toBe(
      '<p class="a" data-slot="t" id="b">$&amp; $1</p>',
    );
  });
});

describe('the asset page', () => {
  const page = pageOf('tiger_1');

  test('holds the asset without JavaScript: title, facts, sources, commands', () => {
    expect(page).toContain('<title>The tiger_1 &quot;tank&quot; &lt;mk I&gt; · ts23d</title>');
    for (const text of ['54.9k', '8.45 m × 3.56 m × 3.00 m', 'a.example', 't3d build'])
      expect(page).toContain(text);
    expect(page).not.toMatch(/<[^>]*data-slot="(title|lods|measures|use|renders)"[^>]*><\//);
  });

  test('without JavaScript no control that needs it is shown, the tier switch included', () => {
    const hidden = /<noscript>\s*<style>([^{]*)\{ display: none \}/.exec(page)?.[1] ?? '';
    expect(hidden.split(',').map((s) => s.trim())).toContain('.tier-switch');
  });

  test('shows the asset view and leaves the home view out', () => {
    expect(page).toContain('data-view="asset" data-filled="tiger_1@cpu"');
    expect(page).toContain('<div data-view="home" hidden>');
    expect(page).not.toContain('class="showcase"');
  });

  test('one recipe with two tiers declares the tier it holds, so the other one is filled in', () => {
    const items = [itemOf('ranger')];
    const neural = { ranger: scanNeural(RECIPES)['ranger'] ?? [] };
    const built = new Map(assetPages(SHELL, { ...site, items, neural })).get('ranger/index.html');
    const cpu = viewOf('ranger', 'cpu', items, neural);
    const model = viewOf('ranger', null, items, neural);
    if (!cpu || !model) throw new Error('no view of ranger');
    expect(cpu.item).toBe(model.item);
    expect(built).toContain(`data-filled="${viewKey(model)}"`);
    expect(built).toMatch(/<[^>]*class="[^"]*\btier-switch\b/);
    expect(viewKey(cpu)).not.toBe(viewKey(model));
  });

  test('names itself as its canonical address and shares its own render', () => {
    const url = 'https://developerz-ai.github.io/s/tiger_1/';
    expect(page).toContain(`<link rel="canonical" href="${url}" />`);
    expect(page).toContain(
      '<meta property="og:image" content="https://developerz-ai.github.io/s/media/tiger_1/hero.webp" />',
    );
  });

  test('a title can neither close the JSON-LD script nor break the page', () => {
    const bad = pageOf('zz_evil');
    const data = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(bad)?.[1] ?? '';
    expect(JSON.parse(data)).toMatchObject({ '@type': '3DModel', name: '</script><b>"x"' });
    expect(bad).not.toContain('<b>"x"');
  });

  test('a licence is stated only when the recipe is the whole source', () => {
    expect(page).toContain('"license"');
    const map = itemOf('map');
    const { media } = map;
    if (!media) throw new Error('fixture without media');
    const data = { ...map, media: { ...media, data: ['© OpenStreetMap contributors, ODbL'] } };
    const v = viewOf('map', null, [data], {});
    if (!v) throw new Error('no view of map');
    expect(assetPage(SHELL, { ...site, items: [data] }, v)).not.toContain('"license"');
  });
});

test('home holds every card and the lead render; the sitemap every address', () => {
  const page = homePage(SHELL, site);
  expect(page).toContain('class="showcase"');
  for (const { name } of site.items) expect(page).toContain(`href="/s/${name}/"`);
  expect(page).not.toMatch(/<[^>]*data-slot="(grid|chips|lead-image|how-three)"[^>]*><\//);
  const pages = new Map(assetPages(SHELL, site));
  expect([...pages.keys()]).toContain('tiger_1/index.html');
  expect(pages.get('sitemap.xml')?.match(/<loc>/g)).toHaveLength(site.items.length + 1);
});

test('a long description is cut at a word', () => {
  expect(clip('one two three', 9)).toBe('one two…');
  expect(clip('one two', 9)).toBe('one two');
  expect(clip('one two, three four', 12)).toBe('one two…');
});

describe('the committed recipes', () => {
  const found = scan(RECIPES);

  test('the home stage shows only assets that exist and are code alone', () => {
    const neural = scanNeural(RECIPES);
    const names = new Set(found.map((f) => f.entry.name));
    expect(FEATURED.filter((n) => !names.has(n))).toEqual([]);
    expect(FEATURED.filter((n) => neural[n] || neural[`${n}_hybrid`])).toEqual([]);
  });

  test('a render with no size would shift the page as it loads', () => {
    for (const { entry, facts } of found)
      for (const [image, size] of Object.entries(facts.images))
        expect([entry.name, image, size.width > 0 && size.height > 0]).toEqual([
          entry.name,
          image,
          true,
        ]);
  });

  test('a recipe is unrendered only while none of its assets has a manifest', () => {
    const [first] = found;
    if (!first) throw new Error('no committed renders');
    const rest = found.filter((f) => f.entry.folder !== first.entry.folder);
    expect(unrendered(RECIPES, rest)).toContain(first.entry.folder);
    expect(unrendered(RECIPES, found)).not.toContain(first.entry.folder);
  });
});

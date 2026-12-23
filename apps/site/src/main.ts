// Entry: the router over two views, home (stage, gallery, how it works) and one asset's page. Every
// address is a real page (route.ts, page/pages.ts), so the first view needs none of this; from then
// on a click swaps the view in place, which keeps compiled assets, and Back returns to the same
// card at the same scroll position. This chunk is the gallery alone: the asset page is a second
// chunk, the viewer (three.js) a third, the recipe compiler a worker, each fetched when needed.

import './style.css';
import { MEDIA, NEURAL, UNRENDERED } from 'virtual:ts23d-media';
import type { AssetPage } from './asset-page.ts';
import { addCopyButtons } from './copy.ts';
import { announce, must } from './dom.ts';
import { Gallery } from './gallery.ts';
import { type Item, itemsOf } from './item.ts';
import { HOME_TITLE } from './page/titles.ts';
import {
  assetPath,
  type Cause,
  hashAsset,
  isPlainClick,
  landing,
  queryOf,
  routeOf,
  searchOf,
} from './route.ts';
import { startStage } from './stage-button.ts';
import { type View, viewKey, viewOf } from './tier-toggle.ts';
import { type Left, type Mark, Trail } from './trail.ts';

const base = import.meta.env.BASE_URL;
let items = itemsOf(MEDIA);
const home = must('[data-view="home"]');
const page = must('[data-view="asset"]');
const main = must('main');
const known = (name: string): boolean => items.some((i) => i.name === name);

/** Absent on an asset's static page, which leaves the home view out: going home loads that page. */
const gallery = home.childElementCount
  ? new Gallery(home, { base, neural: NEURAL }, (q) => keepQuery(searchOf(q)))
  : null;

let typing = 0;
/** The search typed but not yet in the URL (Safari refuses more than 100 changes in 30 s). */
let unsaved: string | null = null;
function keepQuery(search: string): void {
  unsaved = search;
  clearTimeout(typing);
  typing = window.setTimeout(saveQuery, 250);
}
function saveQuery(): void {
  if (unsaved !== null) history.replaceState(history.state, '', `${base}${unsaved}`);
  unsaved = null;
}

/** The asset view shown (`viewKey`), or null for home. */
let current: string | null = null;
let asset: Promise<AssetPage> | null = null;
const assetChunk = () => import('./asset-page.ts');
const assetPage = (): Promise<AssetPage> => {
  asset ??= assetChunk().then(({ AssetPage }) => new AssetPage(page, NEURAL, base));
  return asset;
};

/** True until the recipes with no committed renders are listed: a name may still turn up. */
let listing = UNRENDERED.length > 0;

/** Show what the address names. */
function route(cause: Cause): void {
  const old = hashAsset(location.hash, known);
  if (old)
    history.replaceState(history.state, '', assetPath(base, old.name, old.tier, location.search));
  const to = routeOf(base, location);
  const view = to?.view === 'asset' ? viewOf(to.name, to.tier, items, NEURAL) : null;
  if (view) void openAsset(view, cause);
  else {
    // A name nobody knows (yet): the gallery says so, searching for it.
    if (to?.view === 'asset' && !listing)
      history.replaceState(
        history.state,
        '',
        `${base}${searchOf({ text: to.name, category: null })}`,
      );
    openHome(cause);
  }
}

async function openAsset(view: View<Item>, cause: Cause): Promise<void> {
  const { base: item, tier } = view;
  const key = viewKey(view);
  const asked = view.both && tier === 'cpu' ? 'cpu' : null;
  const path = assetPath(base, item.name, asked, location.search);
  if (location.pathname + location.search !== path)
    history.replaceState(history.state, '', path + location.hash);
  if (key === current) {
    // Back from an anchor on the page already shown: only the scroll position differs.
    if (!page.hidden) settle(cause);
    return;
  }
  current = key;
  let to: AssetPage;
  try {
    to = await assetPage();
  } catch (error) {
    if (current !== key) return;
    // The chunk is gone (the site was published again): the asset's own page has the new one.
    console.warn('ts23d: loading the asset page instead of opening it here', error);
    if (cause !== 'load') location.assign(path);
    return;
  }
  if (current !== key) return;
  home.hidden = true;
  page.hidden = false;
  const filled = to.open(view, items);
  // Where the page was left is a place on the filled page; before that it is too short.
  if (cause === 'pop' || cause === 'load') await filled;
  if (current !== key) return;
  settle(cause);
  if (cause === 'push') must('#asset-h').focus({ preventScroll: true });
}

function openHome(cause: Cause): void {
  if (!gallery) {
    if (cause !== 'load') location.reload();
    return;
  }
  // A chunk that did not load has nothing to close; `openAsset` dealt with it.
  if (current)
    void asset?.then(
      (a) => a.close(),
      () => undefined,
    );
  current = null;
  document.title = HOME_TITLE;
  page.hidden = true;
  home.hidden = false;
  gallery.show(queryOf(location.search));
  settle(cause);
}

/** Scroll, and focus what the visitor landed on. */
function settle(cause: Cause): void {
  const left = trail.left(history.state as Mark | null);
  const target = document.getElementById(location.hash.slice(1));
  const to = landing(cause, left?.y ?? null, target !== null);
  if (typeof to === 'number') scrollTo({ top: to, behavior: 'instant' });
  else if (to === 'anchor' && target) {
    target.scrollIntoView();
    if (cause === 'push' && target.tabIndex < 0) target.focus({ preventScroll: true });
  }
  if (cause === 'pop' && left?.card) gallery?.focus(left.card);
}

const trail = new Trail(history.state as Mark | null);

/** How the view shown looks now. */
const here = (): Left => {
  const card = document.activeElement?.closest<HTMLElement>('[data-asset]')?.dataset['asset'];
  return { y: scrollY, card: card ?? null };
};

/** Note where this view is left, on its own history entry. */
function leave(): void {
  saveQuery();
  history.replaceState(trail.leave(here()), '');
}

document.addEventListener('click', (e) => {
  const link = e.target instanceof Element ? e.target.closest('a') : null;
  if (!link || e.defaultPrevented) return;
  const plain = isPlainClick({
    button: e.button,
    modified: e.metaKey || e.ctrlKey || e.shiftKey || e.altKey,
    target: link.target,
    download: link.hasAttribute('download'),
    sameOrigin: link.origin === location.origin,
  });
  const to = plain ? routeOf(base, link) : null;
  if (!to) return;
  // An anchor on this page, and a view this document cannot show, are the browser's.
  const anchor = link.pathname === location.pathname && link.hash !== '';
  if (anchor) leave();
  if (anchor || (to.view === 'home' ? !gallery : !known(to.name))) return;
  e.preventDefault();
  leave();
  // "Gallery" on the asset page leads back to the search the visitor came from.
  if (current === null)
    must<HTMLAnchorElement>('[data-gallery-link]').href = `${base}${location.search}#gallery`;
  // What the visitor set for the whole site (`?quality=low`) goes along to an asset.
  const kept = to.view === 'asset' ? assetPath(base, to.name, to.tier, location.search) : null;
  history.pushState(trail.push(), '', kept ? kept + link.hash : link.href);
  route('push');
});

// The CPU tier / Model tier switch on an asset's page is a change of address, not a new entry.
page.addEventListener('change', (e) => {
  const input = e.target;
  if (!(input instanceof HTMLInputElement) || input.dataset['tier'] === undefined) return;
  const name = current?.split('@')[0] ?? '';
  history.replaceState(
    history.state,
    '',
    assetPath(base, name, input.value === 'cpu' ? 'cpu' : null, location.search),
  );
  route('replace');
});

history.scrollRestoration = 'manual';
addEventListener('popstate', () => {
  unsaved = null; // it belonged to the entry just left
  history.replaceState(trail.pop(history.state as Mark | null, here()), '');
  route('pop');
});
addEventListener('pagehide', leave);

gallery?.fill(items);
// Whatever view comes first: an old link (`#tiger_1`) opens an asset in this same document.
if (gallery) startStage(home, items, base);
addCopyButtons(main, announce);
// The tier switch is in the page from the start: a choice made before this script was here counts.
const early = page.querySelector<HTMLInputElement>('[data-tier]:checked');
const opened = routeOf(base, location);
if (early && !early.defaultChecked && opened?.view === 'asset') {
  const to = assetPath(base, opened.name, early.value === 'cpu' ? 'cpu' : null, location.search);
  history.replaceState(history.state, '', to + location.hash);
}
route('load');

const idle = (fn: () => void): void => {
  if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout: 6000 });
  else setTimeout(fn, 3000);
};
// The asset page is small and most visitors open one: have it ready. A failure here says nothing;
// opening an asset asks again, and then loads its static page instead.
idle(() => void assetChunk().catch(() => undefined));

// Recipes with no committed renders yet (a developer's new one): ask the worker what they hold.
if (listing)
  void import('./unrendered.ts')
    .then(({ unrenderedItems }) => unrenderedItems(UNRENDERED))
    .then((found) => {
      items = found.length ? itemsOf(MEDIA, found) : items;
      gallery?.fill(items);
      listing = false;
      // Only an address that named nothing until now; home is already as the visitor left it.
      if (routeOf(base, location)?.view === 'asset' || hashAsset(location.hash, known))
        route('replace');
    })
    .catch((error: unknown) => console.error('ts23d: recipes without renders not listed', error));

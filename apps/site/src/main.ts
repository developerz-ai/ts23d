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
import { type View, viewOf } from './tier-toggle.ts';

/** What a history entry remembers, so Back shows it as it was left. */
interface Left {
  readonly y: number;
  readonly card: string | null;
}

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

/** The view shown: null for home, `undefined` before the first. */
let current: string | null | undefined;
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
  if (old) history.replaceState(history.state, '', assetPath(base, old.name, old.tier));
  const to = routeOf(base, location);
  const view = to?.view === 'asset' ? viewOf(to.name, to.tier, items, NEURAL) : null;
  if (view) void openAsset(view, cause);
  else {
    // A name nobody knows (yet): the gallery says so, searching for it.
    if (to?.view === 'asset' && !listing)
      history.replaceState(null, '', `${base}${searchOf({ text: to.name, category: null })}`);
    openHome(cause);
  }
}

async function openAsset(view: View<Item>, cause: Cause): Promise<void> {
  const { base: item, tier } = view;
  const key = `${item.name}@${tier}`;
  const path = assetPath(base, item.name, view.both && tier === 'cpu' ? 'cpu' : null);
  if (location.pathname + location.search !== path)
    history.replaceState(history.state, '', path + location.hash);
  if (key === current) return;
  current = key;
  let to: AssetPage;
  try {
    to = await assetPage();
  } catch (error) {
    // The chunk is gone (the site was published again): the asset's own page has the new one.
    console.warn('ts23d: loading the asset page instead of opening it here', error);
    if (cause !== 'load') location.assign(path);
    return;
  }
  if (current !== key) return;
  home.hidden = true;
  page.hidden = false;
  to.open(view, items);
  settle(cause);
  if (cause === 'push') must('#asset-h').focus({ preventScroll: true });
}

function openHome(cause: Cause): void {
  if (!gallery) {
    if (cause !== 'load') location.reload();
    return;
  }
  const first = current === undefined;
  if (current) void asset?.then((a) => a.close());
  current = null;
  document.title = HOME_TITLE;
  page.hidden = true;
  home.hidden = false;
  gallery.show(queryOf(location.search));
  if (first) startStage(home, items, base);
  settle(cause);
}

/** Scroll, and focus what the visitor landed on. */
function settle(cause: Cause): void {
  const left = history.state as Left | null;
  const target = document.getElementById(location.hash.slice(1));
  const to = landing(cause, left?.y ?? null, target !== null);
  if (typeof to === 'number') scrollTo({ top: to, behavior: 'instant' });
  else if (to === 'anchor' && target) {
    target.scrollIntoView();
    if (cause === 'push' && target.tabIndex < 0) target.focus({ preventScroll: true });
  }
  if (cause === 'pop' && left?.card) gallery?.focus(left.card);
}

/** Note where this view is left, on its own history entry. */
function leave(): void {
  saveQuery();
  const card = document.activeElement?.closest<HTMLElement>('[data-asset]')?.dataset['asset'];
  const left: Left = { y: scrollY, card: card ?? null };
  history.replaceState(left, '');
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
  history.pushState(null, '', link.href);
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
    assetPath(base, name, input.value === 'cpu' ? 'cpu' : null),
  );
  route('replace');
});

history.scrollRestoration = 'manual';
addEventListener('popstate', () => {
  unsaved = null; // it belonged to the entry just left
  route('pop');
});
addEventListener('pagehide', leave);

gallery?.fill(items);
addCopyButtons(main, announce);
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
      if (routeOf(base, location)?.view === 'asset') route('replace');
    })
    .catch((error: unknown) => console.error('ts23d: recipes without renders not listed', error));

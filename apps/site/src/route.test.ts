import { describe, expect, test } from 'bun:test';
import {
  assetPath,
  type Click,
  hashAsset,
  isPlainClick,
  landing,
  queryOf,
  routeOf,
  searchOf,
} from './route.ts';

const BASE = '/ts23d/';
const at = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });

describe('routeOf', () => {
  test('a path that is no page of the site is left to the browser', () => {
    expect(routeOf(BASE, at('/other/tiger_1/'))).toBeNull();
    expect(routeOf(BASE, at('/ts23d/media/tiger_1/sheet.png'))).toBeNull();
    expect(routeOf(BASE, at('/ts23d/404.html'))).toBeNull();
  });

  test('home, an asset, and its CPU tier', () => {
    expect(routeOf(BASE, at('/ts23d/'))).toEqual({ view: 'home' });
    expect(routeOf(BASE, at('/ts23d/index.html', '?q=tank'))).toEqual({ view: 'home' });
    for (const path of ['/ts23d/tiger_1/', '/ts23d/tiger_1', '/ts23d/tiger_1/index.html'])
      expect(routeOf(BASE, at(path))).toEqual({ view: 'asset', name: 'tiger_1', tier: null });
    expect(routeOf(BASE, at('/ts23d/ranger/', '?tier=cpu'))).toMatchObject({ tier: 'cpu' });
  });

  test('"Skip to content" on an asset page stays on the asset page (D187)', () => {
    expect(routeOf(BASE, at('/ts23d/tiger_1/', '', '#main'))).toMatchObject({ name: 'tiger_1' });
  });

  test('assetPath reads back as the same route', () => {
    for (const tier of ['cpu', null] as const) {
      const url = new URL(assetPath(BASE, 'ranger', tier), 'https://x.example');
      expect(routeOf(BASE, url)).toEqual({ view: 'asset', name: 'ranger', tier });
    }
  });
});

describe('hashAsset (links from before the asset pages)', () => {
  const known = (n: string): boolean => ['tiger_1', 'ranger'].includes(n);

  test('a malformed escape never throws and names no asset', () => {
    expect(() => decodeURIComponent('%E0')).toThrow();
    expect(hashAsset('#%E0', known)).toBeNull();
    expect(hashAsset('#100%', known)).toBeNull();
  });

  test('an in-page anchor is not an asset', () => {
    expect(hashAsset('#main', known)).toBeNull();
    expect(hashAsset('', known)).toBeNull();
  });

  test('#name and #name@cpu open the asset and its CPU tier', () => {
    expect(hashAsset('#tiger_1', known)).toEqual({ name: 'tiger_1', tier: null });
    expect(hashAsset('#ranger%40cpu', known)).toEqual({ name: 'ranger', tier: 'cpu' });
  });
});

describe('assetPath', () => {
  test('keeps what an address says beyond the tier and the gallery query (`?quality=low`)', () => {
    expect(assetPath(BASE, 'ranger', 'cpu', '?quality=low')).toBe(
      '/ts23d/ranger/?quality=low&tier=cpu',
    );
    expect(assetPath(BASE, 'ranger', null, '?tier=cpu&quality=low')).toBe(
      '/ts23d/ranger/?quality=low',
    );
    expect(assetPath(BASE, 'ranger', null, '?q=elf&category=Characters')).toBe('/ts23d/ranger/');
  });
});

describe('the gallery query', () => {
  test('an empty search leaves a clean URL', () => {
    expect(searchOf({ text: '  ', category: null })).toBe('');
  });

  test('text and category survive the round trip, whatever they hold', () => {
    const q = { text: 'a&b = "ä"', category: 'Nature & Terrain' };
    expect(queryOf(searchOf(q))).toEqual(q);
  });
});

describe('landing', () => {
  test('a change that is no navigation never moves the page (D193)', () => {
    expect(landing('replace', 1200, true)).toBe('stay');
    expect(landing('replace', null, true)).toBe('stay');
  });

  test('Back and a refresh return to where the entry was left, anchor or not', () => {
    expect(landing('pop', 1200, true)).toBe(1200);
    expect(landing('load', 0, true)).toBe(0);
  });

  test('a click lands on its anchor, else at the top; a first load without one stays put', () => {
    expect(landing('push', null, true)).toBe('anchor');
    expect(landing('push', null, false)).toBe(0);
    expect(landing('load', null, true)).toBe('anchor');
    expect(landing('load', null, false)).toBe('stay');
  });
});

describe('isPlainClick', () => {
  const plain: Click = {
    button: 0,
    modified: false,
    target: '',
    download: false,
    sameOrigin: true,
  };

  test('a new tab, a download and another site stay with the browser', () => {
    expect(isPlainClick({ ...plain, modified: true })).toBe(false);
    expect(isPlainClick({ ...plain, button: 1 })).toBe(false);
    expect(isPlainClick({ ...plain, target: '_blank' })).toBe(false);
    expect(isPlainClick({ ...plain, download: true })).toBe(false);
    expect(isPlainClick({ ...plain, sameOrigin: false })).toBe(false);
    expect(isPlainClick(plain)).toBe(true);
  });
});

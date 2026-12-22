// A made-up asset for the page tests: every field set, with characters HTML must escape.

import { type Item, toItem } from '../item.ts';
import type { MediaFacts } from '../media-types.ts';

export const FACTS: MediaFacts = {
  measures: [
    { label: 'hull <length>', spec: 6.316, measured: 6.405, source: 'https://a.example/x' },
    { label: 'mast', spec: 2, measured: 2.2, source: '3 × 0.7 m' },
    { label: 'keel', spec: 1, measured: null },
  ],
  sources: ['https://a.example/tank (6.3 m hull) · https://b.example/paint', 'A book & a map'],
  paint: {},
  variants: {},
  sounds: [],
  weather: [],
  joints: 0,
  clips: [
    { name: 'idle', loop: true },
    { name: 'run', loop: true },
  ],
  pivots: [
    { name: 'wheel_l_0', motion: 'spin' },
    { name: 'turret', motion: 'sway' },
  ],
  critique: null,
  images: { sheet: { src: '/s/sheet.webp', full: '/s/sheet.png', width: 1200, height: 840 } },
};

export const itemOf = (name: string, more: Partial<Item> = {}): Item => ({
  ...toItem({
    name,
    folder: name,
    kind: 'vehicle',
    description: `The ${name} "tank" <mk I>: a hull & a gun`,
    tags: ['tracked'],
    media: {
      name,
      folder: name,
      kind: 'vehicle',
      description: '',
      tags: [],
      triangles: [54_878, 16_404, 1440],
      drawCalls: [25, 25, 24],
      emitters: 1,
      sockets: 0,
      real: { length: 8.45, width: 3.56, height: 3 },
      qa: { pass: true, findings: 0 },
      score: 7.4,
      sounds: 0,
      liveries: 2,
      data: [],
      hero: `/s/media/${name}/hero.webp`,
      card: `/s/media/${name}/card.webp`,
      facts: `/s/media/${name}/facts.json`,
    },
  }),
  ...more,
});

// Live card images for recipes with no committed render yet (new recipes on a developer's machine):
// a LOD2 render, drawn once the card is near the viewport. three.js loads only when there is one.

import type { Item } from './item.ts';

let queue: Promise<void> = Promise.resolve();

/** Draw every `[data-live-card]` image under `root`, one at a time, as it nears the viewport. */
export function drawLiveCards(
  root: ParentNode,
  itemNamed: (name: string) => Item | undefined,
): void {
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-live-card]')) {
    const item = itemNamed(img.dataset['liveCard'] ?? '');
    if (!item) continue;
    img.removeAttribute('data-live-card'); // scheduled: a gallery filled again passes it over
    const box = img.closest('.card-media');
    box?.classList.add('live');
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        queue = queue
          .then(() => import('./thumbnail-render.ts'))
          .then(({ renderCard }) => renderCard(item))
          .then((src) => {
            img.src = src;
          })
          .catch((error: unknown) => {
            console.error(`ts23d: no live card for ${item.name}`, error);
            box?.classList.add('failed');
          });
      },
      { rootMargin: '200px' },
    );
    io.observe(img);
  }
}

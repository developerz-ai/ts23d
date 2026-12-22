// Document titles, shared by the static pages and the router.

import type { Item } from '../item.ts';

export const HOME_TITLE = 'ts23d · TypeScript to 3D, a free 3D asset generator';
export const pageTitle = (item: Item): string => `${item.title} · ts23d`;

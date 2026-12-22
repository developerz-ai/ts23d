// `formatCount` by its file, the one library import that does not use the package name: the Vite
// config renders the static pages with these modules before any alias exists, and the dev server
// then needs one module for the first page instead of the whole core.

export { formatCount } from '../../../src/core/format-count.ts';

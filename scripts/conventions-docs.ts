// Conventions rule: docs generated from a source stay current. The changelog's link index and
// docs/changelog/ pages are rendered from CHANGELOG.md (scripts/changelog.ts); the recipe README
// preview blocks come from scripts/recipe-readmes.ts and are checked there.

import { drift } from './changelog.ts';
import type { Source } from './conventions.ts';
import type { Violation } from './lib/files.ts';

/** "Changelog index and docs/changelog are current": what `bun run changelog --check` reports. */
export function changelogDocs(
  changelog: Source,
  existing: ReadonlyMap<string, string>,
): Violation[] {
  return drift(changelog.text, existing).map((d) => ({
    file: d.file,
    line: 1,
    message: `changelog index and docs/changelog are not current: ${d.message}`,
    fix: d.message.includes('summary')
      ? 'write one sentence of what users get as the first paragraph under that heading, then bun run scripts/changelog.ts'
      : 'bun run scripts/changelog.ts',
  }));
}

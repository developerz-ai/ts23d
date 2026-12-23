// The commands named in a text, as they are typed. `bun add` puts `t3d` in the project, not on the
// shell's PATH, so a fix that says `t3d build …` answers "command not found" when it is pasted;
// `bun run t3d build …` runs there and in this repository. The library's own messages keep the short
// name: they are also read where there is no shell (MCP, the browser).

import { RECIPE_HELP } from './help-recipes.ts';
import { TOOL_HELP } from './help-tools.ts';

const NAMED = new RegExp(
  `(?<!bun run |ts23d |[\\w./-])t3d (?=(?:${Object.keys({ ...RECIPE_HELP, ...TOOL_HELP }).join('|')}|--help)(?![\\w:-]))`,
  'g',
);

export const runnable = (text: string): string => text.replace(NAMED, 'bun run t3d ');

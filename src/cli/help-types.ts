// The shape of one command's help (help-recipes.ts, help-tools.ts hold the text; help.ts prints it).

import type { FlagName } from './flag-help.ts';

export type Group = 'loop' | 'look' | 'project' | 'ai' | 'machine';

export interface CommandHelp {
  readonly group: Group;
  /** One line of the overview. */
  readonly summary: string;
  /** What follows `t3d <command>`. */
  readonly usage: string;
  /** What it does and which files it writes. */
  readonly detail: string;
  /** Flags the shared parser reads for it (flag-help.ts). */
  readonly flags?: readonly FlagName[];
  /** Flags of a command that parses its own line: `[flag and value, meaning]`. */
  readonly own?: readonly (readonly [string, string])[];
  /** What follows `t3d <command>` in each example, and what it is for. */
  readonly examples: readonly (readonly [string, string])[];
}

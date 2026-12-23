// What a gallery worker, an MCP server or one `t3d build` of many recipes holds beside an asset:
// other recipes' materials, one or more on every custom row of the trim sheet, and meshes they built
// when their modules were loaded. None of it may change the asset (D299, D532) or stop its build (D1345). The recipes gate builds each asset alone and once more among
// these, which costs nothing: it compiles twice anyway.

import {
  CC0_MATERIALS,
  CREATURE_MATERIALS,
  CUSTOM_STRIP_SLOTS,
  defineMaterial,
  materialSnapshot,
} from '../../src/material/index.ts';
import { noteOutside } from '../../src/material/slots.ts';

/** Run `build` in a process where a stranger's material holds every custom row, and a mesh of its module is
 *  mapped onto it, then forget them. */
export function amongStrangers<T>(build: () => T): T {
  const forget = materialSnapshot();
  try {
    for (let row = 0; row < CUSTOM_STRIP_SLOTS; row++) {
      const id = `another_recipes_row_${row}`;
      defineMaterial({ id, roughness: 0.5, row });
      noteOutside(id);
    }
    return build();
  } finally {
    forget();
  }
}

/** Materials in `after` that loading (`before`) did not define, but for the library's own, which are the
 *  same for everybody. scripts/material-rows.ts loads all recipes together and sees only `before`. */
export function lateMaterials(before: readonly string[], after: readonly string[]): string[] {
  const library = [...Object.values(CREATURE_MATERIALS), ...CC0_MATERIALS].map((d) => d.id);
  const known = new Set<string>([...before, ...library]);
  return after.filter((id) => !known.has(id));
}

/** `id (row)` of two materials one asset holds on the same row; empty when each row has one. */
export function rowClashes(ids: readonly string[], rowOf: (id: string) => number): string[] {
  const held = new Map<number, string>();
  const out: string[] = [];
  for (const id of ids) {
    const other = held.get(rowOf(id));
    if (other !== undefined) out.push(`'${other}' and '${id}' both hold row ${rowOf(id)}`);
    held.set(rowOf(id), id);
  }
  return out;
}

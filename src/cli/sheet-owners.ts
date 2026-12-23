// <out>/trim_sheet_even_owners.json: what the shared trim sheet beside it shows. `rows` is atlas row →
// material, so a later run never paints over a row an earlier run's GLBs still map onto (D340).
// `texels` is a hash of what was painted (per project row, `base` for the built-in rest), so a run
// can tell an up-to-date sheet from one whose material was edited since: the ids alone cannot, and
// GLBs kept showing the old colours. A row without texels was written by a version that did not
// record them: what it shows is not known. `users` is who maps onto a project row, with the raise its
// vertex colours were written with (material/raise.ts): an edited material may be raised otherwise,
// and then the GLBs of the others no longer go with their row until they are built again.

import { join } from 'node:path';
import type { Ts23dError } from '../core/index.ts';
import { SHEET_PREFIX } from '../export/index.ts';
import { usage } from './flags.ts';
import type { FileToWrite } from './write-file.ts';

const FILE = `${SHEET_PREFIX}_owners.json`;

/** The size while the maps are being replaced by ones of another size: it fits no run, so whatever a
 *  stopped one left is painted again. */
export const RESIZING = -1;

export interface Owners {
  /** Pixels across; 0: nothing recorded; or RESIZING. */
  readonly size: number;
  readonly rows: ReadonlyMap<number, string>;
  /** Row number or `base` → hash of its texels. */
  readonly texels: ReadonlyMap<string, string>;
  readonly users: Users;
}

/** Row number → asset → the raise in its GLBs' colours. */
export type Users = ReadonlyMap<string, Readonly<Record<string, string>>>;

/** `users` once `asset` is written with `raises` (by row): what it had before is gone. */
export function withUser(users: Users, asset: string, raises: ReadonlyMap<string, string>): Users {
  const rows = new Map(
    [...users].map(([row, { [asset]: _was, ...others }]) => [row, others] as const),
  );
  for (const [row, raise] of raises) rows.set(row, { ...rows.get(row), [asset]: raise });
  return new Map([...rows].filter(([, assets]) => Object.keys(assets).length > 0));
}

/** The assets whose GLBs do not go with a row as `raises` has it, by name. */
export function outdated(users: Users, raises: ReadonlyMap<string, string>): string[] {
  const names = [...raises].flatMap(([row, raise]) =>
    Object.entries(users.get(row) ?? {}).flatMap(([asset, was]) => (was === raise ? [] : [asset])),
  );
  return [...new Set(names)].sort();
}

/** What an earlier run left in `out`; a malformed file is refused, since guessing repaints rows. */
export async function readOwners(out: string): Promise<Owners> {
  const path = join(out, FILE);
  const file = Bun.file(path);
  if (!(await file.exists()))
    return { size: 0, rows: new Map(), texels: new Map(), users: new Map() };
  const bad = (cause: string): Ts23dError =>
    usage(
      `${path} ${cause}`,
      `delete ${out} (or just ${SHEET_PREFIX}_*) and rebuild every asset in it`,
    );
  let parsed: unknown;
  try {
    parsed = await file.json();
  } catch (e) {
    throw bad(`is not JSON: ${String(e)}`);
  }
  const { size, rows, texels, users } = (parsed ?? {}) as Record<string, unknown>;
  if (typeof size !== 'number' || typeof rows !== 'object' || rows === null)
    throw bad('needs { size: number, rows: { "<row>": "<material id>" } }');
  const byRow = new Map<number, string>();
  for (const [row, id] of Object.entries(rows)) {
    if (!/^\d+$/.test(row) || typeof id !== 'string') throw bad(`has a bad row '${row}'`);
    byRow.set(Number(row), id);
  }
  const hashes = Object.entries(texels ?? {}).filter((e): e is [string, string] => {
    if (typeof e[1] !== 'string') throw bad(`has bad texels for '${e[0]}'`);
    return true;
  });
  const mapped = Object.entries(users ?? {}).map(([row, assets]) => {
    const raises = Object.entries((assets ?? {}) as object);
    if (raises.some(([, raise]) => typeof raise !== 'string'))
      throw bad(`has bad users of '${row}'`);
    return [row, Object.fromEntries(raises) as Record<string, string>] as const;
  });
  return { size, rows: byRow, texels: new Map(hashes), users: new Map(mapped) };
}

export function ownersFile(out: string, o: Owners): FileToWrite {
  const rows = Object.fromEntries([...o.rows].sort((a, b) => a[0] - b[0]));
  const byName = <T>(x: Iterable<readonly [string, T]>): Record<string, T> =>
    Object.fromEntries([...x].sort(([a], [b]) => (a < b ? -1 : 1)));
  const texels = byName(o.texels);
  const users = byName([...o.users].map(([row, of]) => [row, byName(Object.entries(of))] as const));
  return [join(out, FILE), `${JSON.stringify({ size: o.size, rows, texels, users }, null, 2)}\n`];
}

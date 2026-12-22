// The code that paints and encodes a trim sheet, as one hash: what a kept sheet's built-in rows are
// named by. The version number would not do: in a checkout the painters change without it. Undefined
// when the files on disk may not be the code that is running (a save after this process started) or
// cannot be read: then nothing may be read or kept under their name.

import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { packageRoot } from './package-root.ts';

/** A checkout: `encodePng` and the painters import nothing else. The package: its bundled files. */
const SOURCES = ['src/core', 'src/material', 'src/export/textures.ts'];
const BUNDLE = ['dist'];
/** File systems stamp a change with a clock that may lag this much behind. */
const CLOCK_LAG_MS = 100;

export async function paintingCode(
  root: string = packageRoot(),
  from: readonly string[] = import.meta.path.endsWith('.ts') ? SOURCES : BUNDLE,
  started: number = performance.timeOrigin,
): Promise<string | undefined> {
  const hasher = new Bun.CryptoHasher('sha256');
  const visit = async (path: string): Promise<boolean> => {
    const at = join(root, path);
    if ((await stat(at)).isDirectory()) {
      for (const name of (await readdir(at)).sort())
        if (!(await visit(`${path}/${name}`))) return false;
    } else if (/\.[jt]s$/.test(path) && !path.endsWith('.test.ts')) {
      hasher.update(`${path}\0`);
      hasher.update(await Bun.file(at).bytes());
    }
    // Looked at after it was read, so a save in between counts too. ctime: a copy or a checkout may
    // set mtime, nothing sets this. A folder's moves when a file is added or removed.
    const s = await stat(at);
    return Math.max(s.ctimeMs, s.mtimeMs) <= started - CLOCK_LAG_MS;
  };
  try {
    for (const path of from) if (!(await visit(path))) return undefined;
  } catch {
    return undefined; // a file that went or cannot be read: the code has no name, sheets are painted
  }
  return hasher.update(Bun.version).digest('hex');
}

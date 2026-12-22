// Who last sent a paid request for a recipe's `neural/` folder. What a service still owes for it is
// noted in the TS23D_HOME of the run that sent it (neural/pending-store.ts), so only a run with that
// home can fetch it at no charge; one with another home would buy it again. The note lies beside the
// request's lock and is read and written under it. It goes once the output is saved, and stays after
// a failure, a refusal by the service too: which one it was is known in that home alone.

import { mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { failed } from './neural-lock.ts';
import { requestNote } from './scratch.ts';
import { tierPaths } from './tier-paths.ts';

interface Home {
  readonly host: string;
  readonly home: string;
}

async function noted(file: string): Promise<Home | undefined> {
  const text = await readFile(file, 'utf8').catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return '';
    throw failed(`${file} cannot be read: ${e.message}`, 'make it readable, then run again');
  });
  try {
    const { host, home } = JSON.parse(text) as Partial<Home>;
    return host && home ? { host, home } : undefined;
  } catch {
    return undefined; // cut short: that run ended before it sent anything
  }
}

/** This run's home by one name, through links; made first, since a path without a folder has none. */
async function homeNow(): Promise<string> {
  const { home } = tierPaths(process.env);
  await mkdir(home, { recursive: true }).catch((e: Error) => {
    throw failed(
      `${home} cannot be made, and a paid task's id is kept there: ${e.message}; nothing was sent`,
      'set TS23D_HOME to a folder you can write',
    );
  });
  return realpath(home);
}

/** Note that this run's home sends `key` now; refuses when another one may have paid for it. */
export async function claimHome(dir: string, key: string, what: string): Promise<void> {
  const file = join(dir, requestNote(key));
  const mine: Home = { host: hostname(), home: await homeNow() };
  const last = await noted(file);
  if (last && (last.home !== mine.home || last.host !== mine.host))
    throw failed(
      `${what}: a run with another TS23D_HOME (${last.home} on ${last.host}) sent this request and did not save its output, so it may be paid for already; nothing was sent`,
      `run again there with TS23D_HOME=${last.home}: what is paid for is fetched at no charge. To pay for it anew, delete ${file}`,
    );
  // Ours already: written again and cut short, it would say that nobody paid.
  if (last) return;
  await writeFile(file, `${JSON.stringify(mine)}\n`).catch((e: Error) => {
    throw failed(`${file} cannot be written: ${e.message}; nothing was sent`, 'free some space');
  });
}

/** The output of `key` is saved: nobody owes anything. */
export const freeHome = (dir: string, key: string): Promise<void> =>
  rm(join(dir, requestNote(key)), { force: true }).catch(() => {}); // it only refuses too much

// Where a paid service's created-but-not-yet-kept task ids wait, so a rerun fetches the result
// instead of paying again. One small directory per request, $TS23D_HOME/<service>/pending/<request
// hash> (default ~/.ts23d), holding one empty file named by the task id. That way every step is a
// single call of the file system, and two t3d processes need no lock: `claim` renames a prepared
// directory into place, which succeeds only where there is none or an empty one; `drop` unlinks the
// file of one id, so it cannot hit a task claimed since. An older pending.json (one file for all
// requests) is split up on first use. `memoryPending` keeps ids for this process only.

import { failed } from './wire.ts';

/** Created-but-unfinished task ids by request hash. */
export interface PendingStore {
  get(key: string): string | undefined;
  set(key: string, id: string): void;
  delete(key: string): void;
  /** Set `id` only when the key has none; false when another process set one first. */
  claim?(key: string, id: string): boolean;
  /** Delete the key's entry only while it holds `id`, with nothing written in between. A store
   *  without it is taken to know this process only. */
  drop?(key: string, id: string): void;
  /** Where a person finds the entry (errors name it): a directory with one file named by the id. */
  where?(key: string): string;
}

/** A pending store that lives as long as the process (tests, or no persistence wanted). */
export function memoryPending(): PendingStore & { readonly map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get: (k) => map.get(k),
    set: (k, id) => {
      map.set(k, id);
    },
    delete: (k) => {
      map.delete(k);
    },
    claim: (k, id) => {
      if (map.has(k)) return false;
      map.set(k, id);
      return true;
    },
  };
}

/** How often a claim is made again when the entry was freed under its hands. */
const TRIES = 16;
/** What `rename` says of a directory in the way: POSIX, then Windows. */
const IN_THE_WAY = new Set(['ENOTEMPTY', 'EEXIST', 'EPERM', 'EACCES']);

const errno = (e: unknown): string | undefined => (e as NodeJS.ErrnoException).code;

/** Run a removal that another process may have done already. */
const quietly = (codes: readonly string[], work: () => void): void => {
  try {
    work();
  } catch (e) {
    if (!codes.includes(errno(e) ?? '')) throw e;
  }
};

/** The default pending store of `service`. */
export function filePending(
  env: Readonly<Record<string, string | undefined>>,
  service = 'meshy',
): Required<PendingStore> {
  // Not imported at the top: the library also loads in a browser, where no adapter runs.
  const fs = process.getBuiltinModule('node:fs');
  const { homedir } = process.getBuiltinModule('node:os');
  const { join, resolve } = process.getBuiltinModule('node:path');
  const given = env['TS23D_HOME'] || '~/.ts23d';
  const home = resolve(given.replace(/^~(?=\/|$)/, env['HOME'] || homedir()));
  const dir = join(home, service, 'pending');
  const entryOf = (key: string): string => join(dir, key.replace(/[^\w-]/g, '-'));
  // `?` and `:` are in no file name of Windows. A person may write the id as it is.
  const nameOf = encodeURIComponent;

  /** The ids in an entry with their file names: one while it holds a task, none while it is free. */
  const held = (key: string): readonly { readonly name: string; readonly id: string }[] => {
    let names: string[] = [];
    quietly(['ENOENT'], () => {
      names = fs.readdirSync(entryOf(key));
    });
    return names
      .filter((name) => !name.startsWith('.'))
      .map((name) => {
        try {
          return { name, id: decodeURIComponent(name) };
        } catch {
          return { name, id: name };
        }
      });
  };

  const claim = (key: string, id: string): boolean => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    let last: unknown;
    for (let n = 0; n < TRIES; n++) {
      const draft = fs.mkdtempSync(join(dir, '.claim-'));
      try {
        fs.writeFileSync(join(draft, nameOf(id)), '', { mode: 0o600 });
        fs.renameSync(draft, entryOf(key));
        return true;
      } catch (e) {
        if (!IN_THE_WAY.has(errno(e) ?? '')) throw e;
        if (held(key).length > 0) return false;
        last = e; // freed meanwhile, or an empty entry that Windows does not rename over
        quietly(['ENOENT', 'ENOTEMPTY', 'EEXIST'], () => fs.rmdirSync(entryOf(key)));
      } finally {
        fs.rmSync(draft, { recursive: true, force: true });
      }
    }
    throw last;
  };

  const old = join(home, service, 'pending.json');
  let split = false;
  const splitOld = (): void => {
    if (split) return;
    let text: string;
    try {
      text = fs.readFileSync(old, 'utf8');
    } catch (e) {
      if (errno(e) !== 'ENOENT') throw e;
      split = true;
      return;
    }
    let entries: unknown;
    try {
      entries = JSON.parse(text);
    } catch {
      entries = undefined;
    }
    if (typeof entries !== 'object' || entries === null || Array.isArray(entries))
      failed(
        `${old} is not a JSON object of request hash → ${service} task id`,
        'delete it (unfinished tasks are then created again and charged again)',
      );
    for (const [k, id] of Object.entries(entries as object))
      if (typeof id === 'string') claim(k, id);
    fs.rmSync(old, { force: true });
    split = true; // only now: after a failure half way (a full disk) the rest is copied next time
  };

  return {
    get(key) {
      splitOld();
      const [entry, more] = held(key);
      if (entry === undefined) return undefined;
      if (more !== undefined || !/^[\w?@:%.!'()*~-]+$/.test(entry.id))
        failed(
          `${entryOf(key)} does not hold one file named by a ${service} task id`,
          'leave the one file in it, named by the task id, or delete the directory (the task is then created again and charged again)',
        );
      return entry.id;
    },
    set(key, id) {
      splitOld();
      for (let n = 0; n < TRIES; n++) {
        const [entry] = held(key);
        if (entry === undefined) {
          if (claim(key, id)) return;
          continue;
        }
        let there = true;
        try {
          fs.renameSync(join(entryOf(key), entry.name), join(entryOf(key), nameOf(id)));
        } catch (e) {
          if (errno(e) !== 'ENOENT') throw e;
          there = false; // dropped or renamed under our hands: look again
        }
        if (there) return;
      }
      failed(`${entryOf(key)} changes all the time`, 'run one t3d on this request at a time');
    },
    claim(key, id) {
      splitOld();
      return claim(key, id);
    },
    delete(key) {
      splitOld();
      fs.rmSync(entryOf(key), { recursive: true, force: true });
    },
    drop(key, id) {
      splitOld();
      const entry = held(key).find((x) => x.id === id);
      if (entry === undefined) return;
      quietly(['ENOENT'], () => fs.unlinkSync(join(entryOf(key), entry.name)));
      // An empty entry is a free one: this only tidies up, and fails where another has claimed it.
      quietly(['ENOENT', 'ENOTEMPTY', 'EEXIST'], () => fs.rmdirSync(entryOf(key)));
    },
    where: entryOf,
  };
}

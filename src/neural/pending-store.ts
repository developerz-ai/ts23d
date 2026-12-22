// Where a paid service's created-but-not-yet-kept task ids wait, so a rerun fetches the result
// instead of paying again. One small directory per request, $TS23D_HOME/<service>/pending/<request
// hash> (default ~/.ts23d), with one file in it that holds the task id and is named by its hash. That
// way two t3d processes need no lock: `claim` renames a prepared directory into place, which
// succeeds only where there is none or an empty one; `drop` unlinks the file of one id, so it cannot
// hit a task claimed since. `set` puts the new file beside the marker before it takes the marker
// away: a crash in between leaves both, and the id counts. An older pending.json (one file for all
// requests) is split up on first use. `memoryPending` keeps ids for this process only.

import { sha256Hex } from './sha256.ts';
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
  /** Where a person finds the entry (errors name it): a directory whose one file holds the id. */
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

/** The marker of a create that has no answer yet (pending-create.ts). */
const isMarker = (id: string): boolean => id.startsWith('?');

/** Run what may find that another process was there first. */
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
  /** A name of one length for any id: how long an id gets is the service's choice. */
  const nameOf = (id: string): string => sha256Hex(new TextEncoder().encode(id)).slice(0, 32);

  /** The ids in an entry with their files: one while it holds a task, none while it is free. */
  const held = (key: string): readonly { readonly path: string; readonly id: string }[] => {
    let names: string[] = [];
    quietly(['ENOENT'], () => {
      names = fs.readdirSync(entryOf(key));
    });
    return names.flatMap((name) => {
      const path = join(entryOf(key), name);
      const found: { path: string; id: string }[] = [];
      quietly(['ENOENT'], () => found.push({ path, id: fs.readFileSync(path, 'utf8').trim() }));
      return found;
    });
  };
  const unlink = (path: string): void => quietly(['ENOENT'], () => fs.unlinkSync(path));

  /** `put` a file that holds `id`, written in full, where it belongs. */
  const prepared = (id: string, put: (draft: string, name: string) => void): void => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const draft = fs.mkdtempSync(join(dir, '.draft-'));
    try {
      fs.writeFileSync(join(draft, nameOf(id)), id, { mode: 0o600 });
      put(draft, nameOf(id));
    } finally {
      fs.rmSync(draft, { recursive: true, force: true });
    }
  };

  const claim = (key: string, id: string): boolean => {
    let last: unknown;
    for (let n = 0; n < TRIES; n++) {
      try {
        prepared(id, (draft) => fs.renameSync(draft, entryOf(key)));
        return true;
      } catch (e) {
        if (!IN_THE_WAY.has(errno(e) ?? '')) throw e;
        if (held(key).length > 0) return false;
        last = e; // freed meanwhile, or an empty entry that Windows does not rename over
        quietly(['ENOENT', 'ENOTEMPTY', 'EEXIST'], () => fs.rmdirSync(entryOf(key)));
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

  const store: Required<PendingStore> = {
    get(key) {
      splitOld();
      const all = held(key);
      const ids = all.filter((x) => !isMarker(x.id));
      const [entry, more] = ids.length > 0 ? ids : all;
      if (entry === undefined) return undefined;
      if (more !== undefined || !/^[\w?@:%.!'()*~-]+$/.test(entry.id))
        failed(
          `${entryOf(key)} does not hold one file with a ${service} task id in it`,
          'leave one file in it that holds the task id, or delete the directory (the task is then created again and charged again)',
        );
      return entry.id;
    },
    set(key, id) {
      splitOld();
      for (let n = 0; n < TRIES; n++) {
        const old = held(key).filter((x) => x.path !== join(entryOf(key), nameOf(id)));
        if (old.length === 0) {
          if (claim(key, id) || store.get(key) === id) return;
          continue;
        }
        let there = false; // unless the entry was dropped under our hands: look again
        quietly(['ENOENT'], () =>
          prepared(id, (draft, name) => {
            fs.renameSync(join(draft, name), join(entryOf(key), name));
            there = true;
          }),
        );
        if (!there) continue;
        for (const x of old) unlink(x.path);
        return;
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
      const all = held(key);
      if (!all.some((x) => x.id === id)) return;
      for (const x of all) if (x.id === id || isMarker(x.id)) unlink(x.path);
      // An empty entry is a free one: this only tidies up, and fails where another has claimed it.
      quietly(['ENOENT', 'ENOTEMPTY', 'EEXIST'], () => fs.rmdirSync(entryOf(key)));
    },
    where: entryOf,
  };
  return store;
}

// Where a paid service's created-but-not-yet-kept task ids wait, so a rerun fetches the result
// instead of paying again. One small file per request, $TS23D_HOME/<service>/pending/<request hash>
// (default ~/.ts23d), holding the task id: two t3d processes never rewrite each other's entries,
// `claim` lets exactly one of them create a request's task, and `drop` forgets a task only while it
// is the entry: both, and `set`, run under the entry's lock file. An older pending.json (one file for
// all requests) is split up on first use. `memoryPending` keeps ids for this process only.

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
  /** Where a person finds the entry (errors name it). */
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

/** How often, 5 ms apart, a locked entry is tried: 10 s, for a lock held for four file calls. */
const LOCK_TRIES = 2000;

const errno = (e: unknown): string | undefined => (e as NodeJS.ErrnoException).code;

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
  const fileOf = (key: string): string => join(dir, key.replace(/[^\w-]/g, '-'));

  /** `work` while no other process changes the entry. It is a few file calls and never waits, so a
   *  lock that stays is one whose process was killed in between: a person removes it. */
  const locked = <T>(key: string, work: () => T): T => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const lock = `${fileOf(key)}.lock`;
    for (let n = 1; ; n++) {
      try {
        fs.closeSync(fs.openSync(lock, 'wx', 0o600));
        break;
      } catch (e) {
        if (errno(e) !== 'EEXIST') throw e;
      }
      if (n === LOCK_TRIES)
        failed(
          `${lock} stays there: a t3d was killed while it wrote that entry`,
          'delete that file, then run again (the entry beside it is whole: keep it)',
        );
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
    try {
      return work();
    } finally {
      fs.rmSync(lock, { force: true });
    }
  };

  /** Write whole, then put in place with `place` (rename replaces, link refuses an existing one). */
  const put = (key: string, id: string, place: (from: string, to: string) => void): void => {
    const file = fileOf(key);
    const draft = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(draft, `${id}\n`, { mode: 0o600 });
    try {
      place(draft, file);
    } finally {
      fs.rmSync(draft, { force: true });
    }
  };
  const claim = (key: string, id: string): boolean =>
    locked(key, () => {
      let mine = true;
      put(key, id, (from, to) => {
        try {
          fs.linkSync(from, to);
        } catch (e) {
          if (errno(e) !== 'EEXIST') throw e;
          mine = false;
        }
      });
      return mine;
    });
  const read = (key: string): string | undefined => {
    try {
      return fs.readFileSync(fileOf(key), 'utf8').trim();
    } catch (e) {
      if (errno(e) === 'ENOENT') return undefined;
      throw e;
    }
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
      const id = read(key);
      if (id !== undefined && !/^[\w?@:%.!'()*~-]+$/.test(id))
        failed(
          `${fileOf(key)} does not hold a ${service} task id`,
          'write the task id into it, or delete it (the task is then created again and charged again)',
        );
      return id;
    },
    set(key, id) {
      splitOld();
      locked(key, () => put(key, id, fs.renameSync));
    },
    claim(key, id) {
      splitOld();
      return claim(key, id);
    },
    delete(key) {
      splitOld();
      locked(key, () => fs.rmSync(fileOf(key), { force: true }));
    },
    drop(key, id) {
      splitOld();
      locked(key, () => {
        if (read(key) === id) fs.rmSync(fileOf(key), { force: true });
      });
    },
    where: fileOf,
  };
}

// Creating a paid task at most once per request, across reruns and across t3d processes. Before the
// POST a marker (`?<note>@<pid>:<start time>~<when, ms>`) is claimed under the request's hash; the task id
// replaces it when the POST answers. A refusal removes the marker. A POST that ends without a clear
// answer leaves it: the task may exist and be charged, so the next run asks `recover` before it
// creates anything. A marker whose create still runs, here or in another t3d, is this very task in the
// making: that is refused, not joined, and its result is resumed by the next run.

import type { PendingStore } from './pending-store.ts';
import { ownerAlive, thisOwner } from './proc-owner.ts';
import { failed, nowMs } from './wire.ts';

export interface CreateOnce {
  readonly store: PendingStore;
  readonly key: string;
  /** The task in errors: 'meshy image-to-3d'. */
  readonly what: string;
  /** What to remember before the POST (letters, digits, `_`, `-`, `.`); `recover` gets it back. */
  note(): Promise<string>;
  /** An earlier create ended without an answer: the id of its task, or undefined when it is known
   *  that none was made (create now). Where that cannot be known it throws: the marker then stays
   *  until a person settles it. `ageMs`: how long ago that create was made, when it is known. */
  recover(note: string, ageMs?: number): Promise<string | undefined>;
  post(): Promise<string>;
  /** The error of `post` proves that nothing was created. */
  refused(e: unknown): boolean;
  /** Resume the task that is there, or fail: the caller was told that this costs nothing. */
  readonly resumeOnly?: boolean | undefined;
}

/** Entries this process is creating a task for right now. */
const creating = new Set<string>();

const MARK = /^\?([\w.-]*)(?:@(\d+)(?::(\d+))?(?:~(\d+))?)?$/;

/** How an error names an entry. */
export const pendingFile = (store: PendingStore, key: string): string =>
  store.where?.(key) ?? `entry ${key} of the pending store`;

// A store without `claim` or `drop` knows this process only, where nothing runs between two calls.

/** Forget `id` under `key`. Not whatever is there: another run may have settled this task already,
 *  and a third may have claimed the key for a new one. */
export function dropEntry(store: PendingStore, key: string, id: string): void {
  if (store.drop) store.drop(key, id);
  else if (store.get(key) === id) store.delete(key);
}

function claim(store: PendingStore, key: string, mark: string): boolean {
  if (store.claim) return store.claim(key, mark);
  if (store.get(key) !== undefined) return false;
  store.set(key, mark);
  return true;
}

/** The task id an earlier run left under `key`, which `createOnce` resumes. Not a marker (`?…`):
 *  whether that create made, or will make, a charged task is not known. */
export function heldId(store: PendingStore, key: string): string | undefined {
  const have = store.get(key);
  return have?.startsWith('?') ? undefined : have;
}

export async function createOnce(o: CreateOnce): Promise<{ id: string; resumed: boolean }> {
  const { store, key } = o;
  const entry = pendingFile(store, key);
  for (;;) {
    const have = store.get(key);
    const mark = MARK.exec(have ?? '');
    if (have !== undefined && !mark) return { id: have, resumed: true };
    // `heldId` had an id a moment ago. Whoever fetched its result took the entry along.
    if (o.resumeOnly)
      failed(
        `${o.what}: it was priced at nothing because an earlier run had paid for it, and that task is not waiting any more (${entry}); nothing was sent`,
        'run again: the job is priced like a new one, unless its output is saved by now',
      );
    if (have !== undefined && mark) {
      const [, note = '', pid, startTime, when] = mark;
      const owner = { pid: Number(pid), ...(startTime ? { startTime } : {}) };
      // Our own pid with nothing under way: an earlier create of this process that got no answer.
      if (pid && (owner.pid === process.pid ? creating.has(entry) : await ownerAlive(owner)))
        failed(
          `${o.what}: this very task is being created now, by process ${pid}`,
          'wait for it, then run again: the task is resumed, not paid twice',
        );
      const id = await o.recover(note, when === undefined ? undefined : nowMs() - Number(when));
      if (id !== undefined) {
        store.set(key, id);
        return { id, resumed: true };
      }
      dropEntry(store, key, have);
    }
    const me = await thisOwner();
    const mine = `?${await o.note()}@${me.pid}${me.startTime ? `:${me.startTime}` : ''}~${nowMs()}`;
    if (!claim(store, key, mine)) continue; // another got there first: look again
    creating.add(entry);
    try {
      const id = await o.post();
      store.set(key, id);
      return { id, resumed: false };
    } catch (e) {
      if (o.refused(e)) dropEntry(store, key, mine);
      throw e;
    } finally {
      creating.delete(entry);
    }
  }
}

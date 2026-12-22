// Creating a paid task at most once per request, across reruns and across t3d processes. Before the
// POST a marker (`?<note>@<pid>:<start time>`) is claimed under the request's hash; the task id
// replaces it when the POST answers. A refusal removes the marker. A POST that ends without a clear
// answer leaves it: the task may exist and be charged, so the next run asks `recover` before it
// creates anything. A marker whose process still runs is another t3d creating this very task: that
// is refused, not joined, and its result is resumed by the next run.

import type { PendingStore } from './pending-store.ts';
import { ownerAlive, thisOwner } from './proc-owner.ts';
import { failed } from './wire.ts';

export interface CreateOnce {
  readonly store: PendingStore;
  readonly key: string;
  /** The task in errors: 'meshy image-to-3d'. */
  readonly what: string;
  /** What to remember before the POST (letters, digits, `_`, `-`); `recover` gets it back. */
  note(): Promise<string>;
  /** An earlier create ended without an answer: the id of its task, or undefined = create now. */
  recover(note: string): Promise<string | undefined>;
  post(): Promise<string>;
  /** The error of `post` proves that nothing was created. */
  refused(e: unknown): boolean;
}

const MARK = /^\?([\w-]*)(?:@(\d+)(?::(\d+))?)?$/;

/** How an error names an entry. */
export const pendingFile = (store: PendingStore, key: string): string =>
  store.where?.(key) ?? `entry ${key} of the pending store`;

export async function createOnce(o: CreateOnce): Promise<{ id: string; resumed: boolean }> {
  const { store, key } = o;
  for (;;) {
    const have = store.get(key);
    const mark = MARK.exec(have ?? '');
    if (have !== undefined && !mark) return { id: have, resumed: true };
    if (mark) {
      const [, note = '', pid, startTime] = mark;
      const owner = { pid: Number(pid), ...(startTime ? { startTime } : {}) };
      if (pid && owner.pid !== process.pid && (await ownerAlive(owner)))
        failed(
          `${o.what}: process ${pid} is creating this very task now`,
          'wait for it, then run again: the task is resumed, not paid twice',
        );
      const id = await o.recover(note);
      if (id !== undefined) {
        store.set(key, id);
        return { id, resumed: true };
      }
      // Only the marker just judged: another process may have claimed the key meanwhile.
      if (store.get(key) === have) store.delete(key);
    }
    const me = await thisOwner();
    const mine = `?${await o.note()}@${me.pid}${me.startTime ? `:${me.startTime}` : ''}`;
    if (store.claim) {
      if (!store.claim(key, mine)) continue; // another process got there first: look again
    } else store.set(key, mine);
    let id: string;
    try {
      id = await o.post();
    } catch (e) {
      if (o.refused(e)) store.delete(key);
      throw e;
    }
    store.set(key, id);
    return { id, resumed: false };
  }
}

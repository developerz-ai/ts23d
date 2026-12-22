// Telling whether a listed Meshy task is the task of a request whose create got no reply
// (meshy-task.ts). A task is adopted only when it echoes everything that names this request, with
// the same values: a wrong guess would save another request's mesh under this one, and a new create
// is paid. An upload is echoed as a stored URL, never as the data URI that was sent, so such a
// task cannot be proven to be this one: it is left to a person, with both choices named.

import { quote, plainId as taskId } from './secrets.ts';
import { failed } from './wire.ts';

export { plainId as taskId } from './secrets.ts';

export type MeshyTask = Readonly<Record<string, unknown>>;

/** Request fields that name one request. */
const IDENTITY = [
  'prompt',
  'text_style_prompt',
  'input_task_id',
  'preview_task_id',
  'rig_task_id',
  'action_id',
  'action_ids',
  'model_url',
  'image_url',
  'image_urls',
] as const;

const isUpload = (v: unknown): boolean =>
  Array.isArray(v) ? v.some(isUpload) : typeof v === 'string' && v.startsWith('data:');
const isObject = (v: unknown): boolean => typeof v === 'object' && !Array.isArray(v);
const same = (a: unknown, b: unknown): boolean =>
  Array.isArray(a) || Array.isArray(b)
    ? JSON.stringify(a) === JSON.stringify(b)
    : String(a) === String(b);

/**
 * Why `task` cannot be the task of `body`: the first request field the task echoes with another
 * value (Meshy echoes some: prompt, ai_model, action_ids, height_meters…) or that only the task
 * has, or undefined when nothing it echoes disagrees.
 */
export function echoMismatch(task: MeshyTask | undefined, body: object): string | undefined {
  if (!task) return undefined;
  const b = body as Readonly<Record<string, unknown>>;
  const differs = (k: string): string => `${k} is ${quote(String(task[k]), 40)}`;
  for (const [k, want] of Object.entries(b)) {
    const got = task[k];
    if (got === undefined || got === null || isObject(got)) continue;
    if (want === undefined || isObject(want) || isUpload(want)) continue;
    if (!same(got, want)) return differs(k);
  }
  return IDENTITY.filter((k) => k.endsWith('_task_id') && b[k] === undefined && task[k])
    .map(differs)
    .at(0);
}

/** `task` echoes every field that names the request `body`, with the same value. */
export function echoIdentity(task: MeshyTask | undefined, body: object): boolean {
  const b = body as Readonly<Record<string, unknown>>;
  const named = IDENTITY.filter((k) => b[k] !== undefined && b[k] !== '');
  return named.length > 0 && named.every((k) => !isUpload(b[k]) && same(task?.[k], b[k]));
}

/** From this age on, a create that no list shows was not made. An estimate: Meshy does not document
 *  how soon a new task is listed (docs/research/meshy.md). */
export const LISTED_AFTER_MS = 10 * 60_000;

export interface LostCreate {
  /** The endpoint's list, newest first. */
  readonly tasks: readonly MeshyTask[];
  /** The newest id before that create; '' when there was none. */
  readonly mark: string;
  /** How long ago it was made, when that is known. */
  readonly ageMs: number | undefined;
  readonly body: object;
  readonly what: string;
  /** The entry to settle by hand: a directory with one file. */
  readonly file: string;
}

/**
 * The task an unanswered create of `body` made. Undefined = none was made (create it now); anything
 * that cannot be told for sure is refused, naming the ids and how to settle it.
 */
export function adoptTask(o: LostCreate): string | undefined {
  const { tasks, mark, ageMs, body, file } = o;
  const lost = `meshy ${o.what}: an earlier create ended without a reply`;
  const anew = `delete ${file} (a new task is then created and charged)`;
  const settle = `write its id into the one file in ${file}`;
  const ids = tasks.map((t) => taskId(t['id']) as string);
  const at = ids.indexOf(mark);
  const since = at < 0 ? ids : ids.slice(0, at);
  if (since.length > 1)
    failed(
      `${lost} and ${since.length} tasks were made since (${since.join(', ')})`,
      `find the one for this request on meshy.ai and ${settle}; only if none is, ${anew}`,
    );
  if (since.length === 1) {
    const differs = echoMismatch(tasks[0], body);
    if (differs || !echoIdentity(tasks[0], body))
      failed(
        `${lost}; the one task made since (${since[0]}) ${differs ? `is another request's (${differs})` : 'cannot be told from another request (it echoes too little of this one)'}`,
        `look at task ${since[0]} on meshy.ai: if it is this request's, ${settle}; if not, ${anew}`,
      );
    return since[0];
  }
  const byHand = `look on meshy.ai: if a task of this request is there, ${settle}; if none is, ${anew}`;
  if (mark !== '' && at < 0)
    failed(
      `${lost}, and the list does not show the task that was the newest then (${mark}): it may be another account's`,
      `run with the API key of that run, or ${byHand}`,
    );
  if (ageMs === undefined || ageMs < LISTED_AFTER_MS)
    failed(
      `${lost}, and no task of it is listed ${ageMs === undefined ? '(when it was made is not known)' : 'yet'}`,
      `${ageMs === undefined ? '' : `run again ${LISTED_AFTER_MS / 60_000} minutes after it: with none listed by then, a new one is created (our estimate; Meshy does not say how soon a task is listed). Or `}${byHand}`,
    );
  return undefined;
}

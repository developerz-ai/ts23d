// Telling whether a listed Meshy task is the task of a request whose create got no reply
// (meshy-task.ts): a task is adopted only when what it echoes names this request and nothing it
// echoes disagrees. Uploads are echoed as stored URLs, never as the data URI that was sent, so an
// image-to-3D create cannot be told apart from another: `adoptTask` then leaves it to a person.

import { quote, plainId as taskId } from './secrets.ts';
import { failed } from './wire.ts';

export type MeshyTask = Readonly<Record<string, unknown>>;

/**
 * Why `task` cannot be the task of `body`: the first request field the task echoes with another
 * value (Meshy echoes some: prompt, ai_model, pose_mode, height_meters…), or undefined when
 * nothing it echoes disagrees.
 */
export function echoMismatch(task: MeshyTask | undefined, body: object): string | undefined {
  if (!task) return undefined;
  for (const [k, want] of Object.entries(body)) {
    const got = task[k];
    if (got === undefined || got === null || typeof got === 'object') continue;
    if (typeof want === 'object' || want === undefined) continue;
    // Uploads are echoed as stored URLs, never as the data URI that was sent.
    if (typeof want === 'string' && want.startsWith('data:')) continue;
    if (String(got) !== String(want)) return `${k} is ${quote(String(got), 40)}`;
  }
  return undefined;
}

/** Request fields that name one request, when a task echoes them. */
const IDENTITY = [
  'prompt',
  'text_style_prompt',
  'input_task_id',
  'preview_task_id',
  'rig_task_id',
  'model_url',
  'image_url',
] as const;

/** `task` echoes at least one identity field of `body` with the same value (never an upload). */
export function echoIdentity(task: MeshyTask | undefined, body: object): boolean {
  const b = body as Readonly<Record<string, unknown>>;
  return IDENTITY.some((k) => {
    const want = b[k];
    if (typeof want !== 'string' || want === '' || want.startsWith('data:')) return false;
    return task?.[k] === want;
  });
}

export { plainId as taskId } from './secrets.ts';

/**
 * The task an unanswered create of `body` made: `tasks` is the endpoint's newest-first list, `mark`
 * the newest id before that create. Undefined = none was made (create it now); anything that
 * cannot be told for sure is refused, naming the ids and `file`, the entry to settle by hand (a
 * directory with one file).
 */
export function adoptTask(
  tasks: readonly MeshyTask[],
  mark: string,
  body: object,
  what: string,
  file: string,
): string | undefined {
  const ids = tasks.map((t) => taskId(t['id']) as string);
  const at = ids.indexOf(mark);
  const since = at < 0 ? ids : ids.slice(0, at);
  if (since.length > 1)
    failed(
      `meshy ${what}: an earlier create ended without a reply and ${since.length} tasks were made since (${since.join(', ')})`,
      `find the one for this request on meshy.ai and rename the file in ${file} to its id; delete that directory only if none is (a new task is then created and charged)`,
    );
  const differs = since.length === 1 ? echoMismatch(tasks[0], body) : undefined;
  if (since.length === 1 && (differs || !echoIdentity(tasks[0], body)))
    failed(
      `meshy ${what}: an earlier create ended without a reply; the one task made since (${since[0]}) ${differs ? `is another request's (${differs})` : 'cannot be told from another request (it echoes nothing that names this one)'}`,
      `look at task ${since[0]} on meshy.ai: if it is this request's, rename the file in ${file} to its id; if not, delete that directory (a new task is then created and charged)`,
    );
  return since[0];
}

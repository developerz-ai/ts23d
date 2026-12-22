// Has this machine already paid for everything a Meshy job needs? An earlier run may have created the
// tasks and then lost the result (a timeout, a full disk): running the job again resumes them for
// free, and the spend guard should not count it. The job itself is walked, with tasks that answer
// from the pending store and create nothing, so a request is keyed here exactly as when it is sent.

import type { MeshyOut } from './meshy-rig.ts';
import type { MeshyTasks } from './meshy-task.ts';
import { fault } from './wire-errors.ts';

/** One job, given the tasks to run it with. */
export type MeshyRun = (t: MeshyTasks) => Promise<MeshyOut>;

/** True when `run` comes to its download without creating a task. */
export async function allHeld(t: MeshyTasks, run: MeshyRun): Promise<boolean> {
  let reached = false;
  const stop = fault('T3D_NEURAL_FAILED', { cause: 'a dry walk ends here', fix: '' });
  try {
    await run({
      ...t,
      async run(path, body) {
        const id = t.held(path, body);
        if (id === undefined) throw stop;
        return { key: '', id, resumed: true, task: {}, credits: 0 };
      },
      async download() {
        reached = true;
        throw stop;
      },
    });
  } catch (e) {
    // Refused, or the free library listing failed: the real run says why. Not known to be free.
    if (e !== stop) return false;
  }
  return reached;
}

// A path-tracer worker thread: receives a CrewJob (shared world, film and picture), does its share
// of every step with the rest of the crew, then reports 'done' (or the error text) and waits for
// the next one. See parallel.ts.

import { type CrewJob, stepsOf } from './parallel.ts';
import { runTogether } from './steps.ts';

interface Port {
  onmessage: ((e: MessageEvent<CrewJob>) => void) | null;
  postMessage(m: string): void;
}

const port = globalThis as unknown as Port;

port.onmessage = ({ data: { job, crew, counters } }: MessageEvent<CrewJob>) => {
  try {
    runTogether(stepsOf(job), counters, crew);
    port.postMessage('done');
  } catch (err) {
    port.postMessage(err instanceof Error ? err.message : String(err));
  }
};

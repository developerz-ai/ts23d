// The report.json a tool job writes last (Blender, CAD): untrusted bytes from the job directory, so
// its size is checked against the output cap before a byte is read and anything but a JSON object
// is a `problem` for the adapter to report, never a crash of the adapter.

import { readOutput } from './tool-spawn.ts';

export interface JobReport<R> {
  readonly bytes: Uint8Array;
  /** Absent when the job wrote none, or when `problem` says why it cannot be read. */
  readonly report?: R;
  readonly problem?: string;
}

export async function readJobReport<R extends object>(
  work: string,
  maxBytes: number,
  tool: string,
): Promise<JobReport<R>> {
  const { stat } = await import('node:fs/promises');
  const path = `${work}/report.json`;
  if (!(await stat(path).catch(() => undefined))?.isFile()) return { bytes: new Uint8Array() };
  const bytes = await readOutput(path, maxBytes, tool);
  const problem = 'report.json is not a JSON object';
  try {
    const r: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof r !== 'object' || r === null || Array.isArray(r)) return { bytes, problem };
    return { bytes, report: r as R };
  } catch {
    return { bytes, problem };
  }
}

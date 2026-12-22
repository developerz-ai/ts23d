// The scripts a tool adapter runs (Blender, CAD), read once: the bytes whose sha256 enters the
// model's hash are the bytes written into each job's directory and run there. An edit after the
// probe, also one undone before the job ends, cannot put a result under another script's hash.

import { sha256Hex } from './sha256.ts';
import { failed } from './wire-errors.ts';

export interface ToolScripts {
  /** Path relative to the scripts directory, and content. */
  readonly files: readonly (readonly [name: string, bytes: Uint8Array])[];
  /** Of the contents, one after another in the order asked for. */
  readonly sha256: string;
}

/** Read `names` under `dir`; one that is missing is refused with `fix`. */
export async function readScripts(
  dir: string,
  names: readonly string[],
  tool: string,
  fix: string,
): Promise<ToolScripts> {
  const { readFile } = await import('node:fs/promises');
  const files: (readonly [string, Uint8Array])[] = [];
  for (const name of names) {
    const b = await readFile(`${dir}/${name}`).catch(() => undefined);
    if (!b) return failed(`${tool} script ${dir}/${name} is missing`, fix);
    files.push([name, new Uint8Array(b)]);
  }
  const all = new Uint8Array(files.reduce((s, [, b]) => s + b.length, 0));
  let at = 0;
  for (const [, b] of files) {
    all.set(b, at);
    at += b.length;
  }
  return { files, sha256: sha256Hex(all) };
}

/** Write them under `dir`, sub-directories included. */
export async function writeScripts(dir: string, files: ToolScripts['files']): Promise<void> {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const { dirname } = await import('node:path');
  for (const [name, bytes] of files) {
    await mkdir(dirname(`${dir}/${name}`), { recursive: true });
    await writeFile(`${dir}/${name}`, bytes);
  }
}

// The Python server repeats three tables of the TypeScript contract: tasks, mimes per task, and the
// request fields that name an input. Its own tests need uv and are not in the gate; this one is, so
// a task added in TypeScript cannot leave the server refusing it.

import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NEURAL_MIMES, NEURAL_TASKS } from '../../src/core/index.ts';
import { inputsOf } from '../../src/neural/index.ts';

const py = readFileSync(join(import.meta.dir, 'plugins/base.py'), 'utf8');
const adapter = readFileSync(join(import.meta.dir, '../../src/neural/adapter.ts'), 'utf8');
const strings = (s: string): string[] => [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? '');
/** The body of the top-level `NAME = (…)` or `NAME: … = {…}`. */
const table = (name: string): string =>
  new RegExp(`^${name}\\b[^=]*= [({]\\n([\\s\\S]*?)^[)}]`, 'm').exec(py)?.[1] ?? '';

test('plugins/base.py lists the tasks, mimes and input fields of the TypeScript contract', () => {
  expect(strings(table('TASKS'))).toEqual([...NEURAL_TASKS]);
  const mimes = [...table('MIMES').matchAll(/"([^"]+)": \(([^)]*)\)/g)].map((m) => [
    m[1] ?? '',
    strings(m[2] ?? ''),
  ]);
  expect(Object.fromEntries(mimes)).toEqual(
    Object.fromEntries(NEURAL_TASKS.map((t) => [t, [...NEURAL_MIMES[t]]])),
  );
  // Every field the server knows is one inputsOf reads, and it knows as many as inputsOf lists.
  const fields = strings(table('INPUT_FIELDS'));
  const input = { sha256: 'a'.repeat(64), mime: 'image/png' };
  for (const f of fields)
    expect([f, inputsOf('image', { [f]: input } as never)]).toEqual([f, [input]]);
  const listed = /for \(const k of \[([^\]]*)\]/.exec(adapter)?.[1] ?? '';
  expect(fields.toSorted()).toEqual(strings(listed.replaceAll("'", '"')).toSorted());
});

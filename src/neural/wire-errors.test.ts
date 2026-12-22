// What an answer to a paid create proves, for every status there is, and the one place where the
// errors of this module are made. Reads the sources; no network.

import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { failed, invalid, refusal, refused, unanswered, unsent } from './wire-errors.ts';

const thrown = (f: () => never): unknown => {
  try {
    return f();
  } catch (e) {
    return e;
  }
};

describe('refused: nothing can have been created', () => {
  const NOT_TAKEN = [
    400, 401, 402, 403, 404, 405, 406, 407, 411, 413, 414, 415, 417, 422, 426, 428, 429, 431, 451,
  ];
  test('of the statuses, only clear refusals: no redirect, no 5xx, no conflict, no timeout', () => {
    const clears: number[] = [];
    for (let status = 0; status < 600; status++)
      if (refused(thrown(() => refusal(status, 'c', 'f')))) clears.push(status);
    expect(clears).toEqual(NOT_TAKEN);
  });
  for (const [name, error, want] of [
    ['a request that never left', () => unsent('c', 'f'), true],
    ['a lost reply', () => unanswered('c', 'f'), false],
    ['a reply that cannot be read', () => invalid('c', 'f'), false],
    ['any other failure', () => failed('c', 'f'), false],
    [
      'an error of another kind',
      () => {
        throw new TypeError('x');
      },
      false,
    ],
  ] as const)
    test(`${name}: ${want}`, () => {
      expect(refused(thrown(error))).toBe(want);
    });
});

describe('no text leaves this module past the filter for credentials', () => {
  const sources = readdirSync(import.meta.dir)
    .filter((f) => f.endsWith('.ts') && !/\.test\.ts$|fake|fixture/.test(f))
    .sort()
    .map((f) => [
      f,
      readFileSync(join(import.meta.dir, f), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, ''),
    ]);
  const using = (what: RegExp): string[] =>
    sources.flatMap(([f = '', text = '']) => (what.test(text) ? [f] : []));

  test('coded errors are made by `fault` alone, and none are bare', () => {
    expect(using(/new Ts23dError\(/)).toEqual(['wire-errors.ts']);
    expect(using(/new (Type|Range)?Error\(/)).toEqual([]);
  });
  test('only a cleaned message is printed', () => {
    // http-adapter: the default of onWait, which gets cleaned text; tool-reap: its own cleaning up.
    expect(using(/console\.|process\.std(out|err)/)).toEqual(['http-adapter.ts', 'tool-reap.ts']);
  });
});

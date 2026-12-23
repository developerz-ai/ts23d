// The first animals whose near LOD failed a gate as the kind made them: a cat's stance and a horse's coat,
// the creases where a bird's wing and leg, a biped's arm and a fish's fins leave the body. The serpent
// passed near and failed far; a wider blend meant for arms once creased it.
//
// The near body is built unpainted: the same vertices (creature-define.test.ts) in about half the time.

import { describe, expect, it } from 'bun:test';
import { runLodQa, runQa } from '../qa/index.ts';
import { firstAt } from './creature-defaults-fixtures.ts';

describe('a first animal passes the gates at LOD0 and between its LODs', () => {
  for (const name of ['felid', 'equid', 'biped', 'bird', 'fish', 'serpent'] as const)
    it(name, () => {
      const made = [...firstAt(name, [0], false), ...firstAt(name, [1, 2])];
      const findings = [...made.flatMap((c) => runQa(c)), ...runLodQa(made)];
      expect(findings.map((f) => `${f.gate}: ${f.message}`)).toEqual([]);
    }, 600_000);
});

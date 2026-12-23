// The face library's busts as they are built, skin and clothes together, at every LOD: no skin
// through the cloth (D61), no arm's sawn end under it (D579), and a neck inside each collar. (The
// sculpted busts' own tests ask the same: bust.test.ts, bust-elf.test.ts, bust-human.test.ts.)

import { describe, expect, it } from 'bun:test';
import { createRng, translate, type Vec3 } from '@developerz.ai/ts23d';
import { CHARACTERS } from '../../../face_demo/characters.ts';
import * as FACES from '../../../face_demo/face_demo.ts';
import { PLINTH_TOP } from '../../face/bust.ts';
import { faceHead } from '../../face/head.ts';
import { BASE_Z, torsoForm } from '../../face/torso-form.ts';
import { builtUntil } from '../built-until.ts';
import { expectWorn } from './worn-checks.ts';

/** From the plinth the bust stands on back to the head's own frame. */
const down: Vec3 = [0, 0, BASE_Z - PLINTH_TOP];

describe('busts as they are worn', () => {
  for (const [asset, name] of [
    [FACES.face_human, 'human'],
    [FACES.face_orc, 'orc'],
    [FACES.face_elf, 'elf'],
    [FACES.face_dwarf, 'dwarf'],
    [FACES.face_goblin, 'goblin'],
  ] as const)
    it(`${asset.name}: fails on skin through the cloth, or a collar with no neck in it`, () => {
      const b = CHARACTERS[name];
      const head = faceHead(b.character, createRng(1).fork('face'));
      const form = torsoForm(head, b.character.race.body.shoulders, b.outfit.inset);
      for (const lod of [0, 1, 2] as const) {
        const parts = builtUntil(asset, lod, ['skin', 'clothes']);
        const [skin, clothes] = ['skin', 'clothes'].map((n) => parts.get(n));
        if (!skin || !clothes) throw new Error(`${asset.name} has no skin or no clothes`);
        const seen = `${asset.name} LOD${lod}`;
        const [on, over] = [translate(skin, down), translate(clothes, down)];
        const stand = expectWorn(seen, on, over, form, b.outfit);
        // (Of 24 ways: the warden's collar is open at the throat, the scavenger's hood stands all
        // round, the rest lie open.)
        const least = { elf: 18, goblin: 23 }[name as string] ?? 0;
        expect([seen, stand >= least]).toEqual([seen, true]);
      }
    }, 600_000);
});

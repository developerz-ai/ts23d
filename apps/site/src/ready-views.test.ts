// The published views are the ones the pages open on, and their bytes are the page's own.

import { afterAll, expect, it } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compile } from '@developerz.ai/ts23d';
import { type_specimen } from '../../../recipes/type_specimen/type_specimen.ts';
import { openingViews, writeReady } from '../ready-views.ts';
import { glbOf } from './glb-export.ts';

const dir = await mkdtemp(join(tmpdir(), 'ts23d-ready-test-'));
afterAll(() => rm(dir, { recursive: true, force: true }));

it('takes what each page opens on: the model tier where there is one, full detail behind its button', async () => {
  const views = new Map((await openingViews()).map((v) => [v.assets[0], v.lods]));
  expect(views.get('dragon_hybrid')).toEqual([0]);
  expect(views.has('dragon')).toBe(false); // its page opens on the hybrid
  expect(views.get('human_head')).toEqual([1, 0]);
  expect(views.get('oak')).toEqual([0]);
  expect((await openingViews(['oak'])).map((v) => v.folder)).toEqual(['oak']);
});

it('keeps the bytes a browser makes, lists them, and leaves out what is not worth it or fails', async () => {
  const view = { folder: 'type_specimen', assets: ['type_specimen'], lods: [0] } as const;
  const { hashes, failed } = await writeReady([view], dir, { worth: () => true });
  expect([Object.keys(hashes), failed]).toEqual([['type_specimen.0'], []]);
  const as = `type_specimen.0.${hashes['type_specimen.0']}`;
  expect(await Bun.file(join(dir, 'index.json')).json()).toEqual(hashes);
  expect((await readdir(dir)).sort()).toEqual(['index.json', `${as}.glb.gz`, `${as}.json`]);
  const request = { animations: true } as const;
  const here = glbOf(compile(type_specimen, { lod: 0 }), request, () => []);
  const packed = await Bun.file(join(dir, `${as}.glb.gz`)).bytes();
  expect(Bun.hash(Bun.gunzipSync(packed))).toBe(Bun.hash(here));
  expect((await writeReady([view], dir, { worth: () => false })).hashes).toEqual({});
  expect(await readdir(dir)).toEqual(['index.json']);
  const gone = await writeReady([{ ...view, assets: ['nobody'] }], dir, { worth: () => true });
  expect([gone.hashes, gone.failed.length]).toEqual([{}, 1]);
  // A folder that cannot even be bundled takes no other view with it.
  const none = { folder: 'no_such_folder', assets: ['nobody'], lods: [0] } as const;
  const both = await writeReady([none, view], dir, { worth: () => true });
  expect([Object.keys(both.hashes), both.failed.length]).toEqual([['type_specimen.0'], 1]);
}, 120_000);

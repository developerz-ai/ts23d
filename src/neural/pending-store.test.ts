// The default pending store on a temp $TS23D_HOME, and creating once across reruns and processes.

import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import fs, {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type CreateOnce, createOnce, dropEntry } from './pending-create.ts';
import { filePending, memoryPending, type PendingStore } from './pending-store.ts';

let home = '';
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 't3d-pending-'));
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});
const store = () => filePending({ TS23D_HOME: home });

describe('filePending', () => {
  test('two processes writing at once keep both ids (one file held all of them: one was lost)', async () => {
    const lib = join(import.meta.dir, 'pending-store.ts');
    const writer = (name: string): string =>
      `import { filePending } from ${JSON.stringify(lib)};
       const s = filePending({ TS23D_HOME: ${JSON.stringify(home)} });
       for (let i = 0; i < 150; i++) s.set('${name}-' + i, 'id-' + i);`;
    const procs = ['a', 'b', 'c'].map((n) => Bun.spawn([process.execPath, '-e', writer(n)]));
    expect(await Promise.all(procs.map((p) => p.exited))).toEqual([0, 0, 0]);
    const s = store();
    for (const n of ['a', 'b', 'c'])
      for (let i = 0; i < 150; i++) expect(s.get(`${n}-${i}`)).toBe(`id-${i}`);
    expect(readdirSync(join(home, 'meshy', 'pending')).length).toBe(450);
  });

  test('an older pending.json is split up once; a corrupt one is refused, never emptied', () => {
    const old = join(home, 'meshy', 'pending.json');
    mkdirSync(join(home, 'meshy'));
    writeFileSync(old, '[oops');
    const s = store();
    expect(() => s.get('k')).toThrow(/pending\.json/);
    expect(existsSync(old)).toBe(true);
    writeFileSync(old, JSON.stringify({ k: 'id-1', 'glb:ab': 'id-2' }));
    expect([s.get('k'), s.get('glb:ab'), existsSync(old)]).toEqual(['id-1', 'id-2', false]);
    s.delete('k');
    expect([s.get('k'), store().get('k'), store().get('glb:ab')]).toEqual([
      undefined,
      undefined,
      'id-2',
    ]);
  });

  test('a split-up that failed is tried again: no paid task of the old file is forgotten', () => {
    const old = join(home, 'meshy', 'pending.json');
    const dir = join(home, 'meshy', 'pending');
    mkdirSync(join(home, 'meshy'));
    writeFileSync(old, JSON.stringify({ k: 'id-1' }));
    writeFileSync(dir, 'in the way'); // stands for a full disk: no entry can be written
    const s = store();
    expect(() => s.get('k')).toThrow();
    rmSync(dir);
    expect([s.get('k'), existsSync(old)]).toEqual(['id-1', false]);
  });

  test('claim lets one in, and an entry that a killed t3d left empty is free', () => {
    const s = store();
    expect([s.claim('k', 'a'), store().claim('k', 'b'), s.get('k')]).toEqual([true, false, 'a']);
    mkdirSync(s.where('l'));
    expect([s.get('l'), s.claim('l', '?n@1:2'), s.get('l')]).toEqual([undefined, true, '?n@1:2']);
    s.set('l', 'g1@a%2Fb');
    expect([s.get('l'), readdirSync(s.where('l')).length]).toEqual(['g1@a%2Fb', 1]);
    s.drop('l', 'another');
    s.drop('k', 'a');
    expect([s.get('l'), s.get('k')]).toEqual(['g1@a%2Fb', undefined]);
    expect(readdirSync(join(home, 'meshy', 'pending'))).toEqual(['l']); // no draft stays
  });

  test('a person settles an entry by writing the id into its file; what is no one id is refused', () => {
    const s = store();
    s.claim('k', '?n@1:2~3');
    const [marker = ''] = readdirSync(s.where('k'));
    writeFileSync(join(s.where('k'), marker), 'i-1@me\n');
    expect(s.get('k')).toBe('i-1@me');
    s.drop('k', 'i-1@me');
    expect(s.get('k')).toBeUndefined();
    s.claim('k', 'a');
    writeFileSync(join(s.where('k'), 'b'), 'b');
    expect(() => s.get('k')).toThrow(s.where('k'));
    s.delete('k');
    for (const none of ['two words', '']) {
      s.claim('k', none);
      expect(() => s.get('k')).toThrow('does not hold one file');
      s.delete('k');
    }
  });

  test('an id of any length has a file, also one from an older pending.json', () => {
    const long = 'i'.repeat(700);
    mkdirSync(join(home, 'meshy'), { recursive: true });
    writeFileSync(join(home, 'meshy/pending.json'), JSON.stringify({ old: long, other: 'i-2' }));
    const s = store();
    expect([s.get('old'), s.get('other')]).toEqual([long, 'i-2']);
    s.claim('k', '?');
    s.set('k', long);
    expect(store().get('k')).toBe(long);
  });

  test('stopped between the new id and the marker it replaces: the id counts, and both go', () => {
    const s = store();
    s.claim('k', '?n@1:2~3');
    const real = fs.unlinkSync;
    const spy = spyOn(fs, 'unlinkSync').mockImplementation(() => {
      throw new Error('killed');
    });
    expect(() => s.set('k', 'i-1')).toThrow('killed');
    spy.mockRestore();
    expect([fs.unlinkSync === real, readdirSync(s.where('k')).length]).toEqual([true, 2]);
    expect([s.get('k'), s.claim('k', 'x')]).toEqual(['i-1', false]);
    s.drop('k', 'i-1');
    expect([s.get('k'), s.claim('k', 'x')]).toEqual([undefined, true]);
  });
});

describe('createOnce', () => {
  const task = (more: Partial<CreateOnce> = {}): CreateOnce => ({
    store: store(),
    key: 'k',
    what: 'meshy test',
    note: async () => 'old-9',
    recover: async () => undefined,
    post: async () => 'new-1',
    refused: () => false,
    ...more,
  });

  test('a refusal frees the key; an unanswered create is recovered with its note, not posted', async () => {
    const no = new Error('HTTP 402');
    const post = () => Promise.reject(no);
    await expect(createOnce(task({ post, refused: (e) => e === no }))).rejects.toThrow('402');
    expect(store().get('k')).toBeUndefined();
    await expect(createOnce(task({ post }))).rejects.toThrow('402');
    let note = '';
    const recover = async (n: string) => {
      note = n;
      return 'found-1';
    };
    expect(await createOnce(task({ recover, post }))).toEqual({ id: 'found-1', resumed: true });
    expect(note).toBe('old-9');
    expect(await createOnce(task({ post }))).toEqual({ id: 'found-1', resumed: true });
  });

  test('an entry is dropped only while it is the one meant: a new claim under its key stays', () => {
    const s = store();
    s.set('k', 'id-1');
    dropEntry(s, 'k', 'id-1');
    expect(s.get('k')).toBeUndefined();
    s.claim('k', '?note@1');
    dropEntry(s, 'k', 'id-1');
    expect(s.get('k')).toBe('?note@1');
  });

  test('another t3d settles the same task and claims the key while we compare: its claim stays', () => {
    store().set('k', 'id-1');
    const lib = join(import.meta.dir, 'pending-store.ts');
    const other = `import { filePending } from ${JSON.stringify(lib)};
      const s = filePending({ TS23D_HOME: ${JSON.stringify(home)} });
      s.drop('k', 'id-1');
      if (!s.claim('k', '?new@1')) process.exit(1);`;
    // Between our look at the entry and its removal the other one does all it wants.
    const real = fs.readdirSync;
    let ran: number | null | undefined;
    const spy = spyOn(fs, 'readdirSync').mockImplementation(((...a: Parameters<typeof real>) => {
      const was = real(...a);
      if (ran === undefined && a[0] === store().where('k'))
        ran = Bun.spawnSync([process.execPath, '-e', other]).exitCode;
      return was;
    }) as typeof real);
    try {
      dropEntry(store(), 'k', 'id-1');
    } finally {
      spy.mockRestore();
    }
    expect([ran, store().get('k')]).toEqual([0, '?new@1']);
  });

  test('two equal requests in one process create one task: the other is told to wait', async () => {
    for (const s of [store(), memoryPending(), { ...memoryPending(), claim: undefined }]) {
      let posts = 0;
      let answer = (_: string): void => {};
      const create = () =>
        createOnce(
          task({
            store: s as PendingStore,
            post: () => {
              posts++;
              return new Promise((resolve) => {
                answer = resolve;
              });
            },
          }),
        );
      // Either may win the claim: the loser settles first, while the winner waits for its answer.
      const both = [create(), create()].map((p) => p.catch(String));
      expect(await Promise.race(both)).toContain('is being created now');
      answer('id-1');
      expect(await Promise.all(both)).toContainEqual({ id: 'id-1', resumed: false });
      expect(posts).toBe(1);
      expect(await create()).toEqual({ id: 'id-1', resumed: true });
    }
  });

  test('while another process creates the task it is refused, not created twice', async () => {
    const lib = join(import.meta.dir, 'pending-create.ts');
    const other = Bun.spawn(
      [
        process.execPath,
        '-e',
        `import { createOnce } from ${JSON.stringify(lib)};
         import { filePending } from ${JSON.stringify(join(import.meta.dir, 'pending-store.ts'))};
         await createOnce({
           store: filePending({ TS23D_HOME: ${JSON.stringify(home)} }), key: 'k', what: 'x',
           note: async () => 'old-9', recover: async () => undefined, refused: () => false,
           post: async () => { console.log('posting'); await new Promise((r) => setTimeout(r, 20_000)); return 'id'; },
         });`,
      ],
      { stdout: 'pipe' },
    );
    try {
      await other.stdout.getReader().read();
      await expect(createOnce(task())).rejects.toThrow(
        `is being created now, by process ${other.pid}`,
      );
    } finally {
      other.kill('SIGKILL');
      await other.exited;
    }
    // Dead without an answer: recovered like any lost reply.
    expect(await createOnce(task({ recover: async () => 'theirs' }))).toEqual({
      id: 'theirs',
      resumed: true,
    });
  });
});

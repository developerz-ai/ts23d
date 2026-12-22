// The `renders` unit of one recipe folder: the committed recipes/<name>/out/ equals a fresh render,
// byte for byte. A stale folder leaves two things under renders/stale/ (CI uploads it when red):
//   recipes/<name>/out/…      the fresh files, laid out so that copying them over the repo is the fix
//   diff/<asset>/<image>.png  committed | fresh | what moved (red), to Read before accepting
// `refresh` (scripts/shots.ts) is the writer; this never touches out/.

import { mkdir, readdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { encodePng } from '../../src/core/index.ts';
import { type Image, imageOf } from '../../src/testing/image-png.ts';
import type { Violation } from './files.ts';

export const STALE = 'renders/stale';

/** Attestations about the renders, not renders: `shots` carries them over as they are. */
const KEPT = /(^|\/)(critique|review)\.json$/;

async function filesIn(dir: string): Promise<string[]> {
  const all = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  return all
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1))
    .filter((f) => !KEPT.test(f))
    .sort();
}

export interface Moved {
  readonly file: string;
  readonly how: 'changed' | 'missing' | 'extra';
}

/** What differs between the committed folder and a fresh one: byte for byte, no tolerance. */
export async function movedFiles(committed: string, made: string): Promise<Moved[]> {
  const [a, b] = [await filesIn(committed), await filesIn(made)];
  const out: Moved[] = [];
  for (const file of [...new Set([...a, ...b])].sort()) {
    if (!b.includes(file)) out.push({ file, how: 'extra' });
    else if (!a.includes(file)) out.push({ file, how: 'missing' });
    else {
      const [x, y] = await Promise.all(
        [committed, made].map((d) => Bun.file(join(d, file)).bytes()),
      );
      if (!x || !y || !Buffer.from(x).equals(y)) out.push({ file, how: 'changed' });
    }
  }
  return out;
}

/** `before | after | red where any channel differs`; also the share of pixels that moved. */
export function diffImage(before: Image, after: Image): { png: Uint8Array; share: number } {
  const width = Math.max(before.width, after.width);
  const height = Math.max(before.height, after.height);
  const row = width * 3 * 4;
  const data = new Uint8Array(row * height);
  let moved = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const left = y * row + x * 4;
      const a = x < before.width && y < before.height ? (y * before.width + x) * 4 : -1;
      const b = x < after.width && y < after.height ? (y * after.width + x) * 4 : -1;
      let same = true;
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const va = a < 0 ? 0 : (before.data[a + k] ?? 0);
        const vb = b < 0 ? 0 : (after.data[b + k] ?? 0);
        data[left + k] = va;
        data[left + width * 4 + k] = vb;
        if (va !== vb) same = false;
        if (k < 3) sum += va;
      }
      if (!same) moved++;
      const third = left + width * 8;
      const grey = 170 + Math.round(sum / 9);
      data[third] = same ? grey : 230;
      data[third + 1] = same ? grey : 0;
      data[third + 2] = same ? grey : 0;
      data[third + 3] = 255;
    }
  return { png: encodePng(width * 3, height, data), share: moved / (width * height) };
}

/** Compare, and on a difference leave the fresh files and the diff images under `stale`. */
export async function renderViolations(
  dir: string,
  file: string,
  made: string,
  stale = STALE,
): Promise<Violation[]> {
  const out = join(dir, 'out');
  const moved = await movedFiles(out, made);
  if (moved.length === 0) return [];
  const notes: string[] = [];
  for (const m of moved) {
    if (m.how === 'extra') {
      notes.push(`${m.file} (no longer rendered)`);
      continue;
    }
    const now = await Bun.file(join(made, m.file)).bytes();
    await Bun.write(join(stale, out, m.file), now);
    if (m.how === 'missing' || !m.file.endsWith('.png')) {
      notes.push(`${m.file} (${m.how === 'missing' ? 'not committed' : 'changed'})`);
      continue;
    }
    const d = diffImage(imageOf(await Bun.file(join(out, m.file)).bytes()), imageOf(now));
    const path = join(stale, 'diff', m.file);
    await mkdir(dirname(path), { recursive: true });
    await Bun.write(path, d.png);
    notes.push(`${m.file} (${(d.share * 100).toFixed(2)}% of pixels moved: ${path})`);
  }
  const name = dir.slice(dir.lastIndexOf('/') + 1);
  const gone = moved.filter((m) => m.how === 'extra').map((m) => join(out, m.file));
  const drop = gone.length > 0 ? ` and delete ${gone.join(' ')}` : '';
  return [
    {
      file,
      line: 1,
      message: `committed renders are stale: ${notes.join('; ')}`,
      fix: `Read the diff images; a wanted change: bun run shots ${name}, then commit ${out}/ (from a red CI run: gh run download <run id> -p 'stale-renders-*' -D . , copy its ${out}/${drop})`,
    },
  ];
}

/** This process's own temp dir beside out/: a check and a refresh of one folder may run at once. */
export const tempOut = (dir: string): string => join(dir, `.out-tmp-${process.pid}`);

/** Render the folder into a temp dir beside out/, compare, clean up. */
export async function checkRenders(
  dir: string,
  file: string,
  render: (file: string, into: string) => Promise<boolean>,
): Promise<Violation[]> {
  const made = tempOut(dir);
  await rm(made, { recursive: true, force: true });
  try {
    if (await render(file, made)) return await renderViolations(dir, file, made);
    return [
      {
        file,
        line: 1,
        message: 'the render failed (its error is above)',
        fix: `bun run t3d shot ${file} --out renders  and fix what it prints`,
      },
    ];
  } finally {
    await rm(made, { recursive: true, force: true });
  }
}

// PNG → WebP for the published renders, with whichever image tool is installed (cwebp in CI,
// ImageMagick elsewhere), several at a time and cached by content in Vite's cache directory: the
// renders rarely change, and re-encoding all of them one by one took nearly the whole build.

import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { join } from 'node:path';

export interface Size {
  readonly width: number;
  readonly height: number;
}

const QUALITY = '86';

type Tool = (png: string, s: Size) => readonly [command: string, args: readonly string[]];
const magick =
  (command: string): Tool =>
  (png, s) => [command, [png, '-resize', `${s.width}x${s.height}`, '-quality', QUALITY, 'webp:-']];
const TOOLS: readonly Tool[] = [
  (png, s) => [
    'cwebp',
    ['-quiet', '-q', QUALITY, '-resize', `${s.width}`, `${s.height}`, png, '-o', '-'],
  ],
  magick('magick'),
  magick('convert'),
];

/** The command's output; null when it fails, `'missing'` when it is not installed. */
function run(command: string, args: readonly string[]): Promise<Uint8Array | null | 'missing'> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (c: Buffer) => chunks.push(c));
    child.on('error', () => resolve('missing'));
    child.on('close', (code) =>
      resolve(code === 0 && chunks.length ? new Uint8Array(Buffer.concat(chunks)) : null),
    );
  });
}

/** Run `job` over `items`, at most `limit` at once, results in order. */
export async function pooled<T, R>(
  items: readonly T[],
  limit: number,
  job: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  const queue = items.entries();
  const lane = async (): Promise<void> => {
    for (const [i, item] of queue) out[i] = await job(item);
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, lane));
  return out;
}

export interface Encoder {
  /** `png` as WebP at `size`, or null when no image tool is installed. */
  webp(png: string, size: Size): Promise<Uint8Array | null>;
}

export function encoder(cacheDir: string, tools: readonly Tool[] = TOOLS): Encoder {
  const dir = join(cacheDir, 'ts23d-webp');
  // Asked once per tool, not once per image: a failed spawn costs a bundler tens of milliseconds.
  const missing = new Set<string>();
  return {
    async webp(png, size) {
      const source = await readFile(png);
      for (const tool of tools) {
        const [command, args] = tool(png, size);
        if (missing.has(command)) continue;
        const recipe = args.map((a) => (a === png ? '' : a)).join(' ');
        const key = createHash('sha256').update(source).update(`${command} ${recipe}`);
        const file = join(dir, `${key.digest('hex')}.webp`);
        const hit = await readFile(file).catch(() => null);
        if (hit) return new Uint8Array(hit);
        const made = await run(command, args);
        if (made === 'missing') missing.add(command);
        if (!made || made === 'missing') continue;
        // Written aside, then moved, so nobody reads half a file. The name aside is this write's
        // own: two identical renders have one key, and are encoded at once on a cold cache.
        await mkdir(dir, { recursive: true });
        const aside = `${file}.${randomUUID()}`;
        await writeFile(aside, made);
        await rename(aside, file);
        return made;
      }
      return null;
    },
  };
}

/** Encodes run at once: every core but one. */
export const LANES = Math.max(1, cpus().length - 1);

// Reads the committed outputs of every asset (`recipes/<folder>/out/<asset>/`: manifest.json,
// critique.json, renders, WAVs) into the page's light `MediaEntry` and the per-asset `MediaFacts`.
// Also reads every recipe folder's committed neural records (`recipes/<folder>/neural/<key>/
// record.json`, the models and tools behind a model tier) and the step list of a committed Blender
// report. Local outputs (git-ignored `local-*`) are never listed. Pure file reading; the Vite plugin
// (`media-plugin.ts`) decides the URLs and publishes the files.

import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { BOUND_RENDERS } from '../../src/qa/critique.ts';
import { creditOf, dataCredits, stepsOf } from './src/credits-panel.ts';
import {
  MEDIA_IMAGES,
  type MediaCritique,
  type MediaEntry,
  type MediaFacts,
  type MediaImage,
  type MediaMeasure,
  type MediaNeural,
  type MediaWeather,
} from './src/media-types.ts';

type Json = Record<string, unknown>;
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {});

/** The URL-free part of an entry; the plugin adds hero/card/facts URLs. */
export type EntryCore = Omit<MediaEntry, 'hero' | 'card' | 'facts'>;
/** An image's size in pixels, so the page reserves its place before it loads. */
type PngSize = Readonly<Record<'width' | 'height', number>>;
/** Facts with file names in place of URLs (the plugin maps them). */
export type FactsCore = Omit<MediaFacts, 'images' | 'sounds'> & {
  readonly sounds: readonly (Omit<MediaFacts['sounds'][number], 'url'> & { file: string | null })[];
  readonly images: Readonly<Partial<Record<MediaImage, PngSize>>>;
};

export interface Found {
  readonly entry: EntryCore;
  readonly facts: FactsCore;
  readonly dir: string;
  readonly hero: boolean;
  /** Files the plugin may publish as they are (png, wav). */
  readonly files: readonly string[];
}

function readJson(file: string): Json | null {
  if (!existsSync(file)) return null;
  try {
    return obj(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}

/**
 * A PNG's size from its header (the first chunk is always IHDR), or null for anything else, a file
 * gone since its folder was listed included (`bun run shots` rewrites out/ while the site runs).
 */
export function pngSize(file: string): PngSize | null {
  const head = Buffer.alloc(24);
  let fd: number;
  try {
    fd = openSync(file, 'r');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
  try {
    if (readSync(fd, head, 0, 24, 0) < 24 || head.toString('latin1', 1, 4) !== 'PNG') return null;
  } finally {
    closeSync(fd);
  }
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

/** SHA-256 of a file; null when it is gone, or going: `bun run shots` writes a folder anew as the site runs. */
function digest(file: string): string | null {
  try {
    return createHash('sha256').update(readFileSync(file)).digest('hex');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

/** The critique in `dir`, unless the images it judged have changed since: a visitor would read an old
 *  score as one for the pictures beside it. */
function critiqueOf(dir: string): MediaCritique | null {
  const c = readJson(join(dir, 'critique.json'));
  if (!c || typeof c['overall'] !== 'number') return null;
  const renders = obj(c['renders']);
  // (One without the pictures it judged says of none that it was meant for it.)
  if (!BOUND_RENDERS.every((f) => (digest(join(dir, f)) ?? '') === renders[f])) return null;
  const scores: Record<string, { score: number; reason: string }> = {};
  for (const [k, v] of Object.entries(obj(c['scores'])))
    scores[k] = { score: num(obj(v)['score']), reason: str(obj(v)['reason']) };
  const m = obj(c['metrics']);
  const rest = obj(m['rest']);
  return {
    reviewer: str(c['reviewer']) || 'agent',
    overall: num(c['overall']),
    scores,
    silhouette: arr<Json>(m['silhouette']).map((s) => ({
      view: str(s['view']),
      iou: num(s['iou']),
    })),
    focal: arr<Json>(obj(m['focal'])['top']).map((f) => ({
      part: str(f['part']),
      share: num(f['share']),
    })),
    rest:
      typeof rest['share'] === 'number'
        ? { share: num(rest['share']), min: num(rest['min']) }
        : null,
    shape: str(obj(m['shape'])['shape']) || null,
  };
}

function weatherOf(w: unknown): MediaWeather[] {
  return Object.entries(obj(w)).map(([effect, v]) => ({
    effect,
    target: num(obj(v)['target']),
    actual: num(obj(v)['actual']),
    area: num(obj(v)['area']),
  }));
}

export function read(dir: string, folder: string): Found | null {
  const m = readJson(join(dir, 'manifest.json'));
  if (!m) return null;
  const files = readdirSync(dir).filter((f) => /^[\w-]+\.(png|wav)$/.test(f));
  const qa = obj(m['qa']);
  const critique = critiqueOf(dir);
  const variants = obj(m['variants']) as MediaFacts['variants'];
  const sounds = arr<Json>(m['sounds']).map((s) => {
    const clip = str(s['clip']);
    return {
      node: str(s['node']),
      clip,
      trigger: str(s['trigger']),
      loop: s['loop'] === true,
      seconds: num(s['seconds']),
      file: files.includes(`${clip}.wav`) ? `${clip}.wav` : null,
    };
  });
  return {
    dir,
    files,
    hero: files.includes('hero.png'),
    entry: {
      name: str(m['name']),
      folder,
      kind: str(m['kind']),
      description: str(m['description']),
      tags: arr<string>(m['tags']),
      triangles: arr<number>(m['triangles']),
      drawCalls: arr<number>(m['drawCalls']),
      emitters: arr(m['emitters']).length,
      sockets: arr(m['sockets']).length,
      real: (m['real'] as MediaEntry['real'] | undefined) ?? null,
      qa: m['qa'] ? { pass: qa['pass'] === true, findings: arr(qa['findings']).length } : null,
      score: critique?.overall ?? null,
      sounds: sounds.length,
      liveries: Object.keys(variants).length,
      data: dataCredits(arr<string>(m['sources'])),
    },
    facts: {
      measures: arr<MediaMeasure>(m['measures']),
      sources: arr<string>(m['sources']),
      paint: obj(m['paint']) as MediaFacts['paint'],
      variants,
      sounds,
      weather: weatherOf(m['weather']),
      joints: arr(m['joints']).length,
      clips: arr<Json>(m['clips']).map((c) => ({ name: str(c['name']), loop: c['loop'] === true })),
      pivots: arr<Json>(m['pivots'])
        .map((p) => ({ name: str(p['name']), motion: str(p['motion']) }))
        .filter((p) => p.motion && p.motion !== 'tread'),
      critique,
      images: Object.fromEntries(
        MEDIA_IMAGES.flatMap((i) => {
          const size = files.includes(`${i}.png`) ? pngSize(join(dir, `${i}.png`)) : null;
          return size ? [[i, size]] : [];
        }),
      ),
    },
  };
}

/** Every `recipes/<folder>/out/<asset>/` with a readable manifest, in folder then asset order. */
export function scan(recipes: string): Found[] {
  const out: Found[] = [];
  const dirs = (p: string): string[] =>
    existsSync(p)
      ? readdirSync(p, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort()
      : [];
  for (const folder of dirs(recipes)) {
    for (const asset of dirs(join(recipes, folder, 'out'))) {
      const found = read(join(recipes, folder, 'out', asset), folder);
      if (found?.entry.name) out.push(found);
    }
  }
  return out;
}

/**
 * Recipe folders with no committed renders yet: only these need the worker's catalog. A second asset
 * added to a folder that has some is listed once `bun run shots` ran: which assets a module exports
 * is known only by importing it, and the recipes gate refuses an export with no committed outputs.
 */
export function unrendered(recipes: string, found: readonly Found[]): string[] {
  const done = new Set(found.map((f) => f.entry.folder));
  return readdirSync(recipes, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !done.has(d.name))
    .map((d) => d.name)
    .filter((n) => existsSync(join(recipes, n, `${n}.ts`)))
    .sort();
}

/** A recipe folder's committed neural records (key directories with a readable record.json). */
export function readNeural(dir: string): MediaNeural[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((k) => /^[0-9a-f]{64}$/.test(k))
    .sort()
    .flatMap((key) => {
      const credit = creditOf(readJson(join(dir, key, 'record.json')));
      if (!credit || credit.key !== key) return [];
      // A tool record's report (a committed JSON output) names the steps it ran.
      const steps = credit.tool
        ? credit.files
            .filter((f) => f.endsWith('.json'))
            .flatMap((f) => stepsOf(readJson(join(dir, key, f))))
        : [];
      return [{ ...credit, steps, dir: '' }];
    });
}

/**
 * Every recipe folder with committed neural records: a `<name>_hybrid` (the model tier of
 * `<name>`) or a recipe that holds both tiers itself (model-first assets with a CPU fallback).
 */
export function scanNeural(recipes: string): Record<string, MediaNeural[]> {
  const out: Record<string, MediaNeural[]> = {};
  if (!existsSync(recipes)) return out;
  for (const d of readdirSync(recipes, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith('_')) continue;
    const records = readNeural(join(recipes, d.name, 'neural'));
    if (records.length) out[d.name] = records;
  }
  return out;
}

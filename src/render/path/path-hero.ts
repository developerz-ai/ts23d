// `pathHero(asset, o)`: the physically based hero shot. Same camera, framing and studio as the
// raster beauty render (beauty.ts: cameraFor, studioRig; backdrop + floor shadow catcher), lit by
// a path tracer instead: sun + sky importance sampled, multiple bounces, skin diffusion, strand
// lobes on fur cards. Then the variance-guided à-trous denoise, the shared tone curve and sRGB. Deterministic:
// same asset + options → same bytes on one thread or many (sampler seeded per pixel, film slots
// owned per pixel, no clocks).

import { type CompiledAsset, encodePng, Ts23dError } from '../../core/index.ts';
import type { PaintedSheet } from '../../material/index.ts';
import { checkSheetFor, DEFAULT_SHEET, regionsSampled, sheetFor } from '../../material/index.ts';
import { type BeautyOptions, cameraFor } from '../beauty.ts';
import { studioRig } from '../lighting.ts';
import { checkBeautyOptions, withHeroView } from '../options.ts';
import { shareAll } from '../shared.ts';
import { sheetTextures } from '../texture.ts';
import { newPrint } from './develop.ts';
import { newFilm } from './film.ts';
import { type RenderJob, renderThreads, stepsOf } from './parallel.ts';
import { makeSky, type Sky } from './sky.ts';
import { runAlone } from './steps.ts';
import { worldData } from './world.ts';

export interface PathOptions extends Omit<BeautyOptions, 'supersample'> {
  /** Samples per pixel (1–4096). Default 64. */
  readonly spp?: number;
  /** Bounces after the first hit (1–32). Default 6. */
  readonly maxDepth?: number;
  /** Run the à-trous denoise. Default true. */
  readonly denoise?: boolean;
  /** Seed salt: another value gives another (equally valid) noise pattern. Default 0. */
  readonly seed?: number;
  /** Replace the studio sun + sky (tests: a white furnace). */
  readonly sky?: Sky;
  /** Studio floor (bounce light + shadow catcher). Default: true, false for a water asset. */
  readonly floor?: boolean;
}

export interface PathRender {
  readonly width: number;
  readonly height: number;
  /** RGBA8, sRGB, opaque. */
  readonly rgba: Uint8Array;
  /** Asset coverage per pixel, 0–255. */
  readonly mask: Uint8Array;
  /** Linear radiance before tone mapping, 3 per pixel (after denoise when on). */
  readonly linear: Float32Array;
}

/**
 * The committed hero (`bun run shots`) and the critique pack's hero.png: one setting, so the
 * hashes a critique binds to match. 16 spp + denoise keeps the CI shots shard in budget
 * (measurements in scripts/shots.ts).
 */
export const HERO_PATH = { width: 960, height: 540, spp: 16 } as const;

const DEFAULT_2048 = { ...DEFAULT_SHEET, size: 2048 } as const;

function whole(name: string, v: number, lo: number, hi: number, fix: string): number {
  if (!(Number.isInteger(v) && v >= lo && v <= hi))
    throw new Ts23dError('T3D_RENDER_OPTIONS', {
      cause: `${name} ${v} is not a whole number in ${lo}…${hi}`,
      fix,
    });
  return v;
}

/** Everything a render needs before tracing: validated options, camera, world data, blank film. */
function setup(asset: CompiledAsset, opts: PathOptions): RenderJob {
  const o = withHeroView(asset.hero, opts);
  const v = checkBeautyOptions(o);
  const spp = whole('spp', o.spp ?? 64, 1, 4096, 'pass --spp 64 (16 drafts, 256 finals)');
  const maxDepth = whole('maxDepth', o.maxDepth ?? 6, 1, 32, 'use maxDepth: 6');
  const sheet: PaintedSheet = o.sheet ?? sheetFor(asset, DEFAULT_2048);
  checkSheetFor(sheet, asset);
  const cam = cameraFor(asset, o);
  const rig = studioRig(v.azDeg);
  // The raster rig's numbers are irradiance ÷ π (its pixel = albedo × light): × π for radiometry.
  const sunColor = rig.sunColor.map((c) => c * Math.PI) as typeof rig.sunColor;
  const sky = o.sky ?? makeSky({ sun: rig.sun, sunColor });
  const floor = o.floor ?? asset.medium !== 'water';
  const data = worldData(asset, cam, sheetTextures(sheet, regionsSampled(asset)), { sky, floor });
  return {
    data,
    cam,
    film: newFilm(v.width, v.height),
    print: newPrint(v.width, v.height, spp, o.denoise !== false),
    spp,
    params: { maxDepth, rrDepth: 3 },
    salt: o.seed ?? 0,
  };
}

/** The render's pixels, copied out of shared memory (which not every consumer of bytes accepts). */
const finished = ({ film, print }: RenderJob): PathRender => ({
  width: film.width,
  height: film.height,
  rgba: print.rgba.slice(),
  mask: film.mask.slice(),
  linear: print.linear.slice(),
});

/** Traced on this thread. */
function trace(asset: CompiledAsset, o: PathOptions): RenderJob {
  const job = setup(asset, o);
  runAlone(stepsOf(job));
  return job;
}

type Threaded = PathOptions & { readonly threads?: number };

/** Traced on `threads` workers. */
function traceThreaded(asset: CompiledAsset, o: Threaded): Promise<RenderJob> {
  const cores = typeof navigator === 'undefined' ? 1 : (navigator.hardwareConcurrency ?? 1);
  const threads = whole('threads', o.threads ?? Math.min(8, cores), 1, 256, 'use threads: 4');
  return renderThreads(threads, () => {
    const j = setup(asset, o);
    return { ...j, data: shareAll(j.data) };
  });
}

/** The picture alone: `encodePng` copies its pixels, so nothing else is copied out. */
const png = ({ film, print }: RenderJob): Uint8Array =>
  encodePng(film.width, film.height, print.rgba);

/** Path trace on this thread. */
export const renderPath = (asset: CompiledAsset, o: PathOptions = {}): PathRender =>
  finished(trace(asset, o));

/** Path trace on `threads` workers (default: the machine's cores, at most 8); same bytes. */
export const renderPathThreaded = async (
  asset: CompiledAsset,
  o: Threaded = {},
): Promise<PathRender> => finished(await traceThreaded(asset, o));

/** The path-traced hero as PNG bytes. */
export const pathHero = (asset: CompiledAsset, o: PathOptions = {}): Uint8Array =>
  png(trace(asset, o));

/** The path-traced hero as PNG bytes, traced on worker threads (the CLI's `--quality path`). */
export const pathHeroThreaded = async (
  asset: CompiledAsset,
  o: Threaded = {},
): Promise<Uint8Array> => png(await traceThreaded(asset, o));

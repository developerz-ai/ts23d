// The committed outputs as the site publishes them: which file each URL under `media/` is, the
// light card data, and each asset's facts. A build re-encodes the renders as WebP (media-encode.ts);
// the dev server serves the committed PNGs as they are. Used by the media plugin (the page's data
// and files) and the pages plugin (the static pages).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { encoder, LANES, pooled, type Size } from './media-encode.ts';
import { type Found, scan, scanNeural, unrendered } from './media-scan.ts';
import type {
  MediaEntry,
  MediaFacts,
  MediaImage,
  MediaNeural,
  MediaPicture,
} from './src/media-types.ts';

const HERO: Size = { width: 1600, height: 900 };
const CARD: Size = { width: 800, height: 450 };

/** A file's bytes, or null if it vanished since the scan (`bun run shots` rewrites out/ dirs). */
function tryRead(file: string): Uint8Array | null {
  try {
    return readFileSync(file);
  } catch {
    return null;
  }
}

export class Media {
  private found: Found[] = [];
  private records: Record<string, MediaNeural[]> = {};
  /** `tiger_1/hero.webp` → bytes, for a build whose machine has an image tool. */
  private readonly encoded = new Map<string, Uint8Array>();

  constructor(
    private readonly recipes: string,
    /** The site's root path, ending in `/`. */
    readonly base: string,
    /** Where encoded images are cached, or null to publish the PNGs (dev server). */
    private readonly cacheDir: string | null,
  ) {}

  async load(): Promise<void> {
    this.found = scan(this.recipes);
    this.records = scanNeural(this.recipes);
    if (this.cacheDir) await this.encode(this.cacheDir);
  }

  private async encode(cacheDir: string): Promise<void> {
    const { webp } = encoder(cacheDir);
    const jobs = this.found.flatMap((f) => {
      const job = (png: string, as: string, size: Size) => ({
        png: join(f.dir, `${png}.png`),
        as: `${f.entry.name}/${as}.webp`,
        size,
      });
      return [
        ...(f.hero ? [job('hero', 'hero', HERO), job('hero', 'card', CARD)] : []),
        ...Object.entries(f.facts.images).map(([image, size]) => job(image, image, size)),
      ];
    });
    await pooled(jobs, LANES, async ({ png, as, size }) => {
      const bytes = await webp(png, size);
      if (bytes) this.encoded.set(as, bytes);
    });
  }

  private url(f: Found, file: string): string {
    return `${this.base}media/${f.entry.name}/${file}`;
  }

  /** The WebP of `image` when there is one, else its PNG. */
  private shown(f: Found, image: string): string {
    const webp = this.encoded.has(`${f.entry.name}/${image}.webp`);
    return this.url(f, `${image}.${webp ? 'webp' : 'png'}`);
  }

  get entries(): MediaEntry[] {
    return this.found.map((f) => {
      const hero = f.hero ? this.shown(f, 'hero') : null;
      const card = this.encoded.has(`${f.entry.name}/card.webp`);
      return {
        ...f.entry,
        hero,
        card: card ? this.url(f, 'card.webp') : hero,
        facts: this.url(f, 'facts.json'),
      };
    });
  }

  /** Committed neural records per recipe folder, with the URL their files are published under. */
  get neural(): Record<string, MediaNeural[]> {
    const dir = (folder: string, key: string): string =>
      `${this.base}media/neural/${folder}/${key}/`;
    return Object.fromEntries(
      Object.entries(this.records).map(([folder, list]) => [
        folder,
        list.map((n) => ({ ...n, dir: dir(folder, n.key) })),
      ]),
    );
  }

  /** Recipe folders with no committed renders: the page asks the worker about these alone. */
  get unrendered(): string[] {
    return unrendered(this.recipes, this.found);
  }

  get manifests(): string[] {
    return this.found.map((f) => join(f.dir, 'manifest.json'));
  }

  factsOf(name: string): MediaFacts | null {
    const f = this.found.find((x) => x.entry.name === name);
    if (!f) return null;
    const images = Object.entries(f.facts.images).map(([image, size]): [string, MediaPicture] => [
      image,
      { src: this.shown(f, image), full: this.url(f, `${image}.png`), ...size },
    ]);
    return {
      ...f.facts,
      sounds: f.facts.sounds.map(({ file, ...s }) => ({
        ...s,
        url: file ? this.url(f, file) : null,
      })),
      images: Object.fromEntries(images) as Partial<Record<MediaImage, MediaPicture>>,
    };
  }

  /** Every published file: its path under the site root and how to read it. */
  *files(): Generator<readonly [path: string, read: () => Uint8Array | null]> {
    for (const [folder, list] of Object.entries(this.records))
      for (const n of list)
        for (const file of ['record.json', ...n.files])
          yield [
            `media/neural/${folder}/${n.key}/${file}`,
            () => tryRead(join(this.recipes, folder, 'neural', n.key, file)),
          ];
    for (const [as, bytes] of this.encoded) yield [`media/${as}`, () => bytes];
    for (const f of this.found) {
      const { name } = f.entry;
      yield [
        `media/${name}/facts.json`,
        () => new TextEncoder().encode(JSON.stringify(this.factsOf(name))),
      ];
      for (const file of f.files) {
        // The hero's PNG is published only when nothing could encode it; thumb.png is the CLI's.
        if (file === 'thumb.png') continue;
        if (file === 'hero.png' && this.encoded.has(`${name}/hero.webp`)) continue;
        yield [`media/${name}/${file}`, () => tryRead(join(f.dir, file))];
      }
    }
  }
  /** One published file's bytes, or null when nothing is published at `path`. */
  read(path: string): Uint8Array | null {
    for (const [at, read] of this.files()) if (at === path) return read();
    return null;
  }
}

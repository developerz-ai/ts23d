// One asset's page, live: fills the page's slots (the same HTML the static page was built with),
// then hands the asset to the viewer. The viewer and its panels (three.js) are a chunk of their own.
// Without WebGL the committed render stays, with one line saying why; the downloads still work,
// because compiling needs no WebGL.

import { manifest } from './compile.ts';
import { addCopyButtons } from './copy.ts';
import { announce, must } from './dom.ts';
import { renderDownloads } from './downloads.ts';
import { loadFacts } from './facts.ts';
import type { Item } from './item.ts';
import { startLod } from './lod-policy.ts';
import type { MediaNeural } from './media-types.ts';
import { assetSlots, lodTable, realSize } from './page/asset.ts';
import type { Html } from './page/html.ts';
import { metres } from './page/panels.ts';
import { pageTitle } from './page/titles.ts';
import type { SoundPanel } from './sound-panel.ts';
import { SourcePanel } from './source.ts';
import { subjectOf } from './subject.ts';
import { type View, viewKey } from './tier-toggle.ts';
import type { Viewer } from './viewer.ts';
import { endInMessage, hasWebGl, loadingParts, noWebGlLine } from './viewer-fallback.ts';

interface Live {
  readonly viewer: Viewer | null;
  readonly sounds: SoundPanel;
}

export class AssetPage {
  private readonly slots = new Map<string, string>();
  private readonly source: SourcePanel;
  private readonly poster: HTMLElement;
  private readonly webgl = hasWebGl(() => document.createElement('canvas'));
  /** The viewer (null without WebGL) and the sounds, once an asset needed them. */
  private viewer: Promise<Live> | null = null;
  private view: View<Item> | null = null;
  private items: readonly Item[] = [];
  /** The engine tab picked, kept from asset to asset. */
  private engine = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly neural: Readonly<Record<string, readonly MediaNeural[]>>,
    private readonly base: string,
  ) {
    this.source = new SourcePanel(must('[data-source]', root));
    this.poster = must('[data-viewer-poster]', root);
    must('[data-retry]', root).addEventListener('click', () => {
      if (this.view) void this.live(this.view);
    });
    root.addEventListener('change', ({ target }) => {
      if (target instanceof HTMLInputElement && target.name === 'engine')
        this.engine = target.value;
    });
  }

  /**
   * Show `view`; whatever was compiling for another asset is dropped. Resolves once the page has
   * its content, and so its height; the model may still be compiling.
   */
  open(view: View<Item>, items: readonly Item[]): Promise<void> {
    const { item } = view;
    [this.view, this.items] = [view, items];
    document.title = pageTitle(item);
    // The view this document was built for already holds its content; anything else is filled in.
    const built = this.root.dataset['filled'];
    delete this.root.dataset['filled'];
    const filled = built === viewKey(view) ? Promise.resolve() : this.fill(view);
    this.poster.hidden = false;
    must('[data-model-size-box]', this.root).hidden = true;
    addCopyButtons(this.root, announce);
    this.source.open(item.file);
    const subject = subjectOf(view, this.neural);
    renderDownloads(must('[data-downloads]', this.root), subject);
    if (!this.webgl) {
      must('[data-viewer]', this.root).classList.add('no-webgl');
      endInMessage(
        loadingParts(must('[data-loading]', this.root)),
        noWebGlLine(item.title, Boolean(item.media?.hero)),
      );
      if (item.media?.sounds || this.viewer) void this.live(view);
      return filled;
    }
    void this.live(view);
    return filled;
  }

  /** The visitor left for the gallery: stop the compile and the sounds. */
  close(): void {
    this.view = null;
    void this.viewer?.then(
      ({ viewer, sounds }) => {
        viewer?.abandon();
        sounds.stop();
      },
      () => undefined, // nothing to stop, and `live` reports it
    );
  }

  private fill(view: View<Item>): Promise<void> {
    const around = { base: this.base, items: this.items, neural: this.neural };
    const error = must('[data-facts-error]', this.root);
    error.hidden = true;
    this.put(assetSlots(view, null, around));
    return loadFacts(view.item).then(
      (facts) => {
        if (this.view !== view) return;
        if (facts) this.put(assetSlots(view, facts, around));
        else this.fromWorker(view);
      },
      (e: unknown) => {
        console.error(`ts23d: the facts of ${view.item.name} did not load`, e);
        if (this.view === view) error.hidden = false;
      },
    );
  }

  /** No committed outputs: the numbers come from compiling all three LODs in the worker. */
  private fromWorker(view: View<Item>): void {
    manifest(view.item.name, view.item.file).then(
      (m) => {
        if (this.view !== view) return;
        const numbers = { ...m, real: m.real ?? null };
        this.put({ lods: lodTable(numbers), real: realSize(numbers) });
      },
      (e: unknown) => console.error(`ts23d: no numbers for ${view.item.name}`, e),
    );
  }

  /** Write the slots whose content changed, keeping focus and the picked engine tab. */
  private put(slots: Readonly<Record<string, Html>>): void {
    const tier = document.activeElement?.matches('[data-tier]') ?? false;
    for (const [name, { text }] of Object.entries(slots)) {
      if (this.slots.get(name) === text) continue;
      this.slots.set(name, text);
      must(`[data-slot="${name}"]`, this.root).innerHTML = text;
    }
    if (tier) this.root.querySelector<HTMLElement>('[data-tier]:checked')?.focus();
    const engine = this.root.querySelector<HTMLInputElement>(
      `input[name="engine"][value="${this.engine || 'three'}"]`,
    );
    if (engine) engine.checked = true;
    addCopyButtons(this.root, announce);
  }

  private async live(view: View<Item>): Promise<void> {
    try {
      this.viewer ??= this.start();
      const { viewer, sounds } = await this.viewer;
      if (this.view !== view) return;
      sounds.render(view.item);
      if (!viewer) return;
      const subject = subjectOf(view, this.neural);
      await viewer.show(subject, startLod(subject));
    } catch (error) {
      this.viewer = null;
      console.error('ts23d: the viewer failed to start', error);
      if (!this.webgl) return; // the box already says why there is no viewer
      endInMessage(
        loadingParts(must('[data-loading]', this.root)),
        'The 3D viewer did not load. Downloads work without it.',
        true,
      );
    }
  }

  private async start(): Promise<Live> {
    const section = must('[data-sound-section]', this.root);
    if (!this.webgl) {
      const { SoundPanel } = await import('./sound-panel.ts');
      return { viewer: null, sounds: new SoundPanel(section, null) };
    }
    const [{ Viewer }, { SoundPanel }] = await Promise.all([
      import('./viewer.ts'),
      import('./sound-panel.ts'),
    ]);
    const viewer = new Viewer(must('[data-viewer]', this.root));
    viewer.onSize = ({ x, y, z }) => {
      // glTF frame: z = length (front), x = width, y = height.
      must('[data-model-size]', this.root).textContent = [z, x, y].map(metres).join(' × ');
      must('[data-model-size-box]', this.root).hidden = false;
    };
    viewer.onShown = (asset) => {
      if (asset.name === this.view?.item.name) this.poster.hidden = true;
    };
    let model: Parameters<NonNullable<Viewer['onModel']>>[0] = null;
    viewer.onModel = (m) => {
      model = m;
    };
    viewer.tools.liverySource = async (name) => {
      const item = this.items.find((i) => i.name === name);
      const from = item && ((await loadFacts(item)) ?? (await manifest(name, item.file)));
      return { paint: from?.paint ?? {}, variants: from?.variants ?? {} };
    };
    const sounds = new SoundPanel(section, {
      camera: viewer.stage.camera,
      model: () => model,
    });
    return { viewer, sounds };
  }
}

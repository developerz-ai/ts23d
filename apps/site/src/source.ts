// The source panel: the recipe's TypeScript, lightly highlighted. This text *is* the asset.
// Multi-file recipes get a file picker (entry first, then siblings and nested modules). Nothing
// loads until the panel is near the viewport.

import { highlight } from './highlight.ts';

export class SourcePanel {
  private readonly title: HTMLElement | null;
  private readonly picker: HTMLSelectElement | null;
  private readonly code: HTMLElement | null;
  /** The recipe entry asked for, and the one on show: they differ until the panel is seen. */
  private entry = '';
  private filled = '';
  private near = false;
  private token = 0;

  constructor(root: HTMLElement) {
    this.title = root.querySelector('[data-source-file]');
    this.picker = root.querySelector('[data-source-pick]');
    this.code = root.querySelector('pre code');
    // The listing scrolls, so keyboard users need to be able to focus it.
    this.code?.parentElement?.setAttribute('tabindex', '0');
    this.picker?.addEventListener('change', () => void this.show(this.picker?.value ?? this.entry));
    new IntersectionObserver(
      ([e]) => {
        this.near = e?.isIntersecting ?? false;
        void this.fill();
      },
      { rootMargin: '600px' },
    ).observe(root);
  }

  /** The recipe of the asset now on the page. */
  open(file: string): void {
    if (file !== this.entry) this.clear();
    this.entry = file;
    void this.fill();
  }

  /** Nothing of the last recipe stays: its listing, its files, an answer still on its way. */
  private clear(): void {
    this.token++;
    this.filled = '';
    if (this.title) this.title.textContent = '';
    if (this.code) this.code.textContent = '';
    if (this.picker) this.picker.hidden = true;
  }

  private async fill(): Promise<void> {
    if (!this.near || this.entry === this.filled) return;
    this.filled = this.entry;
    await this.show(this.entry);
  }

  private async show(file: string): Promise<void> {
    const ticket = ++this.token;
    const { entry } = this;
    if (this.title) this.title.textContent = `recipes/${file}`;
    try {
      const { filesOf, sourceOf } = await import('./recipes.ts');
      const text = await sourceOf(file);
      if (ticket !== this.token) return;
      if (this.code) this.code.innerHTML = highlight(text).text;
      this.pick(filesOf(entry), file);
    } catch (error) {
      if (ticket !== this.token) return;
      console.error(`ts23d: recipes/${file} did not load`, error);
      this.filled = '';
      if (this.code)
        this.code.textContent = `recipes/${file} did not load. Reload the page to try again.`;
    }
  }

  private pick(files: readonly string[], shown: string): void {
    if (!this.picker) return;
    this.picker.hidden = files.length < 2;
    this.picker.setAttribute('aria-label', `Recipe file (${files.length} files)`);
    this.picker.replaceChildren(...files.map((f) => new Option(f, f, false, f === shown)));
  }
}

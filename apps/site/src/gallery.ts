// The gallery on the home page: the cards are already in the page (page/card.ts, at build); this
// adds the search, the category chips, the tier switch on a card, and the empty state. The search
// lives in the URL, so a shared link, a refresh and the Back button keep it.

import { must } from './dom.ts';
import type { Item } from './item.ts';
import type { MediaNeural } from './media-types.ts';
import { cardLink } from './page/card.ts';
import { chipsHtml, gridHtml, tiersOf } from './page/grid.ts';
import type { Query } from './route.ts';
import { haystack, matches, resultLine } from './search.ts';
import { drawLiveCards } from './thumbnails.ts';
import { gridItems, type Tier } from './tier-toggle.ts';

interface Card {
  readonly li: HTMLElement;
  readonly hay: string;
  readonly category: string;
}

export class Gallery {
  private readonly grid: HTMLElement;
  private readonly chips: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly results: HTMLElement;
  private readonly nothing: HTMLElement;
  private cards: Card[] = [];
  private items: readonly Item[] = [];
  private query: Query = { text: '', category: null };

  constructor(
    root: HTMLElement,
    private readonly site: {
      readonly base: string;
      readonly neural: Readonly<Record<string, readonly MediaNeural[]>>;
    },
    /** Told every change the visitor makes, to keep the URL in step. */
    private readonly onQuery: (q: Query) => void,
  ) {
    this.grid = must('[data-grid]', root);
    this.chips = must('[data-chips]', root);
    this.input = must('input[type="search"]', root);
    this.results = must('[data-results]', root);
    this.nothing = must('[data-nothing]', root);
    this.input.addEventListener('input', () => this.ask({ ...this.query, text: this.input.value }));
    this.chips.addEventListener('click', (e) => {
      const chip = e.target instanceof Element ? e.target.closest('button') : null;
      if (chip) this.ask({ ...this.query, category: chip.dataset['category'] || null });
    });
    must('[data-clear]', root).addEventListener('click', () => {
      this.ask({ text: '', category: null });
      this.input.value = '';
      this.input.focus();
    });
    must<HTMLFormElement>('[data-find]', root).addEventListener('submit', (e) => {
      e.preventDefault();
      // Enter goes on to the first match, which Enter then opens.
      this.cards
        .find((c) => !c.li.hidden)
        ?.li.querySelector('a')
        ?.focus();
    });
    this.grid.addEventListener('change', (e) => this.switchTier(e.target));
  }

  /** The items behind the cards; a card the page does not have yet is added in its place. */
  fill(items: readonly Item[]): void {
    this.items = items;
    const names = gridItems(items).map((i) => i.name);
    const drawn = [...this.grid.children].map((li) => li.getAttribute('data-name'));
    if (names.join() !== drawn.join()) this.redraw(new Set(names));
    const tiers = tiersOf(items, this.site.neural);
    this.cards = [...this.grid.children].flatMap((li) => {
      const item = li instanceof HTMLElement ? this.named(li.dataset['name'] ?? '') : undefined;
      if (!item || !(li instanceof HTMLElement)) return [];
      const hybrid = tiers(item)?.hybrid;
      const hay = hybrid ? haystack(item, hybrid) : haystack(item);
      return [{ li, hay, category: item.category }];
    });
    drawLiveCards(this.grid, (name) => this.named(name));
    this.apply();
  }

  /**
   * Make the cards `names`: the ones no longer listed go (a hybrid whose CPU asset turned up), the
   * missing ones are put around the others, which stay as they are (one may have the focus).
   */
  private redraw(names: ReadonlySet<string>): void {
    for (const li of [...this.grid.children])
      if (!names.has(li.getAttribute('data-name') ?? '')) li.remove();
    const { base, neural } = this.site;
    const drawn = document.createElement('template');
    drawn.innerHTML = gridHtml(base, this.items, neural).text;
    let after: Element | null = null;
    for (const li of [...drawn.content.children]) {
      const name = li.getAttribute('data-name');
      const here: Element | null = this.grid.querySelector(`:scope > [data-name="${name}"]`);
      if (!here) this.grid.insertBefore(li, after ? after.nextSibling : this.grid.firstChild);
      after = here ?? li;
    }
    this.chips.innerHTML = chipsHtml(this.items, this.query).text;
  }

  /** Show what the URL asks for. */
  show(q: Query): void {
    this.query = q;
    this.input.value = q.text;
    this.apply();
  }

  /** Focus an asset's card without moving the page (the visitor came back from it). */
  focus(name: string): void {
    const li = this.cards.find((c) => c.li.dataset['name'] === name)?.li;
    li?.querySelector('a')?.focus({ preventScroll: true });
  }

  private named(name: string): Item | undefined {
    return this.items.find((i) => i.name === name);
  }

  private ask(q: Query): void {
    this.query = q;
    this.apply();
    this.onQuery(q);
  }

  private apply(): void {
    let shown = 0;
    for (const c of this.cards) {
      const on = matches(c.hay, c.category, this.query);
      c.li.hidden = !on;
      if (on) shown++;
    }
    for (const chip of this.chips.querySelectorAll('button'))
      chip.setAttribute(
        'aria-pressed',
        String((chip.dataset['category'] ?? '') === (this.query.category ?? '')),
      );
    const line = resultLine(shown, this.cards.length, this.query);
    if (this.results.textContent !== line) this.results.textContent = line;
    this.nothing.hidden = shown > 0;
  }

  /** The switch swaps the whole card link (render, numbers, credit, address) to the other tier. */
  private switchTier(target: EventTarget | null): void {
    if (!(target instanceof HTMLInputElement) || target.dataset['tier'] === undefined) return;
    const li = target.closest('li');
    const item = this.named(li?.dataset['name'] ?? '');
    if (!li || !item) return;
    const tier: Tier = target.value === 'cpu' ? 'cpu' : 'models';
    const tiers = tiersOf(this.items, this.site.neural)(item);
    const link = li.querySelector('a.card');
    if (link) link.outerHTML = cardLink(this.site.base, item, tiers, tier).text;
  }
}

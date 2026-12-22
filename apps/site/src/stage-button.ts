// The button that turns the home page's still render into the live stage. Nothing 3D is touched
// before the first press (even asking for a WebGL context costs a visitor who only browses tens of
// milliseconds); then three.js and the compile worker load, and it pauses and resumes the motion.

import { must } from './dom.ts';
import type { Item } from './item.ts';
import { featured, leadLabel } from './page/lead.ts';
import type { Showcase, StageState } from './showcase.ts';
import { hasWebGl } from './viewer-fallback.ts';

const LABELS: Readonly<Record<StageState, string>> = {
  loading: 'Loading 3D…',
  playing: 'Pause',
  paused: 'Resume',
  failed: '3D is not available here',
};

/** What a press does: the first starts the stage, the next ones pause and resume it. */
export function stagePress(parts: {
  readonly webGl: () => boolean;
  /** Load the stage and put it on the page; rejects when either fails. */
  readonly start: () => Promise<Pick<Showcase, 'toggle'>>;
  readonly say: (state: StageState) => void;
}): () => Promise<void> {
  let stage: Pick<Showcase, 'toggle'> | null = null;
  return async () => {
    if (stage) return stage.toggle();
    if (!parts.webGl()) return parts.say('failed');
    parts.say('loading');
    try {
      stage = await parts.start();
    } catch (error) {
      // A lost chunk, or a renderer refused the context the probe was given.
      console.error('ts23d: the live stage failed to start', error);
      parts.say('failed');
    }
  };
}

export function startStage(home: HTMLElement, items: readonly Item[], base: string): void {
  const button = must<HTMLButtonElement>('[data-live]', home);
  const label = must('[data-slot="lead-label"]', home);
  const root = must('[data-showcase]', home);
  const say = (state: StageState): void => {
    button.textContent = LABELS[state];
    button.disabled = state === 'loading' || state === 'failed';
  };
  const press = stagePress({
    webGl: () => hasWebGl(() => document.createElement('canvas')),
    start: async () => {
      const { Showcase } = await import('./showcase.ts');
      return new Showcase(
        root,
        featured(items),
        (item, lod) => {
          label.innerHTML = leadLabel(base, item, lod).text;
        },
        say,
      );
    },
    say,
  });
  button.hidden = false;
  button.addEventListener('click', () => void press());
}

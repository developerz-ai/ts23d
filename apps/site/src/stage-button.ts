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

export function startStage(home: HTMLElement, items: readonly Item[], base: string): void {
  const button = must<HTMLButtonElement>('[data-live]', home);
  const label = must('[data-slot="lead-label"]', home);
  const root = must('[data-showcase]', home);
  let stage: Showcase | null = null;
  const say = (state: StageState): void => {
    button.textContent = LABELS[state];
    button.disabled = state === 'loading' || state === 'failed';
  };
  button.hidden = false;
  button.addEventListener('click', () => {
    if (stage) return stage.toggle();
    if (!hasWebGl(() => document.createElement('canvas'))) return say('failed');
    say('loading');
    import('./showcase.ts').then(
      ({ Showcase }) => {
        stage = new Showcase(
          root,
          featured(items),
          (item, lod) => {
            label.innerHTML = leadLabel(base, item, lod).text;
          },
          say,
        );
      },
      (error: unknown) => {
        console.error('ts23d: the live stage failed to load', error);
        say('failed');
      },
    );
  });
}

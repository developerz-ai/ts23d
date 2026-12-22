// The "CPU tier / Model tier" control: native radios, so keyboard and screen readers work as is.
// Whoever shows it listens for `change` on `[data-tier]`.

import type { Tier } from '../tier-toggle.ts';
import { type Html, html } from './html.ts';

const LABELS: Readonly<Record<Tier, string>> = { cpu: 'CPU tier', models: 'Model tier' };

export const tierSwitch = (label: string, group: string, tier: Tier): Html =>
  html`<fieldset class="segmented tier-switch"><legend class="visually-hidden">${label}</legend>${(
    ['cpu', 'models'] as const
  ).map(
    (t) =>
      html`<label><input type="radio" name="${group}" value="${t}" data-tier${t === tier && html` checked`} /><span>${LABELS[t]}</span></label>`,
  )}</fieldset>`;

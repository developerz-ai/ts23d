// The asset page's evidence panels as HTML: measures (published spec against the compiled model),
// sources, the committed renders and the quality critique with the art metrics behind it. An empty
// result hides its panel (`.panel:has([data-slot]:empty)`).

import type { Item } from '../item.ts';
import {
  MEDIA_IMAGES,
  type MediaCritique,
  type MediaFacts,
  type MediaImage,
  type MediaPicture,
} from '../media-types.ts';
import { EMPTY, external, type Html, html } from './html.ts';

const host = (href: string): string => new URL(href).hostname.replace(/^www\./, '');
export const metres = (n: number): string => `${n < 10 ? n.toFixed(2) : n.toFixed(1)} m`;
const percent = (f: number): string => `${(f * 100).toFixed(f < 0.1 ? 1 : 0)}%`;

/** `+1.4%`; a difference that rounds to nothing has no sign. */
export function delta(spec: number, measured: number): string {
  const d = (((measured - spec) / spec) * 100).toFixed(1);
  return Number(d) === 0 ? '0.0%' : `${Number(d) > 0 ? '+' : ''}${d}%`;
}

/** Within the gate's 2 %; 1.02 against 1 is, although their difference comes out a hair larger. */
export const within = (spec: number, measured: number): boolean =>
  Math.abs(measured - spec) / spec <= 0.02 + 1e-9;

/** Length of the web address `s` starts with: a `)` belongs to it only with its `(`
 *  (`/wiki/Jupiter_(locomotive)`), punctuation at its end does not. */
function addressLength(s: string): number {
  let [depth, end, paired] = [0, 0, 0];
  for (; end < s.length && !/\s/.test(s[end] ?? ''); end++) {
    if (s[end] === '(') depth++;
    else if (s[end] === ')') {
      if (depth-- === 0) break;
      paired = end + 1;
    }
  }
  while (end > paired && /[(.,;:]/.test(s[end - 1] ?? '')) end--;
  return end;
}

/** Every web address in `text` becomes a link named by its host; the rest stays text. */
export function linked(text: string): Html {
  const parts: (string | Html)[] = [];
  let from = 0;
  for (const { index } of text.matchAll(/https?:\/\//g)) {
    if (index < from) continue;
    const href = text.slice(index, index + addressLength(text.slice(index)));
    if (!URL.canParse(href)) continue;
    parts.push(text.slice(from, index), external(href, host(href)));
    from = index + href.length;
  }
  return html`${[...parts, text.slice(from)]}`;
}

export function measuresHtml(f: MediaFacts): Html {
  if (!f.measures.length) return EMPTY;
  // The table may scroll sideways on a phone, so the keyboard must be able to reach it.
  return html`<div class="table-scroll" role="region" aria-label="Measures" tabindex="0"><table class="measures"><caption>The published figure against the compiled model</caption><thead><tr>${[
    'Measure',
    'Spec',
    'Model',
    'Δ',
    'Source',
  ].map((h) => html`<th scope="col">${h}</th>`)}</tr></thead><tbody>${f.measures.map(
    (x) =>
      html`<tr><th scope="row">${x.label}</th><td>${metres(x.spec)}</td><td>${
        x.measured === null ? '–' : metres(x.measured)
      }</td><td${x.measured !== null && within(x.spec, x.measured) && html` class="ok"`}>${
        x.measured === null ? '–' : delta(x.spec, x.measured)
      }</td><td>${linked(x.source ?? '')}</td></tr>`,
  )}</tbody></table></div>`;
}

export const sourcesHtml = (f: MediaFacts): Html =>
  f.sources.length
    ? html`<ul class="sources">${f.sources.map((s) => html`<li>${linked(s)}</li>`)}</ul>`
    : EMPTY;

const CAPTIONS: Readonly<Record<MediaImage, string>> = {
  sheet: 'Contact sheet: orthographic views and the far LOD',
  blueprint: 'Blueprint: dimensioned views on a metre grid',
  icon: 'Command-card icon',
  portrait: 'Unit portrait',
  rts: 'At strategy-game camera distance',
};

const picture = (kind: MediaImage, p: MediaPicture, title: string): Html =>
  html`<figure class="render render-${kind}"><a href="${p.full}" target="_blank" rel="noopener"><img src="${p.src}" width="${p.width}" height="${p.height}" alt="${CAPTIONS[kind]}, ${title}" loading="lazy" decoding="async" /></a><figcaption>${CAPTIONS[kind]}</figcaption></figure>`;

export function rendersHtml(item: Item, f: MediaFacts): Html {
  const all = MEDIA_IMAGES.flatMap((k) => {
    const p = f.images[k];
    return p ? [picture(k, p, item.title)] : [];
  });
  return all.length ? html`${all}` : EMPTY;
}

const scores = (c: MediaCritique): Html =>
  html`<p class="overall"><strong>${c.overall.toFixed(1)}</strong> / 10 overall · reviewed by ${c.reviewer}</p><ul class="scores">${Object.entries(
    c.scores,
  ).map(
    ([k, v]) =>
      html`<li><div class="score-row"><span>${k}</span><meter min="0" max="10" low="5" high="7" optimum="10" value="${v.score}" aria-label="${k} ${v.score} of 10"></meter><span class="score-v">${v.score}</span></div>${
        v.reason && html`<details><summary>why</summary><p>${v.reason}</p></details>`
      }</li>`,
  )}</ul>`;

type Metric = readonly [name: string, value: string, ok?: boolean];

function metrics(item: Item, f: MediaFacts): Metric[] {
  const c = f.critique;
  const [l0, l1, l2] = item.media?.triangles ?? [];
  return [
    ...(c?.silhouette ?? []).map(
      (s): Metric => [`silhouette IoU · ${s.view}`, s.iou.toFixed(3), s.iou >= 0.85],
    ),
    ...(c?.rest
      ? [
          [
            'rest share',
            `${percent(c.rest.share)} (min ${percent(c.rest.min)})`,
            c.rest.share >= c.rest.min,
          ] satisfies Metric,
        ]
      : []),
    ...(c?.shape ? [['shape language', c.shape] satisfies Metric] : []),
    ...(c?.focal.length
      ? [
          [
            'focal parts',
            c.focal.map((p) => `${p.part} ${percent(p.share)}`).join(' · '),
          ] satisfies Metric,
        ]
      : []),
    ...(l0 && l1 && l2
      ? [['LOD1 / LOD2 of LOD0', `${percent(l1 / l0)} / ${percent(l2 / l0)}`] satisfies Metric]
      : []),
    ...f.weather.map(
      (w): Metric => [
        `weather · ${w.effect}`,
        `${w.actual.toFixed(3)} (target ${w.target.toFixed(3)}, ${w.area.toFixed(1)} m²)`,
      ],
    ),
    ...(f.joints ? [['checked joints', String(f.joints)] satisfies Metric] : []),
  ];
}

export function qualityHtml(item: Item, f: MediaFacts): Html {
  const rows = metrics(item, f);
  if (!f.critique && !rows.length) return EMPTY;
  return html`${f.critique && scores(f.critique)}${
    rows.length > 0 &&
    html`<dl class="metrics">${rows.map(
      ([k, v, ok]) =>
        html`<dt>${k}</dt><dd${ok !== undefined && html` class="${ok ? 'ok' : 'warn'}"`}>${v}</dd>`,
    )}</dl>`
  }`;
}

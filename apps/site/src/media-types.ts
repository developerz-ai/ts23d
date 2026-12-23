// The committed media of one asset (`recipes/<folder>/out/<asset>/`), as the media plugin exposes
// it to the page. `MediaEntry` is the light part bundled with the page (cards, badges, LOD
// policy); `MediaFacts` is the rest, fetched per asset page from `media/<name>/facts.json`.
// Types only; shared with the plugin.

export interface MediaMeasure {
  readonly label: string;
  readonly spec: number;
  readonly measured: number | null;
  readonly source?: string;
}

export interface MediaEntry {
  /** Asset name, e.g. `t34_1941`. */
  readonly name: string;
  /** Folder under recipes/, e.g. `t34` (one folder may export several assets). */
  readonly folder: string;
  readonly kind: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly triangles: readonly number[];
  readonly drawCalls: readonly number[];
  readonly emitters: number;
  readonly sockets: number;
  readonly real: {
    readonly length: number;
    readonly width: number;
    readonly height: number;
  } | null;
  /** QA verdict from the committed build; null when the manifest predates QA. */
  readonly qa: { readonly pass: boolean; readonly findings: number } | null;
  /** The critique's overall score (0–10), null when nobody judged the images beside it. */
  readonly score: number | null;
  /** Counts the card and the badges show without loading the facts. */
  readonly sounds: number;
  readonly liveries: number;
  /** Data attributions the licence asks to show (e.g. OpenStreetMap, ODbL), from the sources. */
  readonly data: readonly string[];
  /**
   * The beauty render (1600×900) and its card-sized copy (800×450). Where nothing encoded them (the
   * dev server, a machine with no image tool) both are the committed PNG. Null if absent.
   */
  readonly hero: string | null;
  readonly card: string | null;
  /** URL of this asset's `MediaFacts`. */
  readonly facts: string;
}

export interface MediaSound {
  readonly node: string;
  readonly clip: string;
  readonly trigger: string;
  readonly loop: boolean;
  readonly seconds: number;
  /** URL of `<clip>.wav`, null when the file is not committed. */
  readonly url: string | null;
}

export interface CritiqueScore {
  readonly score: number;
  readonly reason: string;
}

/** `critique.json`: the agent's rubric scores plus the measured art metrics behind them. */
export interface MediaCritique {
  readonly reviewer: string;
  readonly overall: number;
  readonly scores: Readonly<Record<string, CritiqueScore>>;
  readonly silhouette: readonly { readonly view: string; readonly iou: number }[];
  readonly focal: readonly { readonly part: string; readonly share: number }[];
  /** Rest share of the silhouette (calm areas) and its declared minimum. */
  readonly rest: { readonly share: number; readonly min: number } | null;
  readonly shape: string | null;
}

export interface MediaWeather {
  readonly effect: string;
  readonly target: number;
  readonly actual: number;
  readonly area: number;
}

export interface MediaFacts {
  readonly measures: readonly MediaMeasure[];
  readonly sources: readonly string[];
  readonly paint: Readonly<Record<string, string>>;
  readonly variants: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly sounds: readonly MediaSound[];
  readonly weather: readonly MediaWeather[];
  readonly joints: number;
  /** Baked clips of the GLB, in file order. */
  readonly clips: readonly MediaClip[];
  /** The pivots that move: nodes an engine can drive itself. */
  readonly pivots: readonly { readonly name: string; readonly motion: string }[];
  readonly critique: MediaCritique | null;
  /** Committed images beside the hero: contact sheet, blueprint, RTS icon / portrait / shot. */
  readonly images: Readonly<Partial<Record<MediaImage, MediaPicture>>>;
}

export interface MediaClip {
  readonly name: string;
  readonly loop: boolean;
}

export interface MediaPicture {
  /** What the page shows (a WebP when the build could encode one). */
  readonly src: string;
  /** The committed PNG, full size. */
  readonly full: string;
  readonly width: number;
  readonly height: number;
}

export type MediaImage = 'sheet' | 'blueprint' | 'icon' | 'portrait' | 'rts';
export const MEDIA_IMAGES: readonly MediaImage[] = [
  'sheet',
  'blueprint',
  'icon',
  'portrait',
  'rts',
];

/** One committed model output behind a model tier: `recipes/<folder>/neural/<key>/record.json`. */
export interface MediaNeural {
  readonly key: string;
  /** The neural task: `mesh`, `image`, `texture`, … */
  readonly task: string;
  /** Model id as the record names it, e.g. `pixal3d`. */
  readonly model: string;
  /** The record's licence text, e.g. `MIT (model card …)`. */
  readonly licence: string;
  /** What ran the model, e.g. `http:…` or `script:…`. */
  readonly adapter: string;
  /** Committed output files of the key directory (beside record.json); local outputs are not listed. */
  readonly files: readonly string[];
  /** Bytes of those files: what a model-tier view fetches for this record. */
  readonly bytes: number;
  /** The service's terms page when the record names one (hosted services), else ''. */
  readonly terms: string;
  /** The tool behind a tool task (Blender steps, groom): name, version and its own licence. */
  readonly tool: {
    readonly name: string;
    readonly version: string;
    readonly licence: string;
  } | null;
  /** The Blender step ops in run order, from the record's committed report ([] for a model). */
  readonly steps: readonly string[];
  /** URL of the published key directory, ending in `/` (empty in the scan, filled by the plugin). */
  readonly dir: string;
}

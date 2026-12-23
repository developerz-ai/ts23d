// Slits in one depth view: a narrow band of pixels that drops far deeper than the surface on BOTH
// sides of it — the dark line of a door that stops short of its header, a panel that misses its
// frame, a seam you see light through. Scanned along rows and columns; sliding-window minima keep
// it linear in pixels. Each connected run with the same pair of rim parts becomes one Slit.

import { type DepthView, pixelToWorld } from './depth-views.ts';
import type { Rect } from './slit-regions.ts';

export interface SlitOptions {
  /** Widest opening still called a slit, metres. */
  readonly maxWidth: number;
  /** Narrowest opening reported, metres (hairline seams below this are fine). */
  readonly minWidth: number;
  /** The floor must sit at least this far behind both rims, metres. */
  readonly minDepth: number;
  /** Shortest slit reported, metres. */
  readonly minLength: number;
  /** Each rim must be solid surface this far out from the slit, metres: a crack between two
   *  panels counts, the space beside a rod, a ladder rung or a leaf card does not. */
  readonly rimSpan: number;
  /** Rims further apart in depth than this are two layers overlapping in view, not a crack
   *  between neighbours, metres. */
  readonly maxStep: number;
}

export interface Slit {
  /** Part indices on the two rims (sorted). */
  readonly rims: readonly [number, number];
  /** Part index at the bottom of the slit, −1 when you see straight through the asset. */
  readonly floor: number;
  /** Opening across the slit, metres (median over its pixels). */
  readonly width: number;
  /** Along the slit, metres. */
  readonly length: number;
  /** How far behind the nearer rim the floor lies, metres (Infinity = see-through). */
  readonly depth: number;
  /** How far one rim stands proud of the other, metres (median): 0 = flush panels. */
  readonly step: number;
  /** World centre of the opening, at rim depth. */
  readonly at: readonly [number, number, number];
  /** Pixel indices in the view, for overlays. */
  readonly pixels: readonly number[];
}

/** Columns read at once: a cache line of depths, where one at a time would load a line a pixel. */
const BATCH = 16;

/** Reused per view: a line's least depth from each block's start (`head`) and to its end
 *  (`tail`). */
interface Scratch {
  readonly head: Float32Array;
  readonly tail: Float32Array;
}

/** Running minima of the line in blocks of k (van Herk): the least of any k neighbours is then
 *  the lesser of the `tail` where they start and the `head` where they end. False when nothing on
 *  the line stands `drop` in front of anything else: no slit crosses it. */
function blockMinima(
  line: Float32Array,
  { head, tail }: Scratch,
  n: number,
  k: number,
  drop: number,
): boolean {
  let lo = Infinity;
  let hi = -Infinity;
  for (let from = 0; from < n; from += k) {
    const to = Math.min(n, from + k);
    let least = Infinity;
    for (let i = from; i < to; i++) {
      const x = line[i] ?? Infinity;
      if (x < least) least = x;
      if (x > hi) hi = x;
      head[i] = least;
    }
    if (least < lo) lo = least;
  }
  if (lo === Infinity || lo > hi - drop) return false;
  for (let from = 0; from < n; from += k) {
    let least = Infinity;
    for (let i = Math.min(n, from + k) - 1; i >= from; i--) {
      const x = line[i] ?? Infinity;
      if (x < least) least = x;
      tail[i] = least;
    }
  }
  return true;
}

interface Hit {
  width: number;
  rimA: number;
  rimB: number;
  rimDepth: number;
  step: number;
}

/** `span` pixels from `from` outward (step ±1) all stay at least minDepth above the floor. */
function solidRim(
  line: Float32Array,
  from: number,
  step: 1 | -1,
  need: number,
  span: number,
): boolean {
  for (let j = 0; j < span; j++) {
    const d = line[from + j * step];
    if (d === undefined || d > need) return false;
  }
  return true;
}

/** Scan one line of depths (row or column: pixels start + i·stride); record slit pixels into
 *  `hits`. */
function scanLine(
  view: DepthView,
  line: Float32Array,
  start: number,
  stride: number,
  n: number,
  k: number,
  o: SlitOptions,
  s: Scratch,
  hits: Map<number, Hit>,
): void {
  const { part, px } = view;
  const span = Math.max(1, Math.round(o.rimSpan / px));
  const { head, tail } = s;
  if (!blockMinima(line, s, n, k, o.minDepth)) return;
  // The ends of the line have open air on one side: no slit pixel there.
  for (let i = 1; i < n - 1; i++) {
    const d = line[i] ?? Infinity;
    // A see-through pixel (Infinity) needs finite rims; Infinity − x would accept empty ones.
    const need = d === Infinity ? Number.MAX_VALUE : d - o.minDepth;
    // Is there surface within k pixels before i, and after it? At the end of the line this may say
    // yes too often (a block that starts before i): the rims are found and measured below.
    if ((head[i - 1] ?? Infinity) > need && (tail[i - k] ?? Infinity) > need) continue;
    if ((tail[i + 1] ?? Infinity) > need && (head[Math.min(n - 1, i + k)] ?? Infinity) > need)
      continue;
    let l = i - 1;
    while (l >= 0 && (line[l] ?? Infinity) > need) l--;
    let r = i + 1;
    while (r < n && (line[r] ?? Infinity) > need) r++;
    const width = (r - l - 1) * px;
    if (width < o.minWidth || width > o.maxWidth) continue;
    const dl = line[l] ?? 0;
    const dr = line[r] ?? 0;
    if (Math.abs(dl - dr) > o.maxStep) continue;
    if (!solidRim(line, l, -1, need, span) || !solidRim(line, r, 1, need, span)) continue;
    const at = start + i * stride;
    const prev = hits.get(at);
    if (prev && prev.width <= width) continue; // keep the narrower reading (across, not along)
    const a = part[start + l * stride] ?? -1;
    const b = part[start + r * stride] ?? -1;
    hits.set(at, {
      width,
      rimA: Math.min(a, b),
      rimB: Math.max(a, b),
      rimDepth: Math.max(dl, dr),
      step: Math.abs(dl - dr),
    });
  }
}

/** Reads the rows and columns of one region of the view into `hits`. */
function scanRegion(
  view: DepthView,
  { x0, y0, x1, y1 }: Rect,
  o: SlitOptions,
  hits: Map<number, Hit>,
): void {
  const { width, depth, px } = view;
  const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
  const k = Math.max(1, Math.ceil(o.maxWidth / px));
  const n = Math.max(w, h);
  const scratch: Scratch = { head: new Float32Array(n), tail: new Float32Array(n) };
  for (let y = y0; y <= y1; y++) {
    const from = y * width + x0;
    scanLine(view, depth.subarray(from, from + w), from, 1, w, k, o, scratch, hits);
  }
  const columns = Array.from({ length: BATCH }, () => new Float32Array(h));
  for (let from = 0; from < w; from += BATCH) {
    const batch = columns.slice(0, w - from);
    for (let y = 0; y < h; y++)
      for (let j = 0; j < batch.length; j++) {
        const column = batch[j];
        if (column) column[y] = depth[(y0 + y) * width + x0 + from + j] ?? Infinity;
      }
    batch.forEach((line, j) => {
      scanLine(view, line, y0 * width + x0 + from + j, width, h, k, o, scratch, hits);
    });
  }
}

/** The slits of a view, or of the `regions` of it that were drawn. */
export function findSlits(view: DepthView, o: SlitOptions, regions?: readonly Rect[]): Slit[] {
  const { width: w, height: h, depth, part, px } = view;
  const hits = new Map<number, Hit>();
  for (const r of regions ?? [{ x0: 0, y0: 0, x1: w - 1, y1: h - 1 }]) scanRegion(view, r, o, hits);
  // Connected runs (4-neighbour) sharing a rim pair; visit pixels in index order (deterministic).
  const seen = new Set<number>();
  const out: Slit[] = [];
  for (const start of [...hits.keys()].sort((a, b) => a - b)) {
    const s = hits.get(start);
    if (!s || seen.has(start)) continue;
    const run: number[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length > 0) {
      const p = stack.pop() ?? 0;
      run.push(p);
      const x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        const t = hits.get(q);
        if (q < 0 || q >= w * h || !t || seen.has(q) || t.rimA !== s.rimA || t.rimB !== s.rimB)
          continue;
        seen.add(q);
        stack.push(q);
      }
    }
    const widths = run.map((p) => hits.get(p)?.width ?? 0).sort((a, b) => a - b);
    const width = widths[widths.length >> 1] ?? 0;
    const steps = run.map((p) => hits.get(p)?.step ?? 0).sort((a, b) => a - b);
    const length = (run.length * px * px) / Math.max(width, px);
    if (length < o.minLength) continue;
    run.sort((a, b) => a - b);
    const mid = run[run.length >> 1] ?? 0;
    const rimDepth = hits.get(mid)?.rimDepth ?? 0;
    const floorDepth = depth[mid] ?? Infinity;
    out.push({
      rims: [s.rimA, s.rimB],
      floor: part[mid] ?? -1,
      width,
      length,
      step: steps[steps.length >> 1] ?? 0,
      depth: floorDepth - rimDepth,
      at: pixelToWorld(view, mid % w, Math.floor(mid / w), rimDepth),
      pixels: run,
    });
  }
  return out;
}

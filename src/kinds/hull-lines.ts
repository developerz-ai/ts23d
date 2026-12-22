// A hull's lines plan as functions, no mesh: deck-edge plan (half-breadth), sheer (deck-edge
// height), keel/stem/counter profile and the section shape at any station. Waterline at z = 0,
// bow toward +X, x = 0 amidships. Sections are superellipse quarters (n = 2 round bilge, 4 hard
// bilge), going V toward the ends; the stem is where the keel line rises to meet the sheer.

import { dmath, Ts23dError, type Vec3 } from '../core/index.ts';

export interface HullColors {
  /** Above the boot-top. */
  readonly topsides: Vec3;
  /** Below the waterline (antifouling). */
  readonly bottom: Vec3;
  /** The boot-top band at the waterline. Default near-black. */
  readonly boot?: Vec3;
  readonly deck: Vec3;
  /** Inside of the bulwarks and the cap rail. Default = topsides. */
  readonly bulwark?: Vec3;
}

export interface HullOptions {
  /** Length overall at the deck, metres. */
  readonly length: number;
  /** Maximum beam at the deck edge. */
  readonly beam: number;
  /** Keel below the waterline. */
  readonly draft: number;
  /** Deck edge above the waterline amidships (lowest point of the sheer). */
  readonly freeboard: number;
  /** Sheer rise of the deck edge at [bow, stern] above amidships. Default [0.035, 0.012]·L. */
  readonly sheer?: readonly [number, number];
  /** 'round' (cruiser / tug) or 'transom' (flat stern). Default 'round'. */
  readonly stern?: 'round' | 'transom';
  /** Transom half-width as a share of the half-beam. Default 0.75. */
  readonly transomWidth?: number;
  /** Bilge: section superellipse exponent, 1.5 (soft V) … 5 (barge). Default 3. */
  readonly fullness?: number;
  /** Plan entrance exponent at the bow: 1.4 sharp … 3 bluff. Default 2. */
  readonly entrance?: number;
  /** Deck-edge breadth over waterline breadth − 1. Default 0.06. */
  readonly flare?: number;
  /** Bottom deadrise, degrees, 0–45; the rise over the half-beam must stay under the hull depth. Default 5. */
  readonly deadriseDeg?: number;
  /** Bulwark height above the deck, metres; 0 = none. Default 0. */
  readonly bulwark?: number;
  /** Deck camber at the centreline, metres, 0 … beam / 4. Default beam / 50. */
  readonly camber?: number;
  /** Height of the boot-top band above the waterline, above 0 and below the freeboard.
   *  Default 0.3, or half the freeboard on a low hull. */
  readonly bootTop?: number;
  readonly colors: HullColors;
  /** A rubbing strake / fender along each side just below the sheer (LOD0/1). */
  readonly fender?: { readonly color: Vec3; readonly radius?: number };
  /** Waterline amidships. Default [0, 0, 0]. */
  readonly at?: Vec3;
}

export interface HullLines {
  readonly L: number;
  /** Deck-edge half-breadth at x (outer hull). */
  readonly halfBreadth: (x: number) => number;
  /** Deck-edge height at x (sheer line), relative to the waterline. */
  readonly deck: (x: number) => number;
  /** Keel / stem / counter height at x. */
  readonly keel: (x: number) => number;
  /** Section point at x for θ ∈ [0, π/2] (0 = keel, π/2 = deck edge), starboard (y ≥ 0). */
  readonly section: (x: number, theta: number) => [number, number];
}

const bad = (cause: string, fix: string): Ts23dError =>
  new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });

/** Boot-top height above the waterline: the option, else 0.3 m or half a low freeboard. */
export const bootTop = (o: HullOptions): number => o.bootTop ?? Math.min(0.3, o.freeboard / 2);

/** Height of the counter: where the keel line ends at the stern, above the waterline. */
const counterTop = (o: HullOptions): number =>
  ((o.stern ?? 'round') === 'round' ? 0.35 : 0.15) * o.freeboard;

export function validateHull(o: HullOptions): void {
  const dims = [o.length, o.beam, o.draft, o.freeboard];
  if (!dims.every((v) => v > 0 && Number.isFinite(v)))
    throw bad(
      `hull length/beam/draft/freeboard = ${dims.join(' / ')}`,
      'give all four in metres, > 0 (a harbour tug: 30 / 9 / 4 / 1.2)',
    );
  if (o.beam > o.length * 0.8)
    throw bad(
      `hull beam ${o.beam} is over 0.8 × length ${o.length}`,
      'check the numbers: length/beam is 2.5–4 for tugs, 6–9 for ships',
    );
  const n = o.fullness ?? 3;
  if (!(n >= 1.2 && n <= 8)) throw bad(`hull fullness is ${n}`, 'use 1.5 (soft V) … 5 (barge)');
  const tw = o.transomWidth ?? 0.75;
  if (!(tw > 0 && tw <= 1))
    throw bad(`hull transomWidth is ${tw}`, 'use a share 0.3–1 of the half-beam');
  const boot = bootTop(o);
  if (!(boot > 0 && boot < o.freeboard))
    throw bad(
      `hull bootTop is ${boot} with freeboard ${o.freeboard}`,
      'the boot-top band sits above the waterline and below the deck edge: 0 < bootTop < freeboard',
    );
  const stern = o.stern ?? 'round';
  if (stern !== 'round' && stern !== 'transom')
    throw bad(`hull stern '${String(stern)}' is unknown`, "use 'round' or 'transom'");
  const flare = o.flare ?? 0.06;
  // From 1 up the waterline breadth is nothing or crosses to the other side.
  if (!(flare >= -0.5 && flare < 1))
    throw bad(`hull flare is ${flare}`, 'use 0 … 0.3; below 0 is tumblehome, down to -0.5');
  const entrance = o.entrance ?? 2;
  if (!(entrance >= 0.5 && entrance <= 10))
    throw bad(`hull entrance is ${entrance}`, 'use 1.4 (sharp) … 3 (bluff)');
  const [bow, aft] = o.sheer ?? [0, 0];
  const deckOver = (rise: number, z: number): boolean =>
    Number.isFinite(rise) && o.freeboard + rise > z;
  if (!deckOver(bow, boot) || !deckOver(aft, Math.max(boot, counterTop(o))))
    throw bad(
      `hull sheer is [${bow}, ${aft}] on freeboard ${o.freeboard}`,
      `give the rise at [bow, stern] in metres; the deck edge stays above the boot-top band, and at the stern above the counter (${counterTop(o)} m)`,
    );
  const bulwark = o.bulwark ?? 0;
  if (!(bulwark >= 0 && Number.isFinite(bulwark)))
    throw bad(`hull bulwark is ${bulwark}`, 'give its height above the deck in metres, 0 for none');
  const camber = o.camber ?? o.beam / 50;
  if (!(camber >= 0 && camber <= o.beam / 4))
    throw bad(`hull camber is ${camber}`, 'use 0 … beam / 4 metres (beam / 50 is typical)');
  const dead = o.deadriseDeg ?? 5;
  const depth = o.draft + o.freeboard;
  if (!(dead >= 0 && dead <= 45) || dmath.tan((dead * Math.PI) / 180) * (o.beam / 2) >= depth)
    throw bad(
      `hull deadriseDeg is ${dead} (beam ${o.beam}, depth ${depth})`,
      'use 0–45° (5 displacement, 15–25 planing), with tan(deadrise) × beam / 2 below draft + freeboard',
    );
}

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function hullLines(o: HullOptions): HullLines {
  validateHull(o);
  const L = o.length;
  const half = L / 2;
  const [sb, ss] = o.sheer ?? [0.035 * L, 0.012 * L];
  const round = (o.stern ?? 'round') === 'round';
  const tw = o.transomWidth ?? 0.75;
  const pe = o.entrance ?? 2;
  const n = o.fullness ?? 3;
  const flare = o.flare ?? 0.06;
  const dead = dmath.tan(((o.deadriseDeg ?? 5) * Math.PI) / 180);
  // Parallel middle body and where the keel starts to rise, as shares of L.
  const xf = 0.1 * L;
  const xa = -0.15 * L;
  const kf = 0.22 * L;
  const ka = -0.25 * L;
  const deck = (x: number): number => {
    const u = x / half;
    return o.freeboard + (u > 0 ? sb : ss) * u * u;
  };
  const plan = (x: number): number => {
    if (x > xf) return 1 - dmath.pow((x - xf) / (half - xf), pe);
    if (x < xa) {
      const v = Math.min(1, (xa - x) / (xa + half));
      return round ? Math.sqrt(Math.max(0, 1 - v * v)) : 1 - (1 - tw) * v * v;
    }
    return 1;
  };
  const halfBreadth = (x: number): number => (o.beam / 2) * Math.max(0, plan(x));
  const counter = counterTop(o);
  const keel = (x: number): number => {
    if (x > kf) {
      const u = Math.min(1, (x - kf) / (half - kf));
      return -o.draft + (deck(half) + o.draft) * (u * u);
    }
    if (x < ka) {
      const v = Math.min(1, (ka - x) / (ka + half));
      return -o.draft + (counter + o.draft) * dmath.pow(v, 1.6);
    }
    return -o.draft;
  };
  const section = (x: number, theta: number): [number, number] => {
    const f = plan(x);
    // Fine ends go V-sectioned; the middle body keeps the full bilge.
    const ns = 1.2 + (n - 1.2) * smooth(f / 0.8);
    const s = dmath.pow(dmath.sin(theta), 2 / ns);
    const c = dmath.pow(dmath.cos(theta), 2 / ns);
    const zk = keel(x);
    const zd = deck(x);
    const zf = 1 - c;
    const y = halfBreadth(x) * (1 - flare + flare * zf * zf) * s;
    // Never lifted by more than its depth: with that it rises all the way and ends at the deck.
    return [y, zk + (zd - zk) * zf + Math.min(dead * y, Math.max(0, zd - zk)) * c];
  };
  // The deadrise lifts the section by its share of the half-breadth. Where that is more than the depth
  // there, `section` holds it at the deck: a flat shelf that nobody drew, so say it.
  for (let i = 0; i <= 64; i++) {
    const x = -half + (L * i) / 64;
    const depth = deck(x) - keel(x);
    // At the stem both are nothing, up to rounding.
    if (dead * halfBreadth(x) > depth + 1e-9)
      throw bad(
        `hull deadriseDeg ${o.deadriseDeg ?? 5} lifts the section at x = ${x.toFixed(1)} m by ${(dead * halfBreadth(x)).toFixed(2)} m, over its depth of ${depth.toFixed(2)} m`,
        'use less deadriseDeg, a narrower transomWidth, or a stern deck higher above the counter (sheer, freeboard)',
      );
  }
  return { L, halfBreadth, deck, keel, section };
}

/** θ where the section crosses height z (bisection; the section rises monotonically). */
export function thetaAt(lines: HullLines, x: number, z: number): number {
  let lo = 0;
  let hi = Math.PI / 2;
  if (lines.section(x, lo)[1] >= z) return lo;
  if (lines.section(x, hi)[1] <= z) return hi;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (lines.section(x, mid)[1] < z) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

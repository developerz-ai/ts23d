// Saltmarch materials and wear, shared by every faction asset. Assets are authored in flat role
// colours (BONE, CLOTH, IRON…); `restrip` moves each role onto a real library strip (ceramic,
// canvas, leather, painted or cast steel, brass, oak, stone) with the vertex colour that strip wants,
// and `wearOf` turns a short preset (unit, vehicle, masonry) into measured `weather()` effects.
// Team parts stay off `weather()` unless a group opts in (`painted: true`, with the asset on
// `TEAM_PAINT_WORN`): its chips, dust and mud then stay bare in every livery while the paint swaps.

import {
  type AoOptions,
  type BuildContext,
  bakeAo,
  dmath,
  hex,
  type Mesh,
  merge,
  type PartOptions,
  type StripId,
  spanOf,
  stripAtV,
  stripRect,
  type Vec3,
  type WeatheringOptions,
  weather,
} from '@developerz.ai/ts23d';

/** One authoring colour → a strip (+ the vertex colour it wants; default: keep the colour). */
export interface Rule {
  readonly from: Vec3;
  readonly strip: StripId;
  readonly color?: Vec3;
}

/**
 * The vertex colour that makes a library strip (own albedo `stripHex`) read as `target`:
 * target ÷ strip albedo, per channel, capped at 1 (vertex colour only darkens).
 */
export function tintFor(stripHex: string, target: Vec3): Vec3 {
  const a = hex(stripHex);
  const t = (k: 0 | 1 | 2): number => Math.min(1, target[k] / Math.max(1e-3, a[k]));
  return [t(0), t(1), t(2)];
}

/** Library albedos (docs/architecture/materials.md) for `tintFor`. */
export const ALBEDO = {
  canvas: '#cbbea2',
  leather: '#7c5438',
  oak: '#a27b52',
  pine: '#d2b183',
  wood_weathered: '#9b968c',
  iron_cast: '#6c6966',
  rubber: '#2c2c2c',
  brass: '#f5e5ae',
} as const;

/**
 * A role colour on a strip: library strips that carry their own albedo get the tint that makes
 * them read as the role colour; painted strips (plastic, steel_painted, wood_painted) and the
 * greyscale classics take the role colour as the paint.
 */
export function role(from: Vec3, strip: StripId): Rule {
  const base = String(strip).split('~')[0] ?? '';
  const a = (ALBEDO as Readonly<Record<string, string>>)[base];
  return a ? { from, strip, color: tintFor(a, from) } : { from, strip };
}

const near = (m: Mesh, i: number, c: Vec3): boolean =>
  Math.abs((m.colors[i * 3] ?? 0) - c[0]) < 2e-3 &&
  Math.abs((m.colors[i * 3 + 1] ?? 0) - c[1]) < 2e-3 &&
  Math.abs((m.colors[i * 3 + 2] ?? 0) - c[2]) < 2e-3;

/** Move a vertex from the authoring `plain` row onto `to` (V row shift, U rescaled by span).
 *  Vertices already on a chosen strip (iron_rust links, stone plinth) stay where they are. */
function move(uvs: Float32Array, i: number, to: StripId): void {
  const v = uvs[i * 2 + 1] ?? 0;
  // A V exactly on the row's top edge belongs to it too (stripAtV would say the next row).
  const from = stripAtV(v) === 'plain' || stripAtV(v - 1e-6) === 'plain' ? 'plain' : null;
  if (!from) return;
  const a = stripRect(from);
  const b = stripRect(to);
  uvs[i * 2] = b.u0 + (((uvs[i * 2] ?? 0) - a.u0) * spanOf(from)) / spanOf(to);
  uvs[i * 2 + 1] = b.v0 + (v - a.v0);
}

/**
 * Every vertex whose colour matches a rule goes onto that rule's strip; `rest` (optional) takes
 * every unmatched vertex. Geometry and triangle counts are unchanged.
 */
export function restrip(m: Mesh, rules: readonly Rule[], rest?: StripId): Mesh {
  const uvs = new Float32Array(m.uvs);
  const colors = new Float32Array(m.colors);
  const n = m.positions.length / 3;
  for (let i = 0; i < n; i++) {
    const rule = rules.find((r) => near(m, i, r.from));
    const to = rule?.strip ?? rest;
    if (!to) continue;
    move(uvs, i, to);
    if (rule?.color) colors.set(rule.color, i * 3);
  }
  return { ...m, uvs, colors };
}

/** The whole mesh on one strip, optionally recoloured (`color`) — a one-material part. */
export const onStrip = (m: Mesh, strip: StripId, color?: Vec3): Mesh => {
  const out = restrip(m, [], strip);
  if (!color) return out;
  const colors = new Float32Array(out.colors.length);
  for (let i = 0; i < colors.length; i += 3) colors.set(color, i);
  return { ...out, colors };
};

/** Dust of the salt flats: pale, a touch warm. Mud: grey-brown brine silt. Soot: near black. */
export const DUST: Vec3 = hex('#b9ae95');
export const MUD: Vec3 = hex('#4a3f31');
export const GRIME: Vec3 = hex('#3a3630');
export const MOSS: Vec3 = hex('#4c5a2a');

/** Soot from an exhaust or a fire, streaking down from the `fasteners` spots it starts at. */
export const SOOT_STAIN = {
  where: 'fasteners | below-fasteners',
  amount: 0.5,
  color: hex('#1d1b19'),
  strength: 0.8,
  streaks: true,
  streakLength: 0.6,
} as const;

/** Measured wear presets (weather(): exact % of the eligible area, gated by QA `weather`). */
export function wearOf(
  kind: 'unit' | 'cloth' | 'vehicle' | 'masonry',
  name: string,
  seed: number,
  /** Mud from the ground (off for parts riding high in their own space: a turret, a gun). */
  mud = true,
): WeatheringOptions {
  // Cloth, straps and handles do not chip: dust settles, mud climbs.
  if (kind === 'cloth')
    return {
      name,
      seed,
      age: 0.5,
      resolution: [0.16, 0, 0],
      groundBand: 0.45,
      effects: {
        dust: { where: 'up-facing', amount: 0.3, color: DUST, strength: 0.5 },
        mud: { where: 'ground-near', amount: 0.55, color: MUD, strength: 0.55 },
      },
    };
  if (kind === 'unit')
    return {
      name,
      seed,
      age: 0.5,
      resolution: [0.16, 0, 0],
      groundBand: 0.3,
      under: hex('#6b6458'),
      effects: {
        chips: { where: 'convex-edges', amount: 0.14, strength: 0.8 },
        dust: { where: 'up-facing', amount: 0.3, color: DUST, strength: 0.6 },
        mud: { where: 'ground-near', amount: 0.5, color: MUD, strength: 0.7 },
      },
    };
  if (kind === 'vehicle')
    return {
      name,
      seed,
      age: 0.6,
      resolution: [0.22, 0.6, 0],
      groundBand: 0.9,
      effects: {
        chips: { where: 'convex-edges', amount: 0.13, strength: 0.75 },
        dust: { where: 'up-facing', amount: 0.3, color: DUST, strength: 0.5 },
        ...(mud ? { mud: { where: 'ground-near', amount: 0.5, color: MUD, strength: 0.7 } } : {}),
      },
    };
  return {
    name,
    seed,
    age: 0.7,
    resolution: [0.5, 1.2, 0],
    groundBand: 1.1,
    under: hex('#8f8672'),
    effects: {
      chips: { where: 'convex-edges', amount: 0.1, strength: 0.5 },
      moss: { where: 'ground-near & !down-facing', amount: 0.35, color: MOSS, strength: 0.8 },
      dust: { where: 'up-facing', amount: 0.25, color: DUST, strength: 0.4 },
    },
  };
}

/** Bare steel (or the shell under a hat's paint) where team paint is chipped off. */
export const TEAM_UNDER: Vec3 = [0.2, 0.2, 0.21];
/** Salt dust lying on team paint: a value under `DUST`, so it reads on red and on white. */
export const TEAM_DUST: Vec3 = [0.42, 0.37, 0.28];

/**
 * The one wear vocabulary for team-painted parts across the faction (a `painted: true` group in
 * `Kit.commit`, asset on `TEAM_PAINT_WORN`): chips to dark bare steel on the convex edges, a
 * little salt dust on what faces up, optional fine scratches. Bare vertices keep their colour in
 * every livery; the chip's border is cut inside the triangles (core paint-wear), so `resolution`
 * sets how much of the mask is sampled, not a lattice the chips follow. `read: 'hero'` (default)
 * sizes the patches for a hero framing of a vehicle or building; a small part (a hat) takes
 * 'close' so its chips stay scuffs, not blotches. Pick team parts at LOD0/1 only: far, they stay
 * whole colour blocks (the RTS camera's team read).
 */
export function teamWearOf(
  name: string,
  seed: number,
  resolution: readonly [number, number, number],
  o: {
    readonly chips?: number;
    readonly dust?: number;
    readonly scratches?: number;
    readonly read?: 'hero' | 'close';
  } = {},
): WeatheringOptions {
  const dust = o.dust ?? 0.1;
  const scratches = o.scratches ?? 0;
  return {
    name,
    seed,
    age: 0.8,
    read: o.read ?? 'hero',
    resolution,
    tessellation: 'exact',
    under: TEAM_UNDER,
    effects: {
      chips: { where: 'convex-edges', amount: o.chips ?? 0.3, strength: 1 },
      ...(dust > 0
        ? { dust: { where: 'up-facing', amount: dust, color: TEAM_DUST, strength: 0.85 } }
        : {}),
      ...(scratches > 0
        ? { scratches: { where: 'up-facing | side-facing', amount: scratches, strength: 1 } }
        : {}),
    },
  };
}

/** A part waiting to be registered: weathered together with its neighbours first. */
interface Pending {
  readonly name: string;
  readonly mesh: Mesh | null;
  readonly opts: PartOptions | undefined;
  /** Applied after weathering (soot, scorch, caked mud that dust must not cover). */
  after: ((m: Mesh) => Mesh) | undefined;
}

/**
 * Collects parts so wear can see them all at once (convexity, exposure and the ground are judged
 * over the whole set), then registers them in the order they were added.
 */
export class Kit {
  private readonly list: Pending[] = [];
  add(name: string, mesh: Mesh | null, opts?: PartOptions, after?: (m: Mesh) => Mesh): void {
    this.list.push({ name, mesh, opts, after });
  }
  /** Add an after-weathering step to every part already added whose name matches `pick`. */
  post(pick: (name: string) => boolean, fn: (m: Mesh) => Mesh): void {
    for (const p of this.list)
      if (pick(p.name)) {
        const before = p.after;
        p.after = before ? (m) => fn(before(m)) : fn;
      }
  }
  /**
   * Weather each group's parts in one `weather()` call (`pick` chooses them; parts in one group
   * must share a space), apply each part's `after` (wear that weathering must not paint over),
   * then `ctx.part` everything. Team-painted parts are weathered only by a `painted` group (the
   * asset's team slot must then be a wear slot: `TEAM_PAINT_WORN`).
   */
  commit(
    ctx: BuildContext,
    groups: readonly {
      /** Weather team-painted parts too (only those `pick` names). */
      readonly painted?: boolean;
      readonly wear: WeatheringOptions;
      readonly pick: (name: string, opts: PartOptions | undefined) => boolean;
    }[],
    /** Contact shade baked last into every part without team paint (its slot colour stays exact). */
    shade?: AoOptions,
  ): void {
    const done = new Map<string, Mesh>();
    for (const g of groups) {
      const set: Record<string, Mesh> = {};
      for (const p of this.list)
        if (
          p.mesh &&
          !done.has(p.name) &&
          (g.painted || p.opts?.paint === undefined) &&
          g.pick(p.name, p.opts)
        )
          set[p.name] = p.mesh;
      if (Object.keys(set).length === 0) continue;
      const out = weather(ctx, set, g.wear);
      for (const [k, m] of Object.entries(out)) done.set(k, m);
    }
    const solid = shade ? merge(this.list.flatMap((p) => (p.mesh ? [p.mesh] : []))) : undefined;
    for (const p of this.list) {
      const worn = done.get(p.name) ?? p.mesh;
      const m = worn && p.after ? p.after(worn) : worn;
      const bare = p.opts?.paint === undefined;
      ctx.part(p.name, m && solid && bare ? bakeAo(m, shade, solid) : m, p.opts);
    }
  }
}

/** A ragged-edge value in 0..1 from a position (no rng: the same vertex always gets the same). */
const hash = (x: number, y: number, z: number): number => {
  const s = dmath.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

/** Dried brine mud: pale grey-tan, so it reads on dark boots and olive canvas alike. */
export const CAKED: Vec3 = hex('#b0a184');

/**
 * Caked mud (or ash, or sun-fade) as a height band: every vertex below `top` moves toward `color`,
 * fully at `full` and below, by up to `k`, its upper edge ragged by ±`ragged` m. Applied after
 * weathering (Kit `after`), so dust cannot paint over it; reads at hero distance where vertices
 * exist across the band.
 */
export function band(
  m: Mesh,
  o: { readonly top: number; readonly full: number; readonly color: Vec3; readonly k: number },
  ragged = 0.05,
): Mesh {
  const colors = new Float32Array(m.colors);
  for (let i = 0; i < m.positions.length / 3; i++) {
    const x = m.positions[i * 3] ?? 0;
    const y = m.positions[i * 3 + 1] ?? 0;
    const z = (m.positions[i * 3 + 2] ?? 0) + (hash(x, y, 0) - 0.5) * 2 * ragged;
    const t = Math.max(0, Math.min(1, (o.top - z) / Math.max(1e-6, o.top - o.full)));
    if (t <= 0) continue;
    const w = t * o.k;
    for (let c = 0; c < 3; c++)
      colors[i * 3 + c] = (colors[i * 3 + c] ?? 0) * (1 - w) + (o.color[c] ?? 0) * w;
  }
  return { ...m, colors };
}

/** Soot of a burnt-out fire: near black, a touch warm. */
export const SOOT_BLACK: Vec3 = hex('#0b0a09');

/**
 * Soot fans and scorch: each zone pulls vertex colours toward `SOOT_BLACK` by up to `strength`
 * at its centre, a fat falloff (1 − d³) so the burn reads as a solid patch with a soft rim rather
 * than a faint gradient. Applied after weathering (Kit `after`).
 */
export function soot(
  m: Mesh,
  zones: readonly { readonly at: Vec3; readonly radius: number; readonly strength: number }[],
): Mesh {
  const colors = new Float32Array(m.colors);
  for (let i = 0; i < m.positions.length / 3; i++) {
    const p: Vec3 = [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ];
    let keep = 1;
    for (const z of zones) {
      const d = dmath.hypot(p[0] - z.at[0], p[1] - z.at[1], p[2] - z.at[2]) / z.radius;
      if (d < 1) keep *= 1 - z.strength * (1 - d * d * d);
    }
    if (keep >= 1) continue;
    for (let c = 0; c < 3; c++)
      colors[i * 3 + c] = (colors[i * 3 + c] ?? 0) * keep + (SOOT_BLACK[c] ?? 0) * (1 - keep);
  }
  return { ...m, colors };
}

/**
 * Dust settled on the tops: vertices facing up (normal z > 0.35) above `z0` move toward `color`
 * by up to `k` (full on a level face), applied after weathering: shoulders, pack lids, hat brims.
 */
export function topDust(m: Mesh, z0: number, color: Vec3, k: number): Mesh {
  const colors = new Float32Array(m.colors);
  for (let i = 0; i < m.positions.length / 3; i++) {
    const nz = m.normals[i * 3 + 2] ?? 0;
    if (nz < 0.35 || (m.positions[i * 3 + 2] ?? 0) < z0) continue;
    const w =
      k *
      Math.min(1, (nz - 0.35) / 0.5) *
      (0.6 + 0.4 * hash(m.positions[i * 3] ?? 0, m.positions[i * 3 + 1] ?? 0, 1));
    for (let c = 0; c < 3; c++)
      colors[i * 3 + c] = (colors[i * 3 + c] ?? 0) * (1 - w) + (color[c] ?? 0) * w;
  }
  return { ...m, colors };
}

// How a Saltmarch asset is finished: `Kit` collects its parts, weathers them together and registers
// them. The faction's materials (strips.ts), wear presets (wear.ts) and painted dirt (smears.ts) come
// through here too, so an asset imports its whole finish from one place.
// Team parts stay off `weather()` unless a group opts in (`painted: true`, with the asset on
// `TEAM_PAINT_WORN`): its chips, dust and mud then stay bare in every livery while the paint swaps.

import {
  type AoOptions,
  type BuildContext,
  bakeAo,
  type Mesh,
  merge,
  type PartOptions,
  type WeatheringOptions,
  weather,
} from '@developerz.ai/ts23d';

export { band, CAKED, SOOT_BLACK, soot, topDust } from './smears.ts';
export { ALBEDO, onStrip, type Rule, restrip, role, tintFor } from './strips.ts';
export {
  DUST,
  GRIME,
  MOSS,
  MUD,
  SOOT_STAIN,
  TEAM_DUST,
  TEAM_UNDER,
  teamWearOf,
  wearOf,
} from './wear.ts';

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

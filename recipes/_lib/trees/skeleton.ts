// A tree's wood as a graph, grown the way crowns fill space (Runions, Lane & Prusinkiewicz 2007,
// "Modeling Trees with a Space Colonization Algorithm"): the recipe lays the trunk and its main limbs,
// then every bud point in the leaf masses pulls the nearest wood towards it until a twig arrives.
// So no limb ends in the open and no leaf mass hangs in the air. Radii follow da Vinci's rule: what
// leaves a fork carries the cross-section that entered it.
// The graph is the same at every LOD; wood.ts decides how much of it to draw.

import { add, dmath, dot, normalize, type Rng, scale, sub, type Vec3 } from '@developerz.ai/ts23d';

export interface Node {
  p: Vec3;
  readonly parent: number;
  readonly children: number[];
  /** Limb radius here, metres (set by `girth`). */
  r: number;
}

export interface Reach {
  readonly buds: readonly Vec3[];
  /** Length of one grown segment, metres. */
  readonly step: number;
  /** A bud is served once wood is this close, metres. */
  readonly stop: number;
  /** Sideways wander per segment, 0..1. */
  readonly wander: number;
  /** Pull towards the sky per segment, 0..1 (negative droops). */
  readonly lift: number;
  /** Buds only pull on nodes from this index on (keeps the bole clean). */
  readonly from: number;
}

const dist2 = (a: Vec3, b: Vec3): number => {
  const d = sub(a, b);
  return dot(d, d);
};

export class Skeleton {
  readonly nodes: Node[] = [];

  constructor(foot: Vec3) {
    this.nodes.push({ p: foot, parent: -1, children: [], r: 0 });
  }

  add(parent: number, p: Vec3): number {
    const id = this.nodes.length;
    this.nodes.push({ p, parent, children: [], r: 0 });
    this.nodes[parent]?.children.push(id);
    return id;
  }

  /** Lay a limb through `path`, growing out of node `from`; returns its node ids. */
  limb(from: number, path: readonly Vec3[]): number[] {
    let at = from;
    return path.map((p) => {
      at = this.add(at, p);
      return at;
    });
  }

  /** Grow towards the buds until each has wood within `stop`, or no wood gets closer. */
  reach(o: Reach, rng: Rng): void {
    const near = o.buds.map(() => ({ id: -1, d: Infinity }));
    let seen = o.from;
    const live = new Set(o.buds.keys());
    // Every pass is one ring of growth; the crown radius over the step bounds how many it can take.
    for (let pass = 0; pass < 160 && live.size > 0; pass++) {
      /** Which way the buds nearest to a node pull it, and how far off the furthest of them is, squared. */
      const pull = new Map<number, { readonly sum: Vec3; readonly far: number }>();
      for (const b of live) {
        const bud = o.buds[b];
        const n = near[b];
        if (!bud || !n) continue;
        for (let id = seen; id < this.nodes.length; id++) {
          const d = dist2(bud, this.nodes[id]?.p ?? bud);
          if (d < n.d) [n.id, n.d] = [id, d];
        }
        if (n.d <= o.stop * o.stop) {
          live.delete(b);
          continue;
        }
        const to = normalize(sub(bud, this.nodes[n.id]?.p ?? bud));
        const { sum, far } = pull.get(n.id) ?? { sum: [0, 0, 0] as const, far: 0 };
        pull.set(n.id, { sum: add(sum, to), far: Math.max(far, n.d) });
      }
      seen = this.nodes.length;
      for (const [id, { sum, far }] of pull) {
        const node = this.nodes[id];
        if (!node) continue;
        const side: Vec3 = [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)];
        const way = normalize(
          add(add(normalize(sum), scale(side, o.wander)), [0, 0, o.lift] as const),
        );
        // Never past the last bud that asked for it: the next pass would come back over the same wood.
        const p = add(node.p, scale(way, Math.min(o.step, Math.sqrt(far))));
        // Pulled evenly from all sides it goes nowhere; and what grows where a twig already is, grows double.
        const again = [node, ...node.children.map((c) => this.nodes[c] ?? node)].some(
          (n) => dist2(p, n.p) < 0.09 * o.step * o.step,
        );
        if (!again) {
          this.add(id, p);
          continue;
        }
        // Buds pulling opposite ways would regrow one segment for ever, or none: go straight for the nearest.
        let [to, gap] = [p, Infinity];
        for (const b of live) {
          const n = near[b];
          if (n?.id === id && n.d < gap) [to, gap] = [o.buds[b] ?? p, n.d];
        }
        this.add(
          id,
          add(node.p, scale(normalize(sub(to, node.p)), Math.min(o.step, Math.sqrt(gap)))),
        );
      }
    }
  }

  /** Ease the kinks out of grown wood; the `keep` first nodes (the trunk) stay where they are. */
  relax(rounds: number, keep: number): void {
    for (let k = 0; k < rounds; k++) {
      const was = this.nodes.map((n) => n.p);
      this.nodes.forEach((n, id) => {
        const next = n.children[0];
        if (id < keep || next === undefined || n.parent < 0) return;
        const ends = add(was[n.parent] ?? n.p, was[next] ?? n.p);
        n.p = add(scale(n.p, 0.5), scale(ends, 0.25));
      });
    }
  }

  /**
   * Radii from the twigs down: a node carries the twigs beyond it, and the trunk radius is shared
   * out by that count to the power 1/`fork` (2 = da Vinci's equal cross-sections, a little more for
   * species with heavy limbs). Children are sorted so the first is the limb that runs on.
   */
  girth(trunk: number, fork: number): void {
    const twigs = this.nodes.map(() => 0);
    for (let id = this.nodes.length - 1; id >= 0; id--) {
      const n = this.nodes[id];
      if (!n) continue;
      if (n.children.length === 0) twigs[id] = 1;
      if (n.parent >= 0) twigs[n.parent] = (twigs[n.parent] ?? 0) + (twigs[id] ?? 0);
    }
    const all = twigs[0] ?? 1;
    this.nodes.forEach((n, id) => {
      n.r = trunk * dmath.pow((twigs[id] ?? 1) / all, 1 / fork);
      n.children.sort((a, b) => (twigs[b] ?? 0) - (twigs[a] ?? 0) || a - b);
    });
  }

  /** Unit direction of the wood arriving at a node. */
  heading(id: number): Vec3 {
    const n = this.nodes[id];
    const from = this.nodes[n?.parent ?? -1];
    return n && from ? normalize(sub(n.p, from.p)) : [0, 0, 1];
  }

  /** Every limb as a run of nodes, starting on the node it forks from; the trunk is first. */
  limbs(): number[][] {
    const out: number[][] = [];
    const queue: number[][] = [[0]];
    while (queue.length > 0) {
      const run = queue.shift() ?? [];
      for (let id = run[run.length - 1] ?? 0; ; ) {
        const [next, ...forks] = this.nodes[id]?.children ?? [];
        for (const f of forks) queue.push([id, f]);
        if (next === undefined) break;
        run.push(next);
        id = next;
      }
      out.push(run);
    }
    return out;
  }
}

/** A point `metres` along a direction given by compass and slope, degrees. */
export function polar(yawDeg: number, slopeDeg: number, metres: number): Vec3 {
  const [a, e] = [(yawDeg * Math.PI) / 180, (slopeDeg * Math.PI) / 180];
  return [
    metres * dmath.cos(e) * dmath.cos(a),
    metres * dmath.cos(e) * dmath.sin(a),
    metres * dmath.sin(e),
  ];
}

export interface LimbLine {
  readonly from: Vec3;
  /** Compass and slope it leaves at, degrees; `rise` is added to the slope along its length. */
  readonly yaw: number;
  readonly slope: number;
  readonly rise: number;
  readonly metres: number;
  readonly steps: number;
  /** Largest change of course per step, degrees: 20 is a crooked oak, 5 a straight spruce. */
  readonly crook: number;
}

/** A main limb the recipe lays by hand: a crooked line that keeps its general direction. */
export function limbLine(l: LimbLine, rng: Rng): Vec3[] {
  const out: Vec3[] = [];
  let p = l.from;
  let [yaw, slope] = [0, 0];
  for (let k = 0; k < l.steps; k++) {
    // Each bend is partly taken back by the next one, so a limb snakes instead of curling up.
    yaw = -0.45 * yaw + rng.range(-l.crook, l.crook);
    slope = -0.45 * slope + rng.range(-l.crook, l.crook) * 0.7;
    const t = k / Math.max(1, l.steps - 1);
    p = add(p, polar(l.yaw + yaw, l.slope + slope + l.rise * t, l.metres / l.steps));
    out.push(p);
  }
  return out;
}

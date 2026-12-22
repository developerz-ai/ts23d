// Connectivity of the pieces (every shell of every part) to the ground or main body. Two pieces
// share a weak edge when their surfaces come within CONTACT_EPS; a strong edge when the contact
// patch is a real face (≥ STRONG_SHARE of the smaller piece's cross-section, thickness²).
//   T3D_CONNECT_ISLAND — a piece reaches nothing that holds it (merged meshes hide these)
//   T3D_CONNECT_POINT  — a piece hangs on by a point or an edge (unless declared rest/hinge), or
//                        hovers inside CONTACT_EPS without touching anything
// A cluster that only kisses its holders still counts as held when its contacts (those that
// really touch: gap ≤ the piece's eps) add up to a face, when it sits on a rim all round
// (connections-rim.ts), or when it bridges: two or more contacts spread across it (a slat across a vent, a rung
// between stiles) — one corner is a hinge, two ends are a span.

import type { ConnectAs } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import { joinContacts, type Kiss, Union } from './connections-contacts.ts';
import { type ConnectIssue, cm } from './connections-declare.ts';
import {
  clusterIssue,
  NAMED_ISLANDS_DEFAULT,
  nearest,
  STRONG_SHARE,
  span,
} from './connections-island.ts';
import { groupShells, type Shell } from './connections-shells.ts';
import { thickness } from './contact.ts';
import { CONTACT_EPS } from './types.ts';

export { STRONG_SHARE } from './connections-island.ts';

/** Islands whose nearest neighbour is measured for the message. */
const NAMED_ISLANDS = NAMED_ISLANDS_DEFAULT;
/** Kinds where a point or line contact is the design. */
const LOOSE: ReadonlySet<ConnectAs> = new Set(['rest', 'hinge', 'free']);

/** A cluster none of whose contacts touch: it hovers, which is not "hanging on by a point". */
function hovering(issue: ConnectIssue, k: Kiss, onto: string): ConnectIssue {
  return {
    ...issue,
    message: `${issue.message.split(' hang on by ')[0]} hover ${cm(k.gap)} off '${onto}': inside the ${cm(CONTACT_EPS)} floating-parts tolerance, but no surface touches`,
    fix: `move it ${cm(k.gap)} onto '${onto}' and seat it on a face (sink it a few mm in); a gap you can see under a part is never a joint`,
  };
}

/** Join clusters whose weak contacts to held pieces add up to a face or span the cluster. */
function bridge(
  live: readonly Shell[],
  strong: Union,
  kisses: readonly Kiss[],
  ROOT: number,
): void {
  for (let changed = kisses.length > 0; changed; ) {
    changed = false;
    const groups = groupShells(live, (_, i) => strong.find(i));
    const byCluster = new Map<number, Kiss[]>();
    for (const k of kisses) {
      const [mine, other] = strong.same(k.j, ROOT) ? [k.i, k.j] : [k.j, k.i];
      if (!strong.same(other, ROOT) || strong.same(mine, ROOT)) continue;
      // A kiss that does not touch is a hover: it adds no area and is no end of a span.
      if (!k.touches) continue;
      const r = strong.find(mine);
      const list = byCluster.get(r);
      if (list) list.push(k);
      else byCluster.set(r, [k]);
    }
    for (const [r, ks] of byCluster) {
      const group = groups.get(r) ?? [];
      const need = STRONG_SHARE * dmath.pow(Math.min(...group.map(thickness)), 2);
      const { size } = span(group);
      let spread = 0;
      for (const a of ks)
        for (const b of ks)
          spread = Math.max(
            spread,
            dmath.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]),
          );
      if (ks.reduce((m, k) => m + k.area, 0) >= need || spread >= size / 2) {
        strong.join(r, ROOT);
        changed = true;
      }
    }
  }
}

export interface Graph {
  readonly issues: ConnectIssue[];
  /** Pieces that reach the root through strong contacts. */
  readonly held: ReadonlySet<Shell>;
}

export function connectivity(
  shells: readonly Shell[],
  kindOf: (part: string) => ConnectAs,
  water = false,
): Graph {
  const live = shells.filter((s) => s.area > 1e-9 && kindOf(s.part) !== 'free');
  const n = live.length;
  const ROOT = n;
  const weak = new Union(n + 1);
  const strong = new Union(n + 1);
  let grounded = false;
  live.forEach((s, i) => {
    if (!water && s.bounds.min[2] <= CONTACT_EPS) {
      weak.join(i, ROOT);
      strong.join(i, ROOT);
      grounded = true;
    }
  });
  if (!grounded && n > 0) {
    const main = live.reduce((m, s, i) => (s.area > (live[m]?.area ?? 0) ? i : m), 0);
    weak.join(main, ROOT);
    strong.join(main, ROOT);
  }
  const kisses = joinContacts(
    live,
    live.map((s) => LOOSE.has(kindOf(s.part))),
    weak,
    strong,
  );
  bridge(live, strong, kisses, ROOT);
  const held = live.filter((_, i) => strong.same(i, ROOT));
  // One issue per strongly-joined cluster that is not held: the cluster hangs as a unit.
  const clusters = groupShells(live, (_, i) => strong.find(i));
  clusters.delete(strong.find(ROOT));
  const issues: ConnectIssue[] = [];
  const partShells = new Map<string, number>();
  for (const s of live) partShells.set(s.part, (partShells.get(s.part) ?? 0) + 1);
  let named = 0;
  for (const [r, group] of clusters) {
    const island = !weak.same(r, ROOT);
    const parts = [...new Set(group.map((s) => s.part))];
    // A whole part adrift alone is the floating-parts gate's finding; here: hidden pieces.
    if (island && parts.length === 1 && group.length === partShells.get(parts[0] ?? '')) continue;
    // Nearest neighbour only for the first few islands: it is for the message, and costs.
    const near = island && ++named <= NAMED_ISLANDS ? nearest(group, held) : null;
    const issue = clusterIssue(group, parts, island, near);
    const mine = kisses.filter((k) => (strong.find(k.i) === r) !== (strong.find(k.j) === r));
    const closest = mine.reduce<Kiss | null>((m, k) => (m && m.gap <= k.gap ? m : k), null);
    const other = closest ? live[strong.find(closest.i) === r ? closest.j : closest.i] : undefined;
    issues.push(
      !island && closest && other && !mine.some((k) => k.touches)
        ? hovering(issue, closest, other.part)
        : issue,
    );
  }
  return { issues, held: new Set(held) };
}

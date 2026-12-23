// Gate `connections-far` (LOD1 and LOD2, read beside LOD0). A far LOD drops the brackets, bolts and
// blends that joined things, or rounds a surface with fewer sides so that it leaves its neighbour:
// a lamp's globe hangs under its dome with daylight between. A far LOD may drop parts; what it
// keeps must touch. Only that is asked here: no contact area, no roots, no seams.
//   T3D_CONNECT_FAR — pieces stand clear of everything that holds them, wider than anyone can miss
// A gap up to 2 cm that LOD0 shows as well (the shut line round a door whose hinge is dropped) is the
// design. Not judged: alpha-cut cards (leaves, fur), whose visible edge is in the texture. They hold
// nothing either: what only a card touches hangs in the air. But a card that stands in for what LOD0
// builds (the lattice of a tower) holds what that held. Nor does the ground hold what is grown
// out of a body: a claw off its paw hangs, though its tip rests on the floor. Not seen: two pieces of
// one mesh that stood apart at LOD0 already count as new.

import { type CompiledAsset, type ConnectAs, dmath } from '../core/index.ts';
import { connectionFindings } from './connections.ts';
import { Union } from './connections-contacts.ts';
import { type ConnectIssue, cm, connectionOf, fmt } from './connections-declare.ts';
import { nearest, span } from './connections-island.ts';
import { assetShells, groupShells, type Shell } from './connections-shells.ts';
import { gapBetween, joinTouching } from './connections-touch.ts';
import type { LodGate } from './lods.ts';
import { LOD_SWITCH } from './scene-budget.ts';
import { CONTACT_EPS } from './types.ts';

/** Screen height the LOD switches are meant for, pixels. */
const SCREEN = 1080;
/** The best look anyone gets at a far LOD: a 4K screen (2 ×) with an engine's LOD bias of 2. */
const CLOSER = 4;
/** Largest pieces of a cluster asked for their nearest neighbour. */
const ASKED = 12;
/** A gap this share of the far one at LOD0 already is the same gap. */
const SAME = 0.75;
/** A point, a line or a gap inside CONTACT_EPS is these joints' design. */
const LOOSE: ReadonlySet<ConnectAs> = new Set(['rest', 'hinge']);
/** These come out of a body: the ground alone does not hold them. */
const GROWN: ReadonlySet<ConnectAs> = new Set(['grown', 'socket']);

/** Metres a pixel spans when `lod` first appears, for an asset `size` metres corner to corner. */
export const pixelAt = (size: number, lod: number): number =>
  size / (SCREEN * (LOD_SWITCH[lod - 1] ?? 1));

/** Widest gap nobody can see at `lod`: half a pixel at the best look. */
export const farGap = (size: number, lod: number): number => pixelAt(size, lod) / (2 * CLOSER);

function diagonal(shells: readonly Shell[]): number {
  const side = ([0, 1, 2] as const).map(
    (k) =>
      shells.reduce((m, s) => Math.max(m, s.bounds.max[k]), -Infinity) -
      shells.reduce((m, s) => Math.min(m, s.bounds.min[k]), Infinity),
  );
  return dmath.hypot(side[0] ?? 0, side[1] ?? 0, side[2] ?? 0);
}

/** How near a piece of a cluster comes to something held. */
interface Near {
  readonly from: Shell;
  readonly to: Shell;
  readonly d: number;
}

/** The closest approach of any piece of the group (`nearest` asks for one piece: the bracket under a
 *  tank is nearer the wheels than the tank is). */
function closest(group: readonly Shell[], held: readonly Shell[]): Near | null {
  let best: Near | null = null;
  for (const from of [...group].sort((a, b) => b.area - a.area).slice(0, ASKED)) {
    const n = nearest([from], held);
    if (n && (!best || n.d < best.d)) best = { from, ...n };
  }
  return best;
}

/** How near the group comes to any of `others`; Infinity when there are none. */
const gapTo = (group: readonly Shell[], others: readonly Shell[]): number =>
  others.length > 0 ? (closest(group, others)?.d ?? Infinity) : Infinity;

/** Tells whether a gap is the design: LOD0 has it between the two parts as well. Up to CONTACT_EPS
 *  in both, a shut line: something bridged a wider one at LOD0, and is gone. Without LOD0 nobody can tell,
 *  and it is left alone. */
function gapsOf(near: CompiledAsset | undefined): (n: Near) => boolean {
  let parts: Map<string, Shell[]> | undefined;
  const known = new Map<string, number>();
  return ({ from, to, d }) => {
    if (d > CONTACT_EPS || from.part === to.part) return false;
    if (!near) return true;
    parts ??= groupShells(assetShells(near), (s) => s.part);
    const [a, b] = [parts.get(from.part), parts.get(to.part)];
    if (!a || !b) return false;
    const key = [from.part, to.part].sort().join('\n');
    const was = known.get(key) ?? gapBetween(a, b);
    known.set(key, was);
    return was < Infinity && was >= SAME * d;
  };
}

interface Loose {
  readonly id: number;
  readonly group: Shell[];
  readonly near: Near | undefined;
}

/** The parts drawn as alpha-cut cards. */
const cutouts = (asset: CompiledAsset | undefined): Set<string> =>
  new Set(asset?.parts.flatMap((p) => (p.surface === 'cutout' ? [p.name] : [])));

/** The shell stands on the ground, or in it. */
const onGround = (asset: CompiledAsset, s: Shell): boolean =>
  asset.medium !== 'water' && s.bounds.min[2] <= CONTACT_EPS;

/** The clusters nothing holds, after every gap that is allowed or by design has joined. */
function looseClusters(
  asset: CompiledAsset,
  live: readonly Shell[],
  allowed: number,
  byDesign: (n: Near) => boolean,
): Loose[] {
  const as = new Map(asset.parts.map((p) => [p.name, connectionOf(asset, p).as]));
  const ROOT = live.length;
  const joined = new Union(ROOT + 1);
  const ground = live.flatMap((s, i) => (onGround(asset, s) ? [i] : []));
  const grown = live.map((s) => GROWN.has(as.get(s.part) ?? 'welded'));
  // A lone horn has no body to have come off: it stands like anything else.
  const bodiless = grown.every((g) => g);
  for (const i of ground) if (bodiless || !grown[i]) joined.join(i, ROOT);
  // A card among them stands in for a solid. Where its edge shows is in its texture: near is enough.
  const cards = cutouts(asset);
  const loose = live.map((s) => LOOSE.has(as.get(s.part) ?? 'welded') || cards.has(s.part));
  // The gaps to each piece, for when it is held.
  const gaps = new Map<Shell, Near[]>();
  const known = (n: Near): void => {
    const list = gaps.get(n.to);
    if (list) list.push(n);
    else gaps.set(n.to, [n]);
  };
  const place = new Map(live.map((s, i) => [s, i]));
  for (const { a, b, gap: d } of joinTouching(live, loose, joined, allowed)) {
    known({ from: a, to: b, d });
    known({ from: b, to: a, d });
    // A leg that stands off its seat by design carries it: known before asking what has a body on.
    const [i, j] = [place.get(a) ?? 0, place.get(b) ?? 0];
    if ((grown[i] || grown[j]) && byDesign({ from: a, to: b, d })) joined.join(i, j);
  }
  // What is grown stands on the ground only with a body on it: legs do, a claw off its paw does not.
  const bodied = new Set(live.flatMap((_, i) => (grown[i] ? [] : [joined.find(i)])));
  for (const i of ground) if (bodied.has(joined.find(i))) joined.join(i, ROOT);
  // Nothing on the ground but a claw, or nothing at all (it flies): the largest body is held.
  if (live.every((_, i) => !joined.same(i, ROOT))) {
    const size = (i: number): number => (grown[i] && !bodiless ? 0 : (live[i]?.area ?? 0));
    joined.join(
      live.reduce((m, _, i) => (size(i) > size(m) ? i : m), 0),
      ROOT,
    );
  }
  const groups = groupShells(live, (_, i) => joined.find(i));
  let left = [...groups].flatMap(([id, group]): Loose[] =>
    id === joined.find(ROOT) ? [] : [{ id, group, near: undefined }],
  );
  const cluster = new Map(live.map((s, i) => [s, joined.find(i)]));
  let fresh: readonly Shell[] = live.filter((_, i) => joined.same(i, ROOT));
  // What joins may hold the next one: ask again, of the newly held only.
  while (left.length > 0 && fresh.length > 0) {
    const beside = new Map<number, Near[]>();
    for (const n of fresh.flatMap((s) => gaps.get(s) ?? [])) {
      const id = cluster.get(n.from) ?? 0;
      const list = beside.get(id);
      if (list) list.push(n);
      else beside.set(id, [n]);
    }
    const joins = new Set<Loose>();
    left = left.map(({ id, group, near }): Loose => {
      const found = [near, closest(group, fresh), ...(beside.get(id) ?? [])]
        .flatMap((n) => (n ? [n] : []))
        .sort((a, b) => a.d - b.d);
      const now = { id, group, near: found[0] };
      // Any of them may be the one it hangs by, not only the nearest: a post may stand nearer.
      if (found.some((n) => n.d <= allowed || byDesign(n))) joins.add(now);
      return now;
    });
    fresh = [...joins].flatMap((c) => c.group);
    left = left.filter((c) => !joins.has(c));
  }
  return left.filter(({ group }) => group.some((s) => !cards.has(s.part)));
}

/** The pieces a far LOD keeps and leaves hanging. `byDesign` tells which gaps LOD0 has too. */
function farIssues(
  asset: CompiledAsset,
  lod0: CompiledAsset | undefined,
  byDesign: (n: Near) => boolean,
): ConnectIssue[] {
  const free = new Set(
    asset.parts.filter((p) => connectionOf(asset, p).as === 'free').map((p) => p.name),
  );
  const shown = assetShells(asset).filter((s) => s.area > 1e-9 && !free.has(s.part));
  const cutout = cutouts(asset);
  const cutoutNear = cutouts(lod0);
  const built = new Set(
    lod0?.parts.flatMap((p) => (p.mesh && !cutoutNear.has(p.name) ? [p.name] : [])),
  );
  const isCard = (s: Shell): boolean => cutout.has(s.part) && !built.has(s.part);
  const cards = shown.filter(isCard);
  const live = shown.filter((s) => !isCard(s));
  if (live.length === 0) return [];
  const size = diagonal(shown);
  const pieces = groupShells(live, (s) => s.part);
  const L = `LOD${asset.lod}`;
  return looseClusters(asset, live, farGap(size, asset.lod), byDesign).flatMap(
    ({ group, near }): ConnectIssue[] => {
      const { at, size: across } = span(group);
      // Smaller than a pixel when this LOD appears: nobody sees whether it touches.
      if (across < pixelAt(size, asset.lod)) return [];
      const parts = [...new Set(group.map((s) => s.part))];
      // A whole part adrift alone is the floating-parts gate's finding, unless a card at it, or the
      // ground under it, passes for a support there.
      const whole = parts.length === 1 && pieces.get(parts[0] ?? '')?.length === group.length;
      const propped = group.some((s) => onGround(asset, s)) || gapTo(group, cards) <= CONTACT_EPS;
      if (whole && (!near || near.d > CONTACT_EPS) && !propped) return [];
      const what =
        group.length === 1
          ? `a piece of '${parts[0]}'`
          : `${group.length} pieces of ${list(parts)}`;
      return [
        {
          code: 'T3D_CONNECT_FAR',
          severity: 'error',
          part: near?.from.part ?? parts[0] ?? '',
          at,
          radius: Math.min(across / 2, 0.3) + 0.02,
          message: `${L}: ${what} (${cm(across)} across, at ${fmt(at)}) ${group.length === 1 ? 'hangs' : 'hang'} ${near ? `${cm(near.d)} clear of '${near.to.part}'` : 'clear of everything'}: what held them is gone or fell short at this LOD`,
          fix: near
            ? `at ${L} sink it ${cm(near.d)} into '${near.to.part}', keep what joins them, or drop it too${near.d <= CONTACT_EPS ? "; a gap by design is declared: connect: { as: 'rest' }" : ''}`
            : `at ${L} keep what joins it to the body, or drop it too`,
        },
      ];
    },
  );
}

const list = (parts: readonly string[]): string =>
  `${parts
    .slice(0, 4)
    .map((p) => `'${p}'`)
    .join(', ')}${parts.length > 4 ? ` +${parts.length - 4} parts` : ''}`;

export const connectionsFar: LodGate = (lods) => {
  const lod0 = lods.find((a) => a.lod === 0);
  const byDesign = gapsOf(lod0);
  return lods
    .filter((a) => a.lod !== 0)
    .flatMap((a) =>
      connectionFindings({ issues: farIssues(a, lod0, byDesign), ok: [] }).map((f) => ({
        ...f,
        gate: 'connections-far',
      })),
    );
};

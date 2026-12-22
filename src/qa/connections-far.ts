// Gate `connections-far` (LOD1 and LOD2, read beside LOD0). A far LOD drops the brackets, bolts and
// blends that joined things, or rounds a surface with fewer sides so that it leaves its neighbour:
// a lamp's globe hangs under its dome with daylight between. A far LOD may drop parts; what it
// keeps must touch. Only that is asked here: no contact area, no roots, no seams.
//   T3D_CONNECT_FAR — pieces stand clear of everything that holds them, wider than anyone can miss
// A gap that LOD0 shows as well (the shut line round a door whose hinge is dropped) is the design.
// Not judged: alpha-cut cards (leaves, fur), whose visible edge is in the texture; they count as
// held. Not seen: two pieces of one mesh that already stood apart at LOD0 count as new.

import { type CompiledAsset, type ConnectAs, dmath } from '../core/index.ts';
import { connectionFindings } from './connections.ts';
import { Union } from './connections-contacts.ts';
import { type ConnectIssue, cm, connectionOf, fmt } from './connections-declare.ts';
import { nearest, span } from './connections-island.ts';
import { assetShells, groupShells, type Shell } from './connections-shells.ts';
import { joinTouching } from './connections-touch.ts';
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

/** Tells whether LOD0 has that gap between the two parts as well. */
function gapsOf(near: CompiledAsset | undefined): (n: Near) => boolean {
  const parts = near ? groupShells(assetShells(near), (s) => s.part) : new Map<string, Shell[]>();
  const known = new Map<string, number>();
  return ({ from, to, d }) => {
    const [a, b] = [parts.get(from.part), parts.get(to.part)];
    if (from.part === to.part || !a || !b) return false;
    const key = [from.part, to.part].sort().join('\n');
    const was = known.get(key) ?? closest(a, b)?.d ?? 0;
    known.set(key, was);
    return was >= SAME * d;
  };
}

interface Loose {
  readonly group: Shell[];
  readonly near: Near | undefined;
}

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
  const ground =
    asset.medium === 'water'
      ? []
      : live.flatMap((s, i) => (s.bounds.min[2] <= CONTACT_EPS ? [i] : []));
  const main = live.reduce((m, s, i) => (s.area > (live[m]?.area ?? 0) ? i : m), 0);
  for (const i of ground.length > 0 ? ground : [main]) joined.join(i, ROOT);
  const cards = new Set(asset.parts.filter((p) => p.surface === 'cutout').map((p) => p.name));
  live.forEach((s, i) => {
    if (cards.has(s.part)) joined.join(i, ROOT);
  });
  const loose = live.map((s) => LOOSE.has(as.get(s.part) ?? 'welded'));
  const apart = joinTouching(live, loose, joined, allowed).flatMap(({ a, b, gap }): Near[] => [
    { from: a, to: b, d: gap },
    { from: b, to: a, d: gap },
  ]);
  let left = [...groupShells(live, (_, i) => joined.find(i))].flatMap(([id, group]): Loose[] =>
    id === joined.find(ROOT) ? [] : [{ group, near: undefined }],
  );
  let fresh: readonly Shell[] = live.filter((_, i) => joined.same(i, ROOT));
  // What joins may hold the next one: ask again, of the newly held only.
  while (left.length > 0 && fresh.length > 0) {
    const held = new Set(fresh);
    left = left.map(({ group, near }): Loose => {
      const mine = new Set(group);
      const found = [
        near,
        closest(group, fresh),
        ...apart.filter((n) => mine.has(n.from) && held.has(n.to)),
      ].flatMap((n) => (n ? [n] : []));
      return { group, near: found.sort((a, b) => a.d - b.d)[0] };
    });
    const joins = ({ near }: Loose): boolean => !!near && (near.d <= allowed || byDesign(near));
    fresh = left.filter(joins).flatMap((c) => c.group);
    left = left.filter((c) => !joins(c));
  }
  return left;
}

/** The pieces a far LOD keeps and leaves hanging. `lod0` tells which gaps are the design. */
export function farIssues(asset: CompiledAsset, lod0?: CompiledAsset): ConnectIssue[] {
  const free = new Set(
    asset.parts.filter((p) => connectionOf(asset, p).as === 'free').map((p) => p.name),
  );
  const live = assetShells(asset).filter((s) => s.area > 1e-9 && !free.has(s.part));
  if (live.length === 0) return [];
  const size = diagonal(live);
  const pieces = groupShells(live, (s) => s.part);
  const L = `LOD${asset.lod}`;
  return looseClusters(asset, live, farGap(size, asset.lod), gapsOf(lod0)).flatMap(
    ({ group, near }): ConnectIssue[] => {
      const { at, size: across } = span(group);
      // Smaller than a pixel when this LOD appears: nobody sees whether it touches.
      if (across < pixelAt(size, asset.lod)) return [];
      const parts = [...new Set(group.map((s) => s.part))];
      // A whole part adrift alone is the floating-parts gate's finding.
      const whole = parts.length === 1 && pieces.get(parts[0] ?? '')?.length === group.length;
      if (whole && (!near || near.d > CONTACT_EPS)) return [];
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
            ? `at ${L} sink it ${cm(near.d)} into '${near.to.part}', keep what joins them, or drop it too; a gap by design is declared: connect: { as: 'rest' } within ${cm(CONTACT_EPS)}, { as: 'free', why } beyond`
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
  return lods
    .filter((a) => a.lod !== 0)
    .flatMap((a) =>
      connectionFindings({ issues: farIssues(a, lod0), ok: [] }).map((f) => ({
        ...f,
        gate: 'connections-far',
      })),
    );
};

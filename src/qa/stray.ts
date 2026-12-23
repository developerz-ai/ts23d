// Gate `stray-vertex`: a vertex so far out that it cannot be meant: a centimetre written as a metre
// twice over, a division by almost nothing. One such corner spans triangles across the whole world,
// ruins the bounds every reader frames the asset by, and drags the volume a moving part sweeps out
// to where no two things can be told apart. The clash gate skips a mover this reports.

import { type Mesh, type Part, type Vec3, worldMeshes, worldTransforms } from '../core/index.ts';
import type { Finding, Gate } from './types.ts';

/** Farthest a vertex may lie from the asset's origin, metres: 32-bit coordinates step by 1 mm there,
 *  as coarse as the gaps QA judges. A landscape 30 km across fits. */
const FAR = 16_384;
/** Farthest what turns may reach from its pivot, metres, along its axis as well: the sweep is cut in
 *  4,096 slabs there (clash-sweep.ts), which are a quarter of a metre deep by then. */
const SWING = 1000;

/** What slides goes nowhere near its pivot, and a tread stays in its own outline. */
const turns = (p: Part): boolean =>
  p.motion !== null && p.motion.kind !== 'slide' && p.motion.kind !== 'tread';

/** The vertex of a mesh farthest from `at`. One that is no number is passed over: `non-finite`
 *  reports it. */
function farthestVertex(m: Mesh, at: Vec3): { vertex: number; away: number } {
  const P = m.positions;
  let vertex = -1;
  let most = -1;
  for (let i = 0; i + 2 < P.length; i += 3) {
    const [x, y, z] = [(P[i] ?? 0) - at[0], (P[i + 1] ?? 0) - at[1], (P[i + 2] ?? 0) - at[2]];
    const d = x * x + y * y + z * z;
    if (d > most && d < Infinity) {
      most = d;
      vertex = i / 3;
    }
  }
  return { vertex, away: Math.sqrt(Math.max(0, most)) };
}

/** Whether all that `root` carries can be swept: within SWING of the pivot `at` when it turns, of
 *  FAR from the origin when it slides. A corner that is no number is not. */
export const sweepable = ({ positions: P }: Mesh, root: Part, pivot: Vec3): boolean => {
  const [at, most]: [Vec3, number] = turns(root) ? [pivot, SWING] : [[0, 0, 0], FAR];
  for (let i = 0; i + 2 < P.length; i += 3) {
    const [x, y, z] = [(P[i] ?? 0) - at[0], (P[i + 1] ?? 0) - at[1], (P[i + 2] ?? 0) - at[2]];
    if (!(x * x + y * y + z * z <= most * most)) return false;
  }
  return true;
};

/** The parts that turn `name` with them, itself first: each sweeps it. */
function moversOf(byName: ReadonlyMap<string, Part>, name: string): string[] {
  const out: string[] = [];
  for (let p = byName.get(name); p; p = p.parent ? byName.get(p.parent) : undefined)
    if (turns(p)) out.push(p.name);
  return out;
}

const metres = (d: number): string => (d < 1e6 ? `${Math.round(d)}` : d.toExponential(1));

export const strayVertices: Gate = (asset): Finding[] => {
  const meshes = worldMeshes(asset.parts);
  const xf = worldTransforms(asset.parts);
  const byName = new Map(asset.parts.map((p) => [p.name, p]));
  return [...meshes].flatMap(([part, mesh]): Finding[] => {
    const still = farthestVertex(mesh, [0, 0, 0]);
    const wild = still.away > FAR;
    const movers = moversOf(byName, part);
    let found = still;
    const mover = wild
      ? movers[0]
      : movers.find((m) => {
          found = farthestVertex(mesh, xf.get(m)?.origin ?? [0, 0, 0]);
          return found.away > SWING;
        });
    if (!wild && mover === undefined) return [];
    const { vertex, away } = found;
    const skipped = movers.some(
      (m) => farthestVertex(mesh, xf.get(m)?.origin ?? [0, 0, 0]).away > SWING,
    );
    const at = [0, 1, 2].map((k) => +(mesh.positions[vertex * 3 + k] ?? 0).toPrecision(6));
    const from = wild ? 'the origin' : `the pivot of '${mover}', which it moves with`;
    return [
      {
        gate: 'stray-vertex',
        code: 'T3D_QA_STRAY_VERTEX',
        part,
        message: `vertex ${vertex} of '${part}' lies at [${at.join(', ')}], ${metres(away)} m from ${from} (at most ${wild ? FAR : SWING})`,
        fix: `units are metres: look for a value in millimetres, a scale applied twice or a division by almost nothing where '${part}' is built${wild ? '' : `; what is meant to turn there, far along the axis, wants its pivot beside it`}${skipped ? '; clashes are not judged for what moves until it is gone' : ''}`,
      },
    ];
  });
};

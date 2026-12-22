// What one joint bends: the blend band round it (triangles whose vertices straddle the 2–98 %
// share the bone moves) and the zone the band can run into, measured at rest once and posed for
// every extreme of the joint. Only the zone's own vertices are skinned. The measures and their
// limits are deform.ts's.

import {
  type Armature,
  dmath,
  type Mesh,
  type Quat,
  SKIN_INFLUENCES,
  type Vec3,
} from '../core/index.ts';
import { inverseBind, poseJoints, skinPositions } from '../passes/index.ts';
import { MID_SUFFIX } from './chain-bones.ts';
import { SelfCrossings } from './self-intersect.ts';

/** Least |Σ signed| ÷ Σ |tetrahedra| for the band's volume to be read at all. */
export const READABLE = 0.25;
/** Which band edge the stretch is read at (sorted by stretch). */
export const STRETCH_PERCENTILE = 0.99;
/** Band: share of a vertex the posed bone moves. */
const BAND: readonly [number, number] = [0.02, 0.98];
/** The zone reaches this many band radii from the joint. */
const ZONE = 1.5;

export interface PoseDeform {
  readonly volume: number;
  readonly stretch: number;
  /** Triangle pairs of the zone that cross in the pose, beyond those that cross at rest. */
  readonly crossings: number;
  readonly zone: number;
}

/** A skinned mesh at rest, with what every joint on it asks for. */
export class RestSkin {
  readonly mesh: Mesh;
  readonly sk: Armature;
  readonly weld: Int32Array;
  readonly ibm: Float32Array;
  private crossed: number[] | null = null;

  constructor(mesh: Mesh, sk: Armature, weld: Int32Array) {
    this.mesh = mesh;
    this.sk = sk;
    this.weld = weld;
    this.ibm = inverseBind(sk);
  }

  /** Crossing pairs at rest whose two triangles are both in the zone. */
  crossingsIn(zone: Uint8Array): number {
    this.crossed ??= new SelfCrossings(this.mesh.positions, this.mesh.indices, this.weld).at();
    let n = 0;
    for (let i = 0; i < this.crossed.length; i += 2)
      if (zone[this.crossed[i] ?? 0] && zone[this.crossed[i + 1] ?? 0]) n++;
    return n;
  }
}

/** Share of each vertex `bone` moves: its subtree's weight, plus half its helper's. */
function moved(m: Mesh, sk: Armature, bone: string): Float32Array {
  const parent = new Map(sk.bones.map((b) => [b.name, b.parent]));
  const share = sk.bones.map((b) => {
    if (b.name === `${bone}${MID_SUFFIX}`) return 0.5;
    for (let n: string | undefined = b.name; n !== undefined; n = parent.get(n))
      if (n === bone) return 1;
    return 0;
  });
  const n = m.positions.length / 3;
  const out = new Float32Array(n);
  for (let v = 0; v < n; v++)
    for (let s = 0; s < SKIN_INFLUENCES; s++) {
      const k = share[m.joints?.[v * SKIN_INFLUENCES + s] ?? -1] ?? 0;
      out[v] = (out[v] ?? 0) + k * (m.weights?.[v * SKIN_INFLUENCES + s] ?? 0);
    }
  return out;
}

/** Signed volume of the tetrahedron of a triangle (vertices a, b, c) and the point o. */
function tet(P: Float32Array, a: number, b: number, c: number, o: Vec3): number {
  const ax = (P[a * 3] ?? 0) - o[0];
  const ay = (P[a * 3 + 1] ?? 0) - o[1];
  const az = (P[a * 3 + 2] ?? 0) - o[2];
  const bx = (P[b * 3] ?? 0) - o[0];
  const by = (P[b * 3 + 1] ?? 0) - o[1];
  const bz = (P[b * 3 + 2] ?? 0) - o[2];
  const cx = (P[c * 3] ?? 0) - o[0];
  const cy = (P[c * 3 + 1] ?? 0) - o[1];
  const cz = (P[c * 3 + 2] ?? 0) - o[2];
  return (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
}

const edgeLength = (P: Float32Array, a: number, b: number): number =>
  dmath.hypot(
    (P[a * 3] ?? 0) - (P[b * 3] ?? 0),
    (P[a * 3 + 1] ?? 0) - (P[b * 3 + 1] ?? 0),
    (P[a * 3 + 2] ?? 0) - (P[b * 3 + 2] ?? 0),
  );

export class JointBand {
  private readonly skin: RestSkin;
  private readonly centre: Vec3;
  /** The zone's triangles as a mesh of their own, and which of the skin's they are. */
  private readonly part: Mesh;
  private readonly crossings: SelfCrossings;
  private readonly inZone: Uint8Array;
  private readonly zone: number;
  /** Vertices of the band's triangles in `part`, three each, and the edges' rest lengths. */
  private readonly band: Uint32Array;
  private readonly lengths: Float64Array;
  private readonly rest: number;
  private readonly readable: boolean;
  private restCrossings = -1;

  /** The band of `bone`, or null when no triangle joins what it moves to what it leaves: nothing
   *  deforms (shells it moves whole are rigid; whether they clear each other is the clip gates'
   *  question). */
  static of(skin: RestSkin, bone: string): JointBand | null {
    const { mesh, sk } = skin;
    const w = moved(mesh, sk, bone);
    const T = mesh.indices;
    const band: number[] = [];
    for (let t = 0; t < T.length; t += 3) {
      const [a, b, c] = [w[T[t] ?? 0] ?? 0, w[T[t + 1] ?? 0] ?? 0, w[T[t + 2] ?? 0] ?? 0];
      // Straddles the band: also the seam triangle of a hard 0/1 split, which has no vertex in it.
      if (Math.min(a, b, c) < BAND[1] && Math.max(a, b, c) > BAND[0])
        band.push(T[t] ?? 0, T[t + 1] ?? 0, T[t + 2] ?? 0);
    }
    const made = new JointBand(
      skin,
      sk.bones.find((b) => b.name === bone)?.head ?? [0, 0, 0],
      band,
    );
    return made.lengths.some((l) => l > 1e-6) ? made : null;
  }

  private constructor(skin: RestSkin, centre: Vec3, band: readonly number[]) {
    this.skin = skin;
    this.centre = centre;
    const { positions: R, indices: T, joints, weights } = skin.mesh;
    const away = (v: number): number =>
      dmath.hypot(
        (R[v * 3] ?? 0) - centre[0],
        (R[v * 3 + 1] ?? 0) - centre[1],
        (R[v * 3 + 2] ?? 0) - centre[2],
      );
    this.lengths = new Float64Array(band.length);
    let rest = 0;
    let gross = 0;
    let reach = 0;
    for (let i = 0; i < band.length; i += 3) {
      const tri = [band[i] ?? 0, band[i + 1] ?? 0, band[i + 2] ?? 0] as const;
      const t0 = tet(R, ...tri, centre);
      rest += t0;
      gross += Math.abs(t0);
      for (let e = 0; e < 3; e++) {
        this.lengths[i + e] = edgeLength(R, tri[e] ?? 0, tri[(e + 1) % 3] ?? 0);
        reach = Math.max(reach, away(tri[e] ?? 0));
      }
    }
    this.rest = rest;
    // A band that wraps the joint centre (a single ring round a coarse tube's knee) has a signed
    // volume made of cancelling halves: its ratio says nothing. Read volume only where the band
    // encloses at least a quarter of its gross volume.
    this.readable = Math.abs(rest) >= gross * READABLE;
    // The zone, renumbered: its vertices are the only ones the poses skin.
    const own = new Int32Array(R.length / 3).fill(-1);
    const from: number[] = [];
    const renumber = (v: number): number => {
      if ((own[v] ?? -1) < 0) own[v] = from.push(v) - 1;
      return own[v] ?? 0;
    };
    this.inZone = new Uint8Array(T.length / 3);
    const zone: number[] = [];
    for (let t = 0; t < T.length / 3; t++) {
      if (!(away(T[t * 3] ?? 0) < reach * ZONE)) continue;
      this.inZone[t] = 1;
      for (let c = 0; c < 3; c++) zone.push(renumber(T[t * 3 + c] ?? 0));
    }
    this.zone = zone.length / 3;
    this.band = Uint32Array.from(band, renumber);
    const pick = <T extends Float32Array | Uint16Array>(src: ArrayLike<number>, out: T): T => {
      const stride = out.length / from.length;
      for (let i = 0; i < out.length; i++)
        out[i] = src[(from[Math.floor(i / stride)] ?? 0) * stride + (i % stride)] ?? 0;
      return out;
    };
    const none = new Float32Array(0);
    const n = from.length * SKIN_INFLUENCES;
    this.part = {
      positions: pick(R, new Float32Array(from.length * 3)),
      normals: none,
      uvs: none,
      colors: none,
      indices: Uint32Array.from(zone),
      joints: pick(joints ?? none, new Uint16Array(n)),
      weights: pick(weights ?? none, new Float32Array(n)),
    };
    this.crossings = new SelfCrossings(
      this.part.positions,
      this.part.indices,
      Int32Array.from(from, (v) => skin.weld[v] ?? v),
    );
  }

  /** The band in one pose of the skeleton. */
  pose(rotation: ReadonlyMap<string, Quat>): PoseDeform {
    const { sk, ibm } = this.skin;
    const posed = skinPositions(this.part, poseJoints(sk, rotation), ibm);
    const { band, lengths } = this;
    let now = 0;
    const ratios = new Float64Array(lengths.length);
    let edges = 0;
    for (let i = 0; i < band.length; i += 3) {
      const tri = [band[i] ?? 0, band[i + 1] ?? 0, band[i + 2] ?? 0] as const;
      now += tet(posed, ...tri, this.centre);
      for (let e = 0; e < 3; e++) {
        const r0 = lengths[i + e] ?? 0;
        if (r0 > 1e-6) ratios[edges++] = edgeLength(posed, tri[e] ?? 0, tri[(e + 1) % 3] ?? 0) / r0;
      }
    }
    // The 99th percentile: a sliver edge the sculpt mesher left may stretch alone; a smear doesn't.
    const sorted = ratios.subarray(0, edges).sort();
    const stretch = sorted[Math.floor((edges - 1) * STRETCH_PERCENTILE)] ?? 1;
    return {
      volume: this.readable ? now / this.rest : 1,
      stretch,
      crossings: this.newCrossings(posed),
      zone: this.zone,
    };
  }

  private newCrossings(posed: Float32Array): number {
    const now = this.crossings.at(posed).length / 2;
    if (now === 0) return 0;
    if (this.restCrossings < 0) this.restCrossings = this.skin.crossingsIn(this.inZone);
    return Math.max(0, now - this.restCrossings);
  }
}

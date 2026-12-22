// Rock at its real grain. A strip row holds 22 usable texels on the 2048² sheet, so whatever it paints
// is only sharp up close if the row stands for little rock, a third of a metre and not a whole one;
// but then `projectStripUV` folds it several times inside one triangle and mirrors it every band. Here
// the surface is cut into ribbons instead: neighbouring faces that lie along one direction and fit
// together inside one row. Each ribbon takes its own place along the strip, so nothing folds, nothing
// repeats side by side, and a grain without direction hides where ribbons meet. Big features (blocks,
// stains, dust) belong to the geometry and the vertex colour, which carry them at any distance.

import { type Mesh, mappedOnto, type Rng, type StripId, stripRect } from '@developerz.ai/ts23d';
import { STRIP_INSET } from './strip-inset.ts';

/** Plan coordinates by the axis a face looks along, and which of the two runs up the strip. */
const PLANES: readonly (readonly [number, number])[] = [
  [1, 2],
  [2, 1],
  [0, 2],
  [2, 0],
  [0, 1],
  [1, 0],
];

interface Ribbon {
  /** Index into `PLANES`. */
  readonly plane: number;
  lo: number;
  hi: number;
}

/**
 * `m` mapped onto `strip` at true scale: every face lies whole inside one row (a face taller than the
 * row's `band` metres takes the row magnified, its texels still square). Vertices are split where
 * ribbons meet; positions, normals and colours stay. `map`: metres of rock one strip metre stands for,
 * where the strip is painted at map scale (materials.ts `MAP`).
 */
export function ribbonUV(m: Mesh, strip: StripId, band: number, rng: Rng, map = 1): Mesh {
  const P = m.positions;
  const faces = m.indices.length / 3;
  const corner = (f: number, k: number): number => m.indices[f * 3 + k] ?? 0;
  const span = (f: number, plane: number): readonly [number, number] => {
    const up = PLANES[plane]?.[1] ?? 2;
    const [a, b, c] = [0, 1, 2].map((k) => P[corner(f, k) * 3 + up] ?? 0);
    return [Math.min(a ?? 0, b ?? 0, c ?? 0), Math.max(a ?? 0, b ?? 0, c ?? 0)];
  };
  // Each face lies in the plane it looks out of, turned so that it stands as low as it can.
  const planeOf = new Uint8Array(faces);
  /** Which way along that axis it looks: over a sharp crest two faces lie on one place of the plane. */
  const back = new Uint8Array(faces);
  for (let f = 0; f < faces; f++) {
    const at = (k: number, c: number): number => P[corner(f, k) * 3 + c] ?? 0;
    const n = [0, 1, 2].map((c) => {
      const [i, j] = [(c + 1) % 3, (c + 2) % 3];
      return (
        (at(1, i) - at(0, i)) * (at(2, j) - at(0, j)) -
        (at(1, j) - at(0, j)) * (at(2, i) - at(0, i))
      );
    });
    const [x = 0, y = 0, z = 0] = n.map(Math.abs);
    const axis = z >= x && z >= y ? 2 : x >= y ? 0 : 1;
    const [a, b] = [span(f, axis * 2), span(f, axis * 2 + 1)];
    back[f] = (n[axis] ?? 0) < 0 ? 1 : 0;
    planeOf[f] = axis * 2 + (a[1] - a[0] <= b[1] - b[0] ? 0 : 1);
  }
  const next = neighbours(m);
  const ribbon = new Int32Array(faces).fill(-1);
  const ribbons: Ribbon[] = [];
  for (let seed = 0; seed < faces; seed++) {
    if ((ribbon[seed] ?? -1) >= 0) continue;
    const plane = planeOf[seed] ?? 0;
    const [lo, hi] = span(seed, plane);
    const r: Ribbon = { plane, lo, hi };
    const id = ribbons.push(r) - 1;
    ribbon[seed] = id;
    const queue = [seed];
    for (let q = 0; q < queue.length; q++)
      for (let k = 0; k < 3; k++) {
        const f = next[(queue[q] ?? 0) * 3 + k] ?? -1;
        if (f < 0 || (ribbon[f] ?? 0) >= 0 || Math.floor((planeOf[f] ?? 0) / 2) !== plane >> 1)
          continue;
        if (back[f] !== back[seed]) continue;
        const [a, b] = span(f, plane);
        if (Math.max(r.hi, b) - Math.min(r.lo, a) > band) continue;
        [r.lo, r.hi] = [Math.min(r.lo, a), Math.max(r.hi, b)];
        ribbon[f] = id;
        queue.push(f);
      }
  }
  const rect = stripRect(strip);
  const place = ribbons.map((r) => {
    const tall = r.hi - r.lo;
    const big = Math.max(1, tall / band);
    return { r, big, u: rng.next(), v: rng.next() * (1 - Math.min(1, tall / (band * big))) };
  });
  const copy = new Map<number, number>();
  const src: number[] = [];
  const uvs: number[] = [];
  const indices = new Uint32Array(m.indices.length);
  for (let f = 0; f < faces; f++) {
    const at = place[ribbon[f] ?? 0];
    if (!at) continue;
    const [across = 0, up = 2] = PLANES[at.r.plane] ?? [];
    for (let k = 0; k < 3; k++) {
      const v = corner(f, k);
      const key = v * ribbons.length + (ribbon[f] ?? 0);
      let id = copy.get(key);
      if (id === undefined) {
        id = src.length;
        copy.set(key, id);
        src.push(v);
        const share = at.v + ((P[v * 3 + up] ?? 0) - at.r.lo) / (band * at.big);
        uvs.push(
          rect.u0 +
            ((P[v * 3 + across] ?? 0) / (rect.metres * map * at.big) + at.u) * (rect.u1 - rect.u0),
          rect.v0 + (rect.v1 - rect.v0) * (STRIP_INSET + share * (1 - 2 * STRIP_INSET)),
        );
      }
      indices[f * 3 + k] = id;
    }
  }
  const pick = (a: Float32Array): Float32Array =>
    Float32Array.from(
      { length: src.length * 3 },
      (_, i) => a[(src[Math.floor(i / 3)] ?? 0) * 3 + (i % 3)] ?? 0,
    );
  return mappedOnto(
    {
      ...m,
      positions: pick(P),
      normals: pick(m.normals),
      colors: pick(m.colors),
      uvs: Float32Array.from(uvs),
      indices,
    },
    strip,
  );
}

/** Per face corner k, the face across the edge k → k + 1, or −1. Vertices at one point count as one. */
function neighbours(m: Mesh): Int32Array {
  const P = m.positions;
  const at = new Map<string, number>();
  const weld = Int32Array.from({ length: P.length / 3 }, (_, i) => {
    const key = `${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`;
    const id = at.get(key) ?? at.size;
    at.set(key, id);
    return id;
  });
  const out = new Int32Array(m.indices.length).fill(-1);
  const open = new Map<number, number>();
  for (let e = 0; e < m.indices.length; e++) {
    const f = Math.floor(e / 3);
    const a = weld[m.indices[e] ?? 0] ?? 0;
    const b = weld[m.indices[f * 3 + ((e + 1) % 3)] ?? 0] ?? 0;
    const key = Math.min(a, b) * at.size + Math.max(a, b);
    const other = open.get(key);
    if (other === undefined) open.set(key, e);
    else {
      out[e] = Math.floor(other / 3);
      out[other] = f;
      open.delete(key);
    }
  }
  return out;
}

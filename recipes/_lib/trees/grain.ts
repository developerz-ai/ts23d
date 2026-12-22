// Which way the painted grain runs on a mesh: the check that would have caught bark lying in rings
// round every trunk. The bark strips are painted with their fissures along V, so on a limb the way V
// grows across the surface has to be the way the limb runs.

import {
  cross,
  dot,
  length,
  type Mesh,
  normalize,
  type StripId,
  scale,
  stripRect,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';

/** Metres of surface one row may be drawn out over (it is painted at 1 m): beyond, bark is stripes. */
const DRAWN_OUT = 3;

/**
 * Share (0..1, by area) of the faces on `strip` whose grain lies within 20° of `along` and is not drawn
 * out of a sliver of the row, or of a single line of it. Faces square to `along` (cut ends) have no such
 * direction and are left out; NaN when nothing is on the strip.
 */
export function grainShare(m: Mesh, strip: StripId, along: Vec3): number {
  const band = stripRect(strip);
  const axis = normalize(along);
  const at = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  let [good, all] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const uv = ids.map((i) => [m.uvs[i * 2] ?? 0, m.uvs[i * 2 + 1] ?? 0] as const);
    if (uv.some(([, v]) => v < band.v0 || v > band.v1)) continue;
    const [a, b, c] = ids.map(at);
    const [ta, tb, tc] = uv;
    if (!a || !b || !c || !ta || !tb || !tc) continue;
    const [p, q] = [sub(b, a), sub(c, a)];
    const n = cross(p, q);
    if (length(n) < 1e-12 || Math.abs(dot(normalize(n), axis)) > 0.9) continue;
    // Along the surface, the way in which U stands still: the direction V grows in.
    const grain = sub(scale(p, tc[0] - ta[0]), scale(q, tb[0] - ta[0]));
    const rows = Math.abs(
      ((tc[0] - ta[0]) * (tb[1] - ta[1]) - (tb[0] - ta[0]) * (tc[1] - ta[1])) / (band.v1 - band.v0),
    );
    const w = length(n) / 2;
    all += w;
    if (length(grain) < 1e-12 || length(grain) > DRAWN_OUT * rows) continue;
    if (Math.abs(dot(normalize(grain), axis)) > 0.94) good += w;
  }
  return good / all;
}

/** Share (0..1, by area) of the bark on `m` drawn out along its grain over more than `times` its length. */
export function drawnOut(m: Mesh, strip: StripId, times: number): number {
  const band = stripRect(strip);
  const at = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  let [bad, all] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [i, j, k] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const uv = (v: number, c: 0 | 1): number => m.uvs[v * 2 + c] ?? 0;
    if ([i, j, k].some((v) => uv(v, 1) < band.v0 || uv(v, 1) > band.v1)) continue;
    const [p, q] = [sub(at(j), at(i)), sub(at(k), at(i))];
    const [u1, u2] = [uv(j, 0) - uv(i, 0), uv(k, 0) - uv(i, 0)];
    const [v1, v2] = [uv(j, 1) - uv(i, 1), uv(k, 1) - uv(i, 1)];
    // A row is painted at 1 m: metres of limb that one row's worth of V covers.
    const metres = length(sub(scale(p, u2), scale(q, u1)));
    const rows = Math.abs(u2 * v1 - u1 * v2) / (band.v1 - band.v0);
    const w = length(cross(p, q)) / 2;
    all += w;
    // On one line of the row, or one texel, there is no length of bark to compare: all drawn out.
    if (rows < 1e-9 || metres > times * rows) bad += w;
  }
  return bad / all;
}

// What an engine would not draw: it culls the back of every face, so wherever the nearest surface
// shows its back, the player looks through it. A renderer that draws both sides hides exactly that,
// and so does a lathe profile mirrored for the far side of an axle, which reads backwards there.
// Seen in parallel projection from above the horizon (what stands on the ground may lack its base); for
// tests.

import { type CompiledAsset, dmath, type Vec3, worldMeshes } from '@developerz.ai/ts23d';

/** Bearings and elevations, degrees: all round, near eye level and steeper. */
const VIEWS: readonly (readonly [number, number])[] = [
  [20, 10],
  [80, 30],
  [140, 10],
  [200, 30],
  [260, 10],
  [320, 30],
];
/** Closer than this in depth (metres), a front wins over a back: the two sides of one sheet. */
const TIE = 2e-3;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Where the row `y` enters and leaves a triangle. */
function rowOf(t: readonly Vec3[], y: number): [number, number] {
  let [from, to] = [Infinity, -Infinity];
  t.forEach((a, k) => {
    const b = t[(k + 1) % 3] ?? a;
    if ((y < a[1] && y < b[1]) || (y > a[1] && y > b[1]) || a[1] === b[1]) return;
    const x = a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
    from = Math.min(from, x);
    to = Math.max(to, x);
  });
  return [from, to];
}

/** Square metres of back in the worst view, by part name; `pixel` metres per sample. */
export function backsSeen(asset: CompiledAsset, pixel: number): Map<string, number> {
  // Cutouts are drawn from both sides, and glass is seen through.
  const parts = [...worldMeshes(asset.parts)].filter(
    ([name]) => !asset.parts.find((p) => p.name === name)?.surface,
  );
  const worst = new Map<string, number>();
  for (const [azimuth, elevation] of VIEWS) {
    const [a, e] = [(azimuth * Math.PI) / 180, (elevation * Math.PI) / 180];
    const [ca, sa, ce, se] = [dmath.cos(a), dmath.sin(a), dmath.cos(e), dmath.sin(e)];
    const axes: readonly Vec3[] = [
      [-sa / pixel, ca / pixel, 0],
      [(-ca * se) / pixel, (-sa * se) / pixel, ce / pixel],
      [ca * ce, sa * ce, se],
    ];
    const seen = parts.map(([name, mesh]) => ({
      name,
      mesh,
      at: Array.from({ length: mesh.positions.length / 3 }, (_, i): Vec3 => {
        const p = mesh.positions.subarray(i * 3, i * 3 + 3);
        const v: Vec3 = [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];
        const [x, y, z] = axes.map((k) => dot(v, k));
        return [x ?? 0, y ?? 0, z ?? 0];
      }),
    }));
    const [lo, hi] = [
      [Infinity, Infinity],
      [-Infinity, -Infinity],
    ];
    for (const { at } of seen)
      for (const v of at)
        for (const k of [0, 1] as const) {
          lo[k] = Math.min(lo[k] ?? 0, v[k]);
          hi[k] = Math.max(hi[k] ?? 0, v[k]);
        }
    const [left, low] = [Math.floor(lo[0] ?? 0), Math.floor(lo[1] ?? 0)];
    const wide = Math.ceil(hi[0] ?? 0) - left + 1;
    const high = Math.ceil(hi[1] ?? 0) - low + 1;
    const front = new Float32Array(wide * high).fill(-Infinity);
    const back = new Float32Array(wide * high).fill(-Infinity);
    /** Which part shows that back. */
    const whose = new Int32Array(wide * high).fill(-1);
    seen.forEach(({ mesh, at }, part) => {
      for (let t = 0; t < mesh.indices.length; t += 3) {
        const [p, q, r] = [0, 1, 2].map((k) => at[mesh.indices[t + k] ?? 0]);
        if (!p || !q || !r) continue;
        const area = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
        if (Math.abs(area) < 1e-9) continue;
        const [y0, y1] = [Math.ceil(Math.min(p[1], q[1], r[1])), Math.max(p[1], q[1], r[1])];
        // Depth is linear across the triangle: `gx` metres a pixel along a row.
        const gx = ((q[2] - p[2]) * (r[1] - p[1]) - (r[2] - p[2]) * (q[1] - p[1])) / area;
        const gy = ((r[2] - p[2]) * (q[0] - p[0]) - (q[2] - p[2]) * (r[0] - p[0])) / area;
        const side = area > 0 ? front : back;
        for (let y = y0; y <= y1; y++) {
          const [x0, x1] = rowOf([p, q, r], y);
          for (let x = Math.ceil(x0); x <= x1; x++) {
            const depth = p[2] + (x - p[0]) * gx + (y - p[1]) * gy;
            const i = (y - low) * wide + x - left;
            if (depth <= (side[i] ?? 0)) continue;
            side[i] = depth;
            if (area < 0) whose[i] = part;
          }
        }
      }
    });
    const here = new Map<string, number>();
    whose.forEach((part, i) => {
      const name = seen[part]?.name;
      if (name && (back[i] ?? 0) > (front[i] ?? 0) + TIE)
        here.set(name, (here.get(name) ?? 0) + pixel * pixel);
    });
    for (const [name, m2] of here) worst.set(name, Math.max(worst.get(name) ?? 0, m2));
  }
  return worst;
}

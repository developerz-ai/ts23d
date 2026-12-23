// Do the faces of an open shell look towards its own middle? A long shell is judged as if it were no
// longer than it is wide: along a pipe the middle is far off to either side of most faces, and none
// of them seems to look at it. A bent one, whose middle is in the open, by the volume it goes round.

import type { Vec3 } from '../core/index.ts';
import type { Shell } from './connections-shells.ts';
import { tubeLooksInward } from './shell-sense.ts';

/** Mean lean of the faces towards the shell's middle, −1 … 1 (a ball drawn from within has −1). A
 *  flat sheet has 0; a dish passes this at a depth of about 6 % of its width. */
const LEAN = -0.15;
/** How far the faces stand from the middle on average, over √area: under it the shell is flat, and
 *  which way it leans is rounding. */
const DEEP = 0.01;
/** Smallest shell judged, m² of skin: a square centimetre. */
const SMALL = 1e-4;
/** Share of the skin that faces one way over all, under which it goes round something. A bucket as
 *  deep as it is wide has a fifth, a sheet all of it. */
const ROUND = 0.5;

/** How the faces of a shell stand to its middle, summed over them. */
interface Lean {
  /** Twice the area times how far the face looks away from the middle, m³. */
  readonly sum: number;
  /** The most that could be: every face square to its line from the middle. */
  readonly most: number;
  /** Twice the area, m². */
  readonly twice: number;
  /** The same with a direction: what is left of it when faces look all ways. */
  readonly facing: number;
}

/** The lean of a shell's faces once it is drawn together along the unit vector `v`, by the share
 *  `less` of its length. */
function leanOf(s: Shell, [vx, vy, vz]: Vec3, less: number): Lean {
  const P = s.mesh.positions;
  const [cx, cy, cz] = s.centroid;
  const at = new Float64Array(9);
  const c = (k: number): number => at[k] ?? 0;
  let sum = 0;
  let most = 0;
  let twice = 0;
  let fx = 0;
  let fy = 0;
  let fz = 0;
  for (let i = 0; i < P.length; i += 9) {
    for (let k = 0; k < 9; k += 3) {
      const x = (P[i + k] ?? 0) - cx;
      const y = (P[i + k + 1] ?? 0) - cy;
      const z = (P[i + k + 2] ?? 0) - cz;
      const by = less * (x * vx + y * vy + z * vz);
      at[k] = x - by * vx;
      at[k + 1] = y - by * vy;
      at[k + 2] = z - by * vz;
    }
    const ux = c(3) - c(0);
    const uy = c(4) - c(1);
    const uz = c(5) - c(2);
    const wx = c(6) - c(0);
    const wy = c(7) - c(1);
    const wz = c(8) - c(2);
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    const x = c(0) + (ux + wx) / 3;
    const y = c(1) + (uy + wy) / 3;
    const z = c(2) + (uz + wz) / 3;
    const size = Math.sqrt(nx * nx + ny * ny + nz * nz);
    sum += nx * x + ny * y + nz * z;
    most += size * Math.sqrt(x * x + y * y + z * z);
    twice += size;
    fx += nx;
    fy += ny;
    fz += nz;
  }
  return { sum, most, twice, facing: Math.sqrt(fx * fx + fy * fy + fz * fz) };
}

const leansIn = ({ sum, most, twice }: Lean): boolean =>
  sum < LEAN * most && -sum / twice > DEEP * Math.sqrt(twice / 2);

/** The longest way of a shell, and how much shorter it would have to be to be no longer than wide:
 *  a share, 0 for what is not longer. */
function longest(s: Shell): { way: Vec3; less: number } {
  const P = s.mesh.positions;
  const [cx, cy, cz] = s.centroid;
  // Second moments of the skin: exact for flat faces, however they are cut.
  let xx = 0;
  let yy = 0;
  let zz = 0;
  let xy = 0;
  let yz = 0;
  let zx = 0;
  for (let i = 0; i < P.length; i += 9) {
    const ax = (P[i] ?? 0) - cx;
    const ay = (P[i + 1] ?? 0) - cy;
    const az = (P[i + 2] ?? 0) - cz;
    const bx = (P[i + 3] ?? 0) - cx;
    const by = (P[i + 4] ?? 0) - cy;
    const bz = (P[i + 5] ?? 0) - cz;
    const dx = (P[i + 6] ?? 0) - cx;
    const dy = (P[i + 7] ?? 0) - cy;
    const dz = (P[i + 8] ?? 0) - cz;
    const nx = (by - ay) * (dz - az) - (bz - az) * (dy - ay);
    const ny = (bz - az) * (dx - ax) - (bx - ax) * (dz - az);
    const nz = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    const size = Math.sqrt(nx * nx + ny * ny + nz * nz);
    const x = ax + bx + dx;
    const y = ay + by + dy;
    const z = az + bz + dz;
    xx += size * (ax * ax + bx * bx + dx * dx + x * x);
    yy += size * (ay * ay + by * by + dy * dy + y * y);
    zz += size * (az * az + bz * bz + dz * dz + z * z);
    xy += size * (ax * ay + bx * by + dx * dy + x * y);
    yz += size * (ay * az + by * bz + dy * dz + y * z);
    zx += size * (az * ax + bz * bx + dz * dx + z * x);
  }
  // Going there over and over, from its box's longest side, a little off to be square to nothing.
  const { min, max } = s.bounds;
  const wide = [0, 1, 2].map((k) => (max[k] ?? 0) - (min[k] ?? 0));
  const [x0 = 0, y0 = 0, z0 = 0] = wide.map((w) => (w === Math.max(...wide) ? 1 : 0.01));
  let way: Vec3 = [x0, y0, z0];
  let along = 0;
  for (let n = 0; n < 40; n++) {
    const [x, y, z] = way;
    const to = [xx * x + xy * y + zx * z, xy * x + yy * y + yz * z, zx * x + yz * y + zz * z];
    const [tx = 0, ty = 0, tz = 0] = to;
    along = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (!(along > 0)) return { way, less: 0 };
    way = [tx / along, ty / along, tz / along];
  }
  const across = Math.max(0, xx + yy + zz - along);
  return { way, less: across < along ? 1 - Math.sqrt(across / along) : 0 };
}

/** The faces of an open shell look towards its middle. */
export function looksInward(s: Shell): boolean {
  if (s.area < SMALL) return false;
  const lean = leanOf(s, [0, 0, 1], 0);
  // Drawn together, a shell leans less or more, but never the other way.
  if (lean.sum >= 0) return false;
  if (leansIn(lean)) return true;
  const { way, less } = longest(s);
  if (less > 0 && leansIn(leanOf(s, way, less))) return true;
  // Bent, its middle is in the open. Round a tube the faces look all ways, over a panel they do not.
  return lean.facing < ROUND * lean.twice && tubeLooksInward(s);
}

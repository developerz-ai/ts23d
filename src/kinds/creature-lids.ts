// Eyelids: a closed ring round the eyeball with an almond opening, turned to the orbit's `aperture`,
// its bare rim dark, its outside running into the skin of the head sculpt wherever that lies.
// Cut from the sculpt instead, a lid's edge was as ragged as the cells it fell between, and the
// eye read as a ball in a hole. `blink` (creature-rig.ts) turns the upper half down.

import type { Mesh, Vec3 } from '../core/index.ts';
import { dmath, MeshBuilder, merge, place } from '../core/index.ts';
import { type StripId, stripRect } from '../material/index.ts';
import type { Field } from '../primitives/index.ts';
import { mixRgb, v3 } from './creature-curve.ts';
import type { EyeSpec } from './creature-eye.ts';

const deg = Math.PI / 180;
/** Half the opening's length, corner to corner, × the ball's radius. */
const WIDE = 0.92;
/** The rim rides clear of the cornea, × the ball's radius. */
const CLEAR = 1.05;

/** The opening at the angle round it (0 outer corner, 90° the upper lid): offsets to the outside
 *  and up, × the ball's radius. Pointed at the corners, the upper lid highest toward the nose. */
export function opening(e: EyeSpec, phi: number): readonly [number, number] {
  const [c, s] = [dmath.cos(phi), dmath.sin(phi)];
  const iris = Math.min(0.95, e.iris / e.r);
  const y = WIDE * c;
  const z =
    s >= 0
      ? iris * (1 - 2 * e.upper) * dmath.pow(s, 1.3) * (1 - 0.18 * c)
      : -iris * (1 - 2 * e.lower) * dmath.pow(-s, 1.2) * (1 + 0.1 * c);
  const t = (e.tilt ?? 0) * deg;
  return [y * dmath.cos(t) - z * dmath.sin(t), y * dmath.sin(t) + z * dmath.cos(t)];
}

/** Both eyes' lids, head-local. `skin`: the head sculpt they run into; `paint`: its colour, cavity
 *  tone and all, so the lids do not show as a patch. */
export function lidMesh(
  e: EyeSpec,
  lod: 0 | 1,
  skin: Field,
  paint: (p: Vec3) => Vec3,
  strip: StripId = 'plain',
): Mesh {
  const r = e.r;
  const a = (e.aperture ?? 0) * deg;
  const axis: Vec3 = [dmath.cos(a), dmath.sin(a), 0];
  const out: Vec3 = [-dmath.sin(a), dmath.cos(a), 0];
  const sides = lod === 0 ? 28 : 14;
  /** A point at angle `th` off the opening's axis, `psi` round it, `d` ball radii out. */
  const at = (th: number, psi: number, d: number): Vec3 => {
    const [c, s] = [dmath.cos(th), dmath.sin(th)];
    const flat = v3.add(v3.mul(out, s * dmath.cos(psi)), [0, 0, s * dmath.sin(psi)]);
    return v3.add(e.centre, v3.mul(v3.add(v3.mul(axis, c), flat), d * r));
  };
  /** How far out the skin lies that way, ball radii; 0 where the socket is open. */
  const skinAt = (th: number, psi: number): number => {
    let d = CLEAR;
    if (skin(at(th, psi, d)) > 0) return 0;
    while (d < 2 && skin(at(th, psi, d)) < 0) d += 0.03;
    return d;
  };
  const k = e.lid / r;
  const h = r * 0.12;
  const lie = (p: Vec3): Vec3 =>
    v3.norm([
      skin([p[0] + h, p[1], p[2]]) - skin([p[0] - h, p[1], p[2]]),
      skin([p[0], p[1] + h, p[2]]) - skin([p[0], p[1] - h, p[2]]),
      skin([p[0], p[1], p[2] + h]) - skin([p[0], p[1], p[2] - h]),
    ]);
  /** A ring point, the skin it takes its colour from, how dark it is, and how far it has already
   *  taken the skin's own normal. */
  interface Node {
    readonly p: Vec3;
    readonly on: Vec3;
    readonly dark: number;
    readonly merged: number;
  }
  const grid: Node[][] = [];
  for (let j = 0; j < sides; j++) {
    const phi = (j / sides) * 2 * Math.PI;
    const [y, z] = opening(e, phi);
    const psi = dmath.atan2(z, y);
    const th0 = dmath.asin(Math.min(0.98, dmath.hypot(y, z)));
    // Out from the rim to the first skin, and a little on under it.
    let th = th0 + 8 * deg;
    while (th < 105 * deg && skinAt(th, psi) === 0) th += 4 * deg;
    const met = skinAt(th, psi);
    const end = th + 7 * deg;
    const far = met > 0 ? Math.max(CLEAR, skinAt(end, psi) - 0.08) : CLEAR;
    const lip = CLEAR + k;
    // Dark at the rim, darkest at the tear corner.
    const tear = 0.5 * dmath.pow(Math.max(0, -dmath.cos(phi)), 6);
    // (The paint is a function of the skin's surface: off it, its cavity tone means nothing.)
    const on = met > 0 ? at(th, psi, met) : at(end, psi, far);
    const row = (t: number, d: number, dark: number, merged = 0): Node => ({
      p: at(th0 + (end - th0) * t, psi, d),
      on,
      dark: Math.min(1, dark + (dark > 0 ? tear : 0)),
      merged,
    });
    grid.push([
      row(0, CLEAR, 1),
      row(0, lip, 1),
      row(0.18, lip + 0.2 * k, 0.8),
      row(0.5, lip + (Math.max(far, lip) - lip) * 0.45, 0.1, 0.5),
      row(0.8, lip + (Math.max(far, lip) - lip) * 0.85, 0, 1),
      row(1, far, 0),
      row(1, 0.98, 0),
    ]);
  }
  const rows = grid[0]?.length ?? 0;
  const point = (j: number, i: number): Vec3 =>
    grid[(j + sides) % sides]?.[(i + rows) % rows]?.p ?? e.centre;
  const rect = stripRect(strip);
  const b = new MeshBuilder();
  const id = grid.map((line, j) =>
    line.map(({ p, on, dark, merged }, i) => {
      const n = v3.norm(
        v3.cross(
          v3.sub(point(j + 1, i), point(j - 1, i)),
          v3.sub(point(j, i - 1), point(j, i + 1)),
        ),
      );
      return b.vertex({
        p,
        n: merged > 0 ? v3.norm(v3.lerp(n, lie(p), merged)) : n,
        uv: [
          rect.u0 + (rect.u1 - rect.u0) * (0.3 + (0.2 * j) / sides),
          rect.v0 + (rect.v1 - rect.v0) * (0.3 + (0.2 * i) / rows),
        ],
        color: mixRgb(paint(on), e.colours.rim, dark),
      });
    }),
  );
  const v = (j: number, i: number): number => id[j % sides]?.[i % rows] ?? 0;
  for (let j = 0; j < sides; j++)
    for (let i = 0; i < rows; i++) b.quad(v(j, i), v(j, i + 1), v(j + 1, i + 1), v(j + 1, i));
  const left = b.build();
  return merge([left, place(left, { scale: [1, -1, 1] })]);
}

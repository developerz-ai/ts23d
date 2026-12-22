// Draw → solid: an SVG drawing extruded to a closed, outward-wound mesh. Fill is even-odd (holes
// by nesting), caps are ear-clipped with hole bridges, side walls run around every loop, and an
// optional `bevel` adds a 45° chamfer ring front and back (the mid-poly hard-surface look; flat
// chamfer faces suit a face-weighted-normal pass). Walls are smooth across gentle outline turns
// and split at corners sharper than `creaseDeg`, so a flattened circle shades round.
//   view 'front': drawing in the YZ plane, extruded along X, centred on x = 0
//   view 'side':  drawing in the XZ plane (+X to the right), extruded along Y, centred on y = 0
//   view 'top':   drawing in the XY plane, extruded up Z from z = 0
// The drawing's origin (svg-doc.ts, default paper bottom centre) lands on `at`.
// UVs: true metres on the strip; walls run U along the outline, V across the depth.

import { dmath, type Mesh, MeshBuilder, type Vec2, type Vec3 } from '../core/index.ts';
import { mappedOnto, type StripId, stripRect } from '../material/index.ts';
import { invalid, pointOf } from './check.ts';
import { mirroredV, stripU, stripVMetres } from './strip-uv.ts';
import { type SvgOptions, svgShape } from './svg-doc.ts';
import { insetRegion, largestBevel } from './svg-inset.ts';
import { fillRegion, type Region, regions } from './svg-triangulate.ts';

export type SvgView = 'front' | 'side' | 'top';

export interface ExtrudeSvgOptions extends SvgOptions {
  /** Thickness in metres along the view axis. */
  readonly depth: number;
  /** Chamfer width in metres (0 = sharp). Must stay below the radius of every corner that
   *  points outward and half the thinnest stroke; a wider one is refused with the largest that fits. */
  readonly bevel?: number;
  readonly view?: SvgView;
  readonly at?: Vec3;
  readonly color: Vec3;
  readonly strip?: StripId;
  /** Outline turns sharper than this (degrees) get split normals. Default 35. */
  readonly creaseDeg?: number;
}

/** Local (u, v, w) → world, right-handed for every view (u × v = w). */
const toWorld = (view: SvgView, u: number, v: number, w: number): Vec3 =>
  view === 'front' ? [w, u, v] : view === 'side' ? [u, -w, v] : [u, v, w];

/** The regions' caps: inset by `bevel`, or a refusal naming the largest one there is room for. */
function capsOf(regs: readonly Region[], bevel: number): readonly Region[] {
  if (bevel === 0) return regs;
  const caps = regs.map((r) => insetRegion(r, bevel));
  if (caps.every((r) => r !== null)) return caps;
  const largest = largestBevel(
    regs.filter((_, i) => caps[i] === null),
    bevel,
  );
  return invalid(
    `extrudeSvg bevel ${bevel} m is wider than the drawing has room for: at a corner radius that size or a stroke twice it, the chamfer folds over itself`,
    largest > 0
      ? `use bevel: ${largest} or less, or draw at a larger scale`
      : 'the outline crosses or touches itself: draw it as separate closed shapes, or use bevel: 0',
  );
}

export function extrudeSvg(svg: string, o: ExtrudeSvgOptions): Mesh {
  if (!(o.depth > 0 && Number.isFinite(o.depth)))
    invalid(`extrudeSvg depth is ${o.depth}`, 'use a thickness > 0 m (e.g. depth: 0.05)');
  const bevel = o.bevel ?? 0;
  if (!(bevel >= 0) || bevel >= o.depth / 2)
    invalid(`extrudeSvg bevel ${bevel} m vs depth ${o.depth} m`, 'use 0 ≤ bevel < depth / 2');
  const view = o.view ?? 'side';
  const shape = svgShape(svg, o);
  const regs = regions(shape.contours.map((c) => c.points));
  if (regs.length === 0)
    invalid(
      'extrudeSvg drawing encloses no area',
      'draw closed shapes (end paths with Z) with area',
    );
  const [w0, w1] = view === 'top' ? [0, o.depth] : [-o.depth / 2, o.depth / 2];
  const [ax, ay, az] = pointOf('extrudeSvg at', o.at ?? [0, 0, 0]);
  const strip = o.strip ?? 'plain';
  const rect = stripRect(strip);
  const vm = stripVMetres(strip);
  const crease = dmath.cos(((o.creaseDeg ?? 35) * Math.PI) / 180);
  const b = new MeshBuilder();
  const put = (u: number, v: number, w: number, n: Vec3, uv: Vec2): number => {
    const p = toWorld(view, u, v, w);
    return b.vertex({
      p: [p[0] + ax, p[1] + ay, p[2] + az],
      n: toWorld(view, n[0], n[1], n[2]),
      uv,
      color: o.color,
    });
  };
  const cap = (r: Region, w: number, up: boolean): void => {
    const { pts, tris } = fillRegion(r);
    const ids = pts.map((p) =>
      put(p[0], p[1], w, [0, 0, up ? 1 : -1], [stripU(rect, p[0]), mirroredV(rect, p[1], vm)]),
    );
    for (const [i, j, k] of tris) {
      const [x = 0, y = 0, z = 0] = [ids[i], ids[j], ids[k]];
      if (up) b.tri(x, y, z);
      else b.tri(x, z, y);
    }
  };
  /** Quads between ring A (at wa) and ring B (at wb > wa side), smooth across gentle turns. */
  const band = (
    A: readonly Vec2[],
    wa: number,
    B: readonly Vec2[],
    wb: number,
    vStart: number,
  ): void => {
    const n = A.length;
    const fn: Vec3[] = [];
    for (let i = 0; i < n; i++) {
      const a0 = A[i] ?? [0, 0];
      const a1 = A[(i + 1) % n] ?? a0;
      const b0 = B[i] ?? a0;
      const e: Vec3 = [a1[0] - a0[0], a1[1] - a0[1], 0];
      const f: Vec3 = [b0[0] - a0[0], b0[1] - a0[1], wb - wa];
      const c: Vec3 = [
        e[1] * f[2] - e[2] * f[1],
        e[2] * f[0] - e[0] * f[2],
        e[0] * f[1] - e[1] * f[0],
      ];
      const l = dmath.hypot(c[0], c[1], c[2]) || 1;
      fn.push([c[0] / l, c[1] / l, c[2] / l]);
    }
    const smooth = (i: number): boolean => {
      const p = fn[(i + n - 1) % n] ?? [0, 0, 1];
      const q = fn[i] ?? p;
      return p[0] * q[0] + p[1] * q[1] + p[2] * q[2] > crease;
    };
    const avg = (i: number): Vec3 => {
      const p = fn[(i + n - 1) % n] ?? [0, 0, 1];
      const q = fn[i] ?? p;
      const s: Vec3 = [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
      const l = dmath.hypot(s[0], s[1], s[2]) || 1;
      return [s[0] / l, s[1] / l, s[2] / l];
    };
    const vSpan = dmath.hypot(
      wb - wa,
      (B[0]?.[0] ?? 0) - (A[0]?.[0] ?? 0),
      (B[0]?.[1] ?? 0) - (A[0]?.[1] ?? 0),
    );
    let run = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a0 = A[i] ?? [0, 0];
      const a1 = A[j] ?? a0;
      const len = dmath.hypot(a1[0] - a0[0], a1[1] - a0[1]);
      const own = fn[i] ?? [0, 0, 1];
      const n0 = smooth(i) ? avg(i) : own;
      const n1 = smooth(j) ? avg(j) : own;
      const [u0, u1] = [stripU(rect, run), stripU(rect, run + len)];
      const [v0, v1] = [mirroredV(rect, vStart, vm), mirroredV(rect, vStart + vSpan, vm)];
      const b0 = B[i] ?? a0;
      const b1 = B[j] ?? a1;
      b.quad(
        put(a0[0], a0[1], wa, n0, [u0, v0]),
        put(a1[0], a1[1], wa, n1, [u1, v0]),
        put(b1[0], b1[1], wb, n1, [u1, v1]),
        put(b0[0], b0[1], wb, n0, [u0, v1]),
      );
      run += len;
    }
  };
  const caps = capsOf(regs, bevel);
  regs.forEach((r, i) => {
    const loops = [r.outer, ...r.holes];
    const capRegion = caps[i] ?? r;
    const inner = [capRegion.outer, ...capRegion.holes];
    cap(capRegion, w1, true);
    cap(capRegion, w0, false);
    loops.forEach((l, k) => {
      const li = inner[k] ?? l;
      if (bevel > 0) band(li, w0, l, w0 + bevel, 0);
      band(l, w0 + bevel, l, w1 - bevel, bevel);
      if (bevel > 0) band(l, w1 - bevel, li, w1, o.depth - bevel);
    });
  });
  return mappedOnto(b.build(), strip);
}

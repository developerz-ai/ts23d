// Which pixels of a view show the BACK of a face. Our own renders draw a face from both sides; an
// engine draws the exported material from the front alone, so where the nearest surface is a back
// there is a hole in the game and none in our pictures. Told by the winding, which is what culling
// goes by, never by the normals. Two things have no back: a cutout card (exported double-sided) and
// a see-through part, and neither hides one. One count for all who ask: the `backs` gate, the
// review pack's `backs.png` (`render/backs.ts`) and a recipe's own test.

import { showsNoBack } from './backs-proof.ts';
import { type BackDepths, backDepths } from './backs-raster.ts';
import type { CompiledAsset } from './definition.ts';
import { hypot } from './dmath.ts';
import { Ts23dError } from './errors.ts';
import type { Mesh } from './mesh.ts';
import { names } from './section.ts';
import { cross, type Vec3 } from './vec.ts';
import { worldMeshes } from './world.ts';

/** An orthographic eye: the direction it looks along, and which way is up in its picture. */
export interface Eye {
  readonly label: string;
  readonly dir: Vec3;
  readonly up: Vec3;
}

/** The contact sheet's five views. None looks from below: nobody sees an asset's underside. */
export const SHEET_EYES: readonly Eye[] = [
  { label: '3/4 FRONT', dir: [-1, 0.8, -0.6], up: [0, 0, 1] },
  { label: 'FRONT +X', dir: [-1, 0, 0], up: [0, 0, 1] },
  { label: 'SIDE -Y', dir: [0, 1, 0], up: [0, 0, 1] },
  { label: 'TOP', dir: [0, 0, -1], up: [1, 0, 0] },
  { label: '3/4 REAR', dir: [1, -0.8, -0.6], up: [0, 0, 1] },
];

/** The back of one part in one view. */
export interface BackPart {
  readonly part: string;
  /** Pixels that show it over all of the asset's pixels, 0–1. */
  readonly share: number;
  /** The same as the eye sees it, m². */
  readonly area: number;
  /** A point on it, metres in the asset's frame. */
  readonly at: Vec3;
  /** Why it may show: the part is declared open (`gaps: [{ parts, why, open: true }]`). */
  readonly why?: string;
}

export interface BackView {
  readonly view: string;
  /** All backs over all of the asset's pixels, 0–1; those declared open left out. */
  readonly share: number;
  /** Largest first, the ones declared open too. */
  readonly parts: readonly BackPart[];
}

/** A view with its pixels. */
export interface BackMap extends BackView {
  readonly width: number;
  readonly height: number;
  /** Metres per pixel. */
  readonly px: number;
  /** Metres from the asset's nearest point back to the surface the pixel belongs to, an undeclared
   *  back before a declared one; Infinity where none is. */
  readonly depth: Float32Array;
  /** 1 where that surface is a back, 2 where it is one declared open. */
  readonly back: Uint8Array;
}

/** Longer side of the picture, pixels: 1 % of a lone post 12 pixels wide is still 57 of them. */
const SIZE = 480;
/** The smallest size taken, pixels. */
const LEAST = 16;
/** The largest picture drawn, pixels: 8192 × 8192. */
const MOST_PIXELS = 67_108_864;
/** Empty rim round the asset, pixels. */
const RIM = 2;
/** A sheet built with both its sides has a front and a back in one place: the front is seen. Metres,
 *  ten times what 32-bit places are rounded by at 10 m, or two steps of the depths, which count from
 *  the asset's nearest point, where those are coarser: past 42 m of it. */
const TIE = 1e-5;
const STEPS = 1 / 4_194_304;

const unit = (v: Vec3): Vec3 => {
  const l = hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** `axis` · every vertex. */
function along(axis: Vec3, P: Float32Array): Float64Array {
  const out = new Float64Array(P.length / 3);
  const [x, y, z] = axis;
  for (let i = 0, k = 0; i < out.length; i++, k += 3)
    out[i] = x * (P[k] ?? 0) + y * (P[k + 1] ?? 0) + z * (P[k + 2] ?? 0);
  return out;
}

/** From the least to the greatest of the numbers in `all`; [0, 0] when there is none. */
function rangeOf(all: readonly Float64Array[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const a of all)
    for (let i = 0; i < a.length; i++) {
      const v = a[i] ?? 0;
      if (v < lo && v > -Infinity) lo = v;
      if (v > hi && v < Infinity) hi = v;
    }
  return lo <= hi ? [lo, hi] : [0, 0];
}

interface Solid {
  readonly name: string;
  readonly mesh: Mesh;
  readonly why: string | undefined;
}

/** The parts that have a back, which are the opaque ones, and why it may show where that is said:
 *  those last, as `backDepths` wants them. */
function solids(asset: CompiledAsset): Solid[] {
  const world = worldMeshes(asset.parts);
  const open = (asset.gaps ?? []).filter((g) => g.open);
  const all = asset.parts.flatMap(({ name, surface = 'opaque' }) => {
    const mesh = world.get(name);
    const why = open.find((g) => g.parts.some((s) => names(s, name)))?.why;
    return mesh && surface === 'opaque' ? [{ name, mesh, why }] : [];
  });
  return [...all.filter((p) => p.why === undefined), ...all.filter((p) => p.why !== undefined)];
}

/** The middle pixel, in reading order, of the `count` that show the back of each mesh. */
function middles(f: BackDepths, count: Uint32Array): Uint32Array {
  const middle = new Uint32Array(count.length);
  const left = count.map((n) => n >> 1);
  for (let k = 0; k < f.back.length; k++) {
    if (f.back[k] === Infinity) continue;
    const m = f.owner[k] ?? 0;
    const n = left[m] ?? 0;
    if (n > 0) left[m] = n - 1;
    else if (middle[m] === 0) middle[m] = k;
  }
  return middle;
}

interface PictureSize {
  readonly size?: number;
  readonly px?: number;
}

/** The fronts and backs `eye` sees of the parts, and where the picture lies. */
interface Picture {
  readonly f: BackDepths;
  readonly px: number;
  /** World axes of the picture; its left end along `right`, its top along `up`. */
  readonly right: Vec3;
  readonly up: Vec3;
  readonly ahead: Vec3;
  readonly x0: number;
  readonly y1: number;
  /** Where the asset begins along `ahead`: the depths count from there. */
  readonly z0: number;
}

function pictureOf(parts: readonly Solid[], eye: Eye, o: PictureSize): Picture {
  const size = o.size ?? SIZE;
  const ahead = unit(eye.dir);
  const right = unit(cross(ahead, eye.up));
  const up = cross(right, ahead);
  const X = parts.map((p) => along(right, p.mesh.positions));
  const Y = parts.map((p) => along(up, p.mesh.positions));
  const Z = parts.map((p) => along(ahead, p.mesh.positions));
  const [x0, x1] = rangeOf(X);
  const [y0, y1] = rangeOf(Y);
  const [z0, z1] = rangeOf(Z);
  const px = o.px ?? (Math.max(x1 - x0, y1 - y0) / (size - 2 * RIM) || 1);
  // An edge that falls on a whole pixel stays there: rounding must not add a column.
  const across = (span: number): number => Math.max(1, Math.ceil(span / px - 1e-6)) + 2 * RIM;
  const width = across(x1 - x0);
  const height = across(y1 - y0);
  const sized = o.px !== undefined || (size >= LEAST && size < Infinity);
  if (!(sized && px > 0 && px < Infinity && width * height <= MOST_PIXELS))
    throw new Ts23dError('T3D_RENDER_OPTIONS', {
      cause: `a picture of ${width} × ${height} pixels, each ${px} m wide (size ${size}${o.px === undefined ? '' : `, px ${o.px}`})`,
      fix: 'pass size: 480 (pixels along the longer side, 16 or more), or px: 0.01 (metres a pixel, a few hundred of them across the asset)',
    });
  for (const a of X) for (let i = 0; i < a.length; i++) a[i] = ((a[i] ?? 0) - x0) / px + RIM;
  for (const a of Y) for (let i = 0; i < a.length; i++) a[i] = (y1 - (a[i] ?? 0)) / px + RIM;
  for (const a of Z) for (let i = 0; i < a.length; i++) a[i] = (a[i] ?? 0) - z0;
  const none = new Float64Array(0);
  const f = backDepths(
    parts.map(({ mesh: { indices } }, i) => ({
      X: X[i] ?? none,
      Y: Y[i] ?? none,
      Z: Z[i] ?? none,
      indices,
    })),
    width,
    height,
    Math.max(TIE, STEPS * (z1 - z0)),
    parts.filter((p) => p.why === undefined).length,
  );
  return { f, px, right, up, ahead, x0, y1, z0 };
}

/**
 * What `eye` sees of `asset`, the longer side `size` pixels (480) or a pixel `px` metres wide.
 * Parts are told apart, so the largest hole comes first in `parts`.
 */
export function backMap(asset: CompiledAsset, eye: Eye, o: PictureSize = {}): BackMap {
  const parts = solids(asset);
  return counted(parts, eye, pictureOf(parts, eye, o));
}

/** The picture with its backs counted, part by part. */
function counted(parts: readonly Solid[], eye: Eye, picture: Picture): BackMap {
  const { f, px, right, up, ahead, x0, y1, z0 } = picture;
  const { width, height } = f;
  const count = new Uint32Array(parts.length);
  const depth = f.front;
  const back = new Uint8Array(width * height);
  let seen = 0;
  let undeclared = 0;
  for (let k = 0; k < back.length; k++) {
    if (f.back[k] !== Infinity) {
      const i = f.owner[k] ?? 0;
      count[i] = (count[i] ?? 0) + 1;
      back[k] = parts[i]?.why === undefined ? 1 : 2;
      if (back[k] === 1) undeclared++;
      depth[k] = f.back[k] ?? 0;
    }
    if (depth[k] !== Infinity) seen++;
  }
  const middle = count.some((n) => n > 0) ? middles(f, count) : count;
  const pointAt = (k: number): Vec3 => {
    const x = x0 + ((k % width) + 0.5 - RIM) * px;
    const y = y1 - (Math.floor(k / width) + 0.5 - RIM) * px;
    const z = z0 + (depth[k] ?? 0);
    return [
      right[0] * x + up[0] * y + ahead[0] * z,
      right[1] * x + up[1] * y + ahead[1] * z,
      right[2] * x + up[2] * y + ahead[2] * z,
    ];
  };
  const shown = parts.flatMap(({ name, why }, i): BackPart[] => {
    const n = count[i] ?? 0;
    if (n === 0) return [];
    const at = pointAt(middle[i] ?? 0);
    const seenAs = { part: name, share: n / seen, area: n * px * px, at };
    return [why === undefined ? seenAs : { ...seenAs, why }];
  });
  return {
    view: eye.label,
    share: undeclared / (seen || 1),
    parts: shown.sort((a, b) => b.share - a.share),
    width,
    height,
    px,
    depth,
    back,
  };
}

/** How far the parts reach along each axis, together. */
const extentOf = (parts: readonly Solid[]): Vec3 => {
  const along = (k: number): number => {
    const [lo, hi] = rangeOf(
      parts.map(({ mesh: { positions: P } }) =>
        Float64Array.from({ length: P.length / 3 }, (_, i) => P[i * 3 + k] ?? 0),
      ),
    );
    return hi - lo;
  };
  return [along(0), along(1), along(2)];
};

const nothing = (eye: Eye): BackView => ({ view: eye.label, share: 0, parts: [] });

/** Triangles up to which proving that there is no back costs less than looking for one; three times
 *  as much, a third of a second, for the rare body whose every triangle runs its whole height. */
const PROVE = 4096;

/** The shares alone, for every eye; no picture is drawn of parts that cannot show a back. */
export function backViews(asset: CompiledAsset, eyes: readonly Eye[] = SHEET_EYES): BackView[] {
  const parts = solids(asset);
  const triangles = parts.reduce((n, { mesh }) => n + mesh.indices.length / 3, 0);
  if (triangles <= PROVE) {
    const extent = extentOf(parts);
    if (
      showsNoBack(
        parts.map(({ mesh }) => mesh),
        extent,
      )
    )
      return eyes.map(nothing);
  }
  return eyes.map((eye) => {
    const picture = pictureOf(parts, eye, {});
    if (!picture.f.any) return nothing(eye);
    const { view, share, parts: shown } = counted(parts, eye, picture);
    return { view, share, parts: shown };
  });
}

// What an engine shows of an asset from afar, as base colour without light: the pictures that
// lod-colour.ts compares. Opaque faces show their front alone, a cutout card both sides where its texels
// are not cut away, and one see-through layer tints what stands behind it. A surface's colour is
// its vertex colour times what its texture comes to at that distance (lod-colour-tones.ts).

import { cross, dmath, type Eye, type Mesh, type Vec3 } from '../core/index.ts';
import type { Tone } from './lod-colour-tones.ts';

/** A part ready to be drawn. */
export interface Drawn {
  readonly name: string;
  readonly mesh: Mesh;
  readonly tone: Tone;
  readonly look: 'opaque' | 'cutout' | number;
}

/** An orthographic frame, the same for every LOD: `size` pixels along the longer side of LOD0. */
export interface Frame {
  readonly right: Vec3;
  readonly up: Vec3;
  readonly ahead: Vec3;
  readonly x0: number;
  readonly y1: number;
  /** Metres a pixel. */
  readonly px: number;
  readonly width: number;
  readonly height: number;
}

export interface Picture {
  /** Linear RGB, 3 floats a pixel. */
  readonly rgb: Float32Array;
  /** The part a pixel shows, as an index into the parts drawn; −1 where none is. */
  readonly part: Int32Array;
  /** How far that surface lies along the way the eye looks, metres. */
  readonly depth: Float32Array;
}

const dot = (a: Vec3, x: number, y: number, z: number): number => a[0] * x + a[1] * y + a[2] * z;
const unit = (v: Vec3): Vec3 => {
  const l = dmath.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** The frame round `parts` that `eye` looks into. */
export function frameOf(parts: readonly Drawn[], eye: Eye, size: number): Frame {
  const ahead = unit(eye.dir);
  const right = unit(cross(ahead, eye.up));
  const up = cross(right, ahead);
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { mesh } of parts) {
    const P = mesh.positions;
    for (let i = 0; i + 2 < P.length; i += 3) {
      const x = dot(right, P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0);
      const y = dot(up, P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0);
      if (x < x0) x0 = x;
      if (x > x1 && x < Infinity) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1 && y < Infinity) y1 = y;
    }
  }
  const px = Math.max(x1 - x0, y1 - y0) / size;
  const across = (l: number): number => Math.max(1, Math.min(size, Math.ceil(l / px - 1e-6)));
  return px > 0 && px < Infinity
    ? { right, up, ahead, x0, y1, px, width: across(x1 - x0), height: across(y1 - y0) }
    : { right, up, ahead, x0: 0, y1: 0, px: 1, width: 1, height: 1 };
}

const OUT = new Float32Array(3);

/** Draws `parts` into `f`. */
export function pictureOf(parts: readonly Drawn[], f: Frame): Picture {
  const { width, height, px } = f;
  const n = width * height;
  const depth = new Float32Array(n).fill(Infinity);
  const part = new Int32Array(n).fill(-1);
  const rgb = new Float32Array(n * 3);
  const pane = new Float32Array(n).fill(Infinity);
  const tint = new Float32Array(n * 3);
  const paneOf = new Int32Array(n).fill(-1);
  parts.forEach(({ mesh, tone, look }, pi) => {
    const { positions: P, colors: C, uvs: U, indices: I } = mesh;
    const nv = P.length / 3;
    const X = new Float32Array(nv);
    const Y = new Float32Array(nv);
    const Z = new Float32Array(nv);
    for (let v = 0, i = 0; v < nv; v++, i += 3) {
      const [x, y, z] = [P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0];
      X[v] = (dot(f.right, x, y, z) - f.x0) / px;
      Y[v] = (f.y1 - dot(f.up, x, y, z)) / px;
      Z[v] = dot(f.ahead, x, y, z);
    }
    const through = typeof look === 'number';
    const buffer = through ? pane : depth;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] ?? 0;
      const b = I[t + 1] ?? 0;
      const c = I[t + 2] ?? 0;
      const [ax, bx, cx] = [X[a] ?? 0, X[b] ?? 0, X[c] ?? 0];
      const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
      const last = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
      if (left > last) continue;
      const [ay, by, cy] = [Y[a] ?? 0, Y[b] ?? 0, Y[c] ?? 0];
      const top = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
      const low = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
      if (top > low) continue;
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      // Rows run down: a front has negative area.
      if (look === 'cutout' ? Math.abs(area) < 1e-9 : !(area < -1e-9)) continue;
      for (let y = top; y <= low; y++)
        for (let x = left; x <= last; x++) {
          const [sx, sy] = [x + 0.5, y + 0.5];
          const w0 = ((bx - sx) * (cy - sy) - (by - sy) * (cx - sx)) / area;
          const w1 = ((cx - sx) * (ay - sy) - (cy - sy) * (ax - sx)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const k = y * width + x;
          const z = w0 * (Z[a] ?? 0) + w1 * (Z[b] ?? 0) + w2 * (Z[c] ?? 0);
          if (z >= (buffer[k] ?? 0)) continue;
          const u = w0 * (U[a * 2] ?? 0) + w1 * (U[b * 2] ?? 0) + w2 * (U[c * 2] ?? 0);
          const v = w0 * (U[a * 2 + 1] ?? 0) + w1 * (U[b * 2 + 1] ?? 0) + w2 * (U[c * 2 + 1] ?? 0);
          if (!tone(u, v, OUT)) continue;
          buffer[k] = z;
          (through ? paneOf : part)[k] = pi;
          const to = through ? tint : rgb;
          for (let q = 0; q < 3; q++)
            to[k * 3 + q] =
              (OUT[q] ?? 1) *
              (w0 * (C[a * 3 + q] ?? 1) + w1 * (C[b * 3 + q] ?? 1) + w2 * (C[c * 3 + q] ?? 1));
        }
    }
  });
  for (let k = 0; k < n; k++) {
    const look = parts[paneOf[k] ?? -1]?.look;
    if (typeof look !== 'number' || (pane[k] ?? 0) >= (depth[k] ?? 0)) continue;
    // Nothing behind: the pane shows its own colour, as far as it shows at all.
    const bare = part[k] === -1;
    if (bare) {
      part[k] = paneOf[k] ?? -1;
      depth[k] = pane[k] ?? 0;
    }
    for (let q = k * 3; q < k * 3 + 3; q++)
      rgb[q] = bare ? (tint[q] ?? 0) : (rgb[q] ?? 0) * (1 - look + look * (tint[q] ?? 0));
  }
  return { rgb, part, depth };
}

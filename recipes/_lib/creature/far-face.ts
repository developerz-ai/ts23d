// What a far head is told by: the dark line of the closed mouth, from under the nose back to its corner, an eye
// with an iris round its pupil, a tiger's strokes. The far mesh is too coarse to carry them, and painted on its
// corners they were a smudge or gone: they are strips laid on it as it is meshed, some sixty triangles in all.

import { dmath, type Mesh, MeshBuilder, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { rayHit } from '../finish/field.ts';

/** A place on a dark line: a point inside the head and the way out from it, left side. */
export interface LineStation {
  readonly from: Vec3;
  readonly out: Vec3;
  /** Half the line's width there, metres; 0 where it ends. */
  readonly half: number;
  /** Which way that width lies (default up). */
  readonly up?: Vec3;
}

export interface FarEye {
  readonly centre: Vec3;
  /** Which way the left eye opens. */
  readonly out: Vec3;
  /** Half its width and half its height, metres. */
  readonly size: readonly [number, number];
  /** Where its middle stands off `centre`, and its rim, metres. */
  readonly proud: readonly [number, number];
  readonly iris: Vec3;
  /** Dark lids round it, × its size (default none: it sits in a socket that is dark already). */
  readonly lids?: number;
}

const DARK: Vec3 = [0.012, 0.009, 0.008];
/** Over the skin, share of the head's length: clear of the flats between two stations. */
const PROUD = 0.009;
/** How far a line's light comes from below: it is a cleft, and lit as the skin beside it a black one shone grey
 *  with the sky. */
const SHADE = 0.8;
const ROUND = 6;
/** A window's light in the eye: without it a dark one is a bead. */
const GLINT: Vec3 = [0.75, 0.78, 0.8];
/** The pupil ÷ the iris: larger than life, or from afar it is lost. */
const PUPIL = 0.42;

const plus = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
const flipped = (p: Vec3, side: number): Vec3 => [p[0], p[1] * side, p[2]];

/** Dark lines (the mouth first) and eyes on `skin`, both sides, in its own frame. `length`: the head's. */
export function farFace(
  skin: Mesh,
  length: number,
  lines: readonly (readonly LineStation[])[],
  eye?: FarEye,
): Mesh {
  const rect = stripRect('plain');
  const uv: [number, number] = [rect.u0 + 0.001, rect.v0 + 0.002];
  const b = new MeshBuilder();
  /** On the skin where one meets it coming in, a little over it. */
  const on = (p: Vec3, out: Vec3): Vec3 => {
    const far = plus(p, out, length);
    const hit = rayHit(skin, far, [-out[0], -out[1], -out[2]]) ?? p;
    return plus(hit, out, PROUD * length);
  };
  for (const side of [1, -1]) {
    const quad = (i: number, j: number, k: number, l: number): void => {
      if (side > 0) b.quad(i, j, k, l);
      else b.quad(l, k, j, i);
    };
    const tri = (i: number, j: number, k: number): void => {
      if (side > 0) b.tri(i, j, k);
      else b.tri(k, j, i);
    };
    for (const line of lines) {
      const rows = line.map(({ from, out, half, up = [0, 0, 1] }) =>
        (half > 0 ? [half, -half] : [0]).map((h) => {
          const o = flipped(out, side);
          const p = on(plus(flipped(from, side), up, h), o);
          const l = dmath.hypot(o[0], o[1], o[2] - SHADE) || 1;
          return b.vertex({ p, n: [o[0] / l, o[1] / l, (o[2] - SHADE) / l], uv, color: DARK });
        }),
      );
      for (let i = 0; i + 1 < rows.length; i++) {
        const [[a = 0, c], [d = 0, e]] = [rows[i] ?? [], rows[i + 1] ?? []] as [number[], number[]];
        if (c === undefined) tri(a, e ?? d, d);
        else if (e === undefined) tri(a, c, d);
        else quad(a, c, e, d);
      }
    }
    if (!eye) continue;
    const out = flipped(eye.out, side);
    const flat = dmath.hypot(out[0], out[1]) || 1;
    const across: Vec3 = [-out[1] / flat, out[0] / flat, 0];
    const up: Vec3 = [-across[1] * out[2], across[0] * out[2], flat];
    const at = flipped(eye.centre, side);
    const ring = (share: number, proud: number, color: Vec3): number[] =>
      Array.from({ length: ROUND }, (_, k) => {
        const turn = (k / ROUND) * 2 * Math.PI;
        const [c, s] = [dmath.cos(turn), dmath.sin(turn)];
        const p = plus(
          plus(plus(at, out, proud), across, c * eye.size[0] * share),
          up,
          s * eye.size[1] * share,
        );
        return b.vertex({ p, n: out, uv, color });
      });
    const [middle, rim] = eye.proud;
    const black = ring(PUPIL, middle, DARK);
    const inner = ring(PUPIL, middle, eye.iris);
    const outer = ring(1, rim, eye.iris);
    for (let k = 1; k + 1 < ROUND; k++) b.tri(black[0] ?? 0, black[k] ?? 0, black[k + 1] ?? 0);
    const spark = [
      [0.1, 0.5],
      [0.5, 0.42],
      [0.36, 0.78],
    ].map(([x = 0, z = 0]) =>
      b.vertex({
        p: plus(
          plus(plus(at, out, middle * 1.04), across, x * eye.size[0] * side),
          up,
          z * eye.size[1],
        ),
        n: out,
        uv,
        color: GLINT,
      }),
    ) as [number, number, number];
    tri(...spark);
    const lid = eye.lids ? [ring(1, rim, DARK), ring(eye.lids, -rim, DARK)] : [];
    for (const [near, far] of [[inner, outer], lid]) {
      if (!near || !far) continue;
      for (let k = 0; k < ROUND; k++) {
        const q = (k + 1) % ROUND;
        b.quad(far[k] ?? 0, far[q] ?? 0, near[q] ?? 0, near[k] ?? 0);
      }
    }
  }
  return b.build();
}

// What one bad day left on a bust's clothes: a tear closed with coarse thread, and local marks (a scorch, a
// stain, a place rubbed felt-pale). Dust, sun and soil (tailor.ts `dyed`) age a whole piece evenly, and a
// garment that is only evenly old has no story (D1431).

import { dmath, type Mesh, MeshBuilder } from '@developerz.ai/ts23d';
import { rayHit } from '../../finish/field.ts';
import { add, dot, mul, sub, type V } from '../kit.ts';
import { type ClothPoint, type ClothSpec, clothPatch, faceOf, type OnCloth } from './cloth.ts';
import { stations } from './curve.ts';
import type { Form } from './form.ts';
import { type Chart, type Piece, ramp, type Tailor, through } from './tailor.ts';
import { stitches } from './trim.ts';

export interface Tear {
  /** Its line on the chart. */
  readonly path: readonly Chart[];
  /** The slit's colour: the cloth's own, in shade. */
  readonly slit: V;
  readonly thread: V;
  /** A stitch's length and the room it takes along the tear, metres on a man (default 9 mm every 5.5 mm). */
  readonly long?: number;
  readonly every?: number;
}

/** The slit: a sliver of shade that comes to a point at both ends. */
function sliver(on: OnCloth, path: (u: number) => Chart, n: number, half: number, c: V): Mesh {
  const mb = new MeshBuilder();
  stations({ on, path, n }).forEach((q, i) => {
    const w = half * dmath.sin((Math.PI * i) / (n - 1));
    for (const side of [1, -1])
      mb.vertex({ p: add(q.p, mul(q.b, side * w)), n: q.n, uv: [0, 0], color: c });
  });
  for (let i = 0; i + 1 < n; i++) {
    // (A point has no width: one triangle there.)
    if (i > 0) mb.tri(2 * i, 2 * i + 1, 2 * i + 2);
    if (i + 2 < n) mb.tri(2 * i + 1, 2 * i + 3, 2 * i + 2);
  }
  return mb.build();
}

/** A stitch seen from afar: a flat thread across the tear. */
function flatStitches(
  on: OnCloth,
  path: (u: number) => Chart,
  count: number,
  o: Tear,
  s: number,
): Mesh {
  const mb = new MeshBuilder();
  const st = stations({ on, path, n: count + 2 }).slice(1, -1);
  for (const q of st) {
    const [l, w] = [mul(q.b, 0.5 * (o.long ?? 0.009) * s), mul(q.t, 0.0011 * s)];
    const ids = [add(l, w), add(l, mul(w, -1)), mul(add(l, w), -1), add(mul(l, -1), w)].map((d) =>
      mb.vertex({ p: add(q.p, d), n: q.n, uv: [0, 0], color: o.thread }),
    );
    const [a = 0, b = 0, c = 0, d = 0] = ids;
    mb.quad(a, b, c, d);
  }
  return mb.build();
}

/** The face of a cloth as its mesh has it: a coarse one runs straight between its rows, up to 4 mm under
 *  the face it is cut from, and a stitch laid on that face hung in the air. */
function asMeshed(form: Form, spec: ClothSpec, more: number): OnCloth {
  const cloth = clothPatch(form, spec);
  const face = faceOf(form, spec, 0.02);
  return (a, t) => {
    const { p, n } = face(a, t);
    const hit = rayHit(cloth, p, mul(n, -1));
    return { p: hit ? add(hit, mul(n, more)) : faceOf(form, spec, more)(a, t).p, n };
  };
}

/** The tear and its stitches on the outer face of a cloth; from afar the dye has it. */
export function mended(
  t: Tailor,
  form: Form,
  spec: ClothSpec,
  o: Tear,
  strip: Piece['strip'],
): Piece[] {
  if (t.lod === 2) return [];
  const { s } = t;
  const path = through(o.path);
  const every = (o.every ?? 0.0055) * s;
  const long = (o.long ?? 0.009) * s;
  const on = (more: number): OnCloth =>
    t.lod === 0 ? faceOf(form, spec, more) : asMeshed(form, spec, more);
  const slit = sliver(on(0.0005 * s), path, t.pick([9, 4, 0]), 0.0016 * s, o.slit);
  if (t.lod === 1) {
    const st = stations({ on: on(0), path, n: 12 });
    const count = Math.max(3, Math.floor((st[11]?.s ?? 0) / every / 1.5));
    return [
      { mesh: slit, strip },
      { mesh: flatStitches(on(0.0009 * s), path, count, o, s), strip },
    ];
  }
  const row = {
    on: on(0.0007 * s),
    path,
    n: 40,
    long,
    gap: every - long,
    width: 0.0011 * s,
    color: o.thread,
    lean: 1.25,
  };
  return [
    { mesh: slit, strip },
    { mesh: stitches(row), strip },
  ];
}

export interface Mark {
  /** Its middle on the chart, and its radius, metres on a man. */
  readonly at: Chart;
  readonly r: number;
  readonly color: V;
  /** How much of the cloth's own colour it covers in the middle, 0 … 1. */
  readonly by: number;
  /** A darker rim, as a scorch or a dried stain has. */
  readonly rim?: V;
}

/** `under` with the marks on it, each ragged at its edge. */
export function marked(
  t: Tailor,
  marks: readonly Mark[],
  under: (q: ClothPoint) => V,
): (q: ClothPoint) => V {
  const spots = marks.map((m) => ({ ...m, p: t.form.at(...m.at) }));
  return (q) => {
    let c = under(q);
    for (const m of spots) {
      // Along the cloth: it hangs a centimetre and more off the form the mark is placed on.
      const off = sub(q.p, m.p);
      const deep = dot(off, q.n);
      // (And no farther: a shoulder faces up, and all that hangs below it lies under one point of it.)
      if (Math.abs(deep) > 0.03 * t.s) continue;
      const [x, y, z] = sub(off, mul(q.n, deep));
      // Ragged by the angle it is seen at from its middle: three and five lobes, as a splash has.
      const g = dmath.atan2(z, y) + m.at[0] * 7;
      const lobes = 1 + 0.16 * dmath.sin(3 * g + 1) + 0.12 * dmath.sin(5 * g);
      const d = dmath.hypot(x, y, z) / (m.r * t.s * lobes);
      if (d > 1.5) continue;
      const mix = (to: V, k: number): V => add(mul(c, 1 - k), mul(to, k));
      if (m.rim) c = mix(m.rim, m.by * ramp(d, 0.45, 0.85) * (1 - ramp(d, 0.95, 1.4)));
      c = mix(m.color, m.by * (1 - ramp(d, 0.45, m.rim ? 0.9 : 1.2)));
    }
    return c;
  };
}

// Timber boards (kind 'planks'): boards run along U, butt joints staggered at random, dark gaps,
// stretched grain with growth-ring streaks, occasional knots, per-board tone. Species and finish
// come from params on top: `rings` blends latewood to albedo2, `rays` adds oak's ray flecks,
// `checks` weathers (eroded soft grain, hairline splits: checks.ts), `paint` lays a film over the
// grain whose `chips` reveal bare wood (albedo2), mostly along board edges, as a `film`-thick step.
// `grain` turns the figure into relief: proud latewood, one-texel pore grooves along the grain,
// fibre ripple, rounded board arrises (pores also darken the albedo, so colour and height agree).
// params: width 0.15 · length 1.0 · gap 0.004 · depth 0.004 · knots 1.5 (per board-metre)
//         rings 0 · rays 0 · checks 0 · paint 0 · paintRough 0.5 · chips 0.3 (0 none) · film 0.0002 (m)
//         grain 0 (relief, 0..1)

import { dmath } from '../../core/index.ts';
import { type Canvas, noiseAt, param, smooth } from './canvas.ts';
import { checksIn } from './checks.ts';
import { Courses } from './courses.ts';
import { flaked } from './masks.ts';
import { hash2 } from './noise.ts';
import { rowNoise } from './relief.ts';
import type { StripRecipe } from './types.ts';

export function paintPlanks(c: Canvas, r: StripRecipe, seed: number): void {
  const p = r.params;
  const width = param(p, 'width', 0.15);
  const length = param(p, 'length', 1);
  const gap = param(p, 'gap', 0.004);
  const depth = param(p, 'depth', 0.004);
  const knots = param(p, 'knots', 1.5);
  const rings = param(p, 'rings', 0);
  const rays = param(p, 'rays', 0);
  const checks = param(p, 'checks', 0);
  const paint = param(p, 'paint', 0);
  const paintRough = param(p, 'paintRough', 0.5);
  const chips = param(p, 'chips', 0.3);
  const filmM = param(p, 'film', 0.0002);
  const grain = param(p, 'grain', 0);
  const boards = new Courses(c, { course: width, length, irregular: 0.6, stagger: 0, seed });
  const pu = c.metresU / c.w;
  const pv = c.metresV / c.h;
  const split = new Float32Array(c.w);
  const ringsN = Math.max(1, Math.min(9, Math.floor(width / pv / 4)));
  // A strip starts and ends in the middle of one board. A slat, a sash bar or a clamped face shows
  // only the row's edge: with a joint there, nothing but cracks and chipped paint. And bands of a
  // tall wall run on.
  const half = c.wrapU ? Math.round(width / 2 / pv) : 0;
  for (let y = 0; y < c.h; y++) {
    const from = (y + half) % c.h;
    const ym = (from + 0.5) * pv;
    const k = boards.at(ym);
    const dy = Math.min(ym - boards.y0, boards.y1 - ym);
    const vy = (ym - boards.y0) / (boards.y1 - boards.y0);
    // The gap between two boards is finer than a row of texels: it darkens the rows it lies in by
    // its share of them. Drawn as a row of its own it was a groove 19 mm wide, or missing.
    const top = c.wrapU ? Math.min(boards.y1, c.metresV) : boards.y1;
    const within = (at: number, reach: number): number =>
      Math.max(0, Math.min(ym + pv / 2, at + reach) - Math.max(ym - pv / 2, at - reach)) / pv;
    const gapped = Math.min(1, within(boards.y0, gap) + within(top, gap));
    const rounded = Math.min(1, within(boards.y0, gap + 0.006) + within(top, gap + 0.006));
    if (checks > 0) checksIn(c, from, boards, seed + 29, split);
    for (let x = 0; x < c.w; x++) {
      const i = y * c.w + x;
      const xm = (x + 0.5) * pu;
      const id = boards.id[x] ?? 0;
      const h = hash2(k, id, seed);
      const d = Math.min((boards.dx[x] ?? 0) * 1.5, dy);
      const end = (boards.dx[x] ?? 0) * 1.5;
      const butt = smooth(gap * 0.5, gap * 1.5, end);
      const edge = butt * (1 - gapped);
      // Grain: rings warped by a long, thin noise; the board's own seed shifts its figure.
      const warp = noiseAt(c, xm, ym, 0.4, 0.05, seed + id * 31 + k * 7, 3);
      const ring = dmath.sin((vy * 9 + warp * 3 + h * 6) * Math.PI * 2);
      const fibre = noiseAt(c, xm, ym, 0.08, 0.002, seed + 17, 2);
      let knot = 0;
      const nk = Math.floor(knots * length * h * 2);
      for (let q = 0; q < nk; q++) {
        const kx = hash2(k * 13 + q, id, seed + 41) * c.metresU;
        const ky =
          boards.y0 + (0.25 + 0.5 * hash2(k, id * 5 + q, seed + 43)) * (boards.y1 - boards.y0);
        let ddx = Math.abs(xm - kx);
        if (c.wrapU) ddx = Math.min(ddx, c.metresU - ddx);
        const rr = Math.sqrt(dmath.pow(ddx / 2.2, 2) + dmath.pow(ym - ky, 2)) / (width * 0.12);
        if (rr < 1) knot = Math.max(knot, 1 - rr);
      }
      // The walls of a gap inside one texel face each other: it is dark, but tilts nothing.
      let height =
        -depth * (1 - butt * (1 - gapped * gapped)) +
        0.0004 * ring * edge +
        0.0003 * fibre -
        0.0008 * knot;
      let tone =
        (0.66 + 0.22 * h) *
        (1 + 0.08 * ring + 0.06 * fibre) *
        (1 - 0.5 * knot) *
        (0.5 + 0.5 * edge);
      let rough = r.roughness + 0.05 * fibre + 0.1 * (1 - edge);
      // Colour rings at a frequency the strip's V texels can hold (≥ ~4 texels per ring).
      const ring2 = dmath.sin((vy * ringsN + warp * 2.5 + h * 6) * Math.PI * 2);
      const late = smooth(0.1, 0.8, ring2) * (0.75 + 0.25 * fibre);
      let mix = rings * Math.max(late, knot);
      if (grain > 0) {
        const pore = smooth(0.2, 0.55, rowNoise(c, xm, from, 0.03, seed + 53));
        const arris = Math.max(1 - smooth(gap, gap + 0.012, end), rounded - gapped) * edge;
        height += grain * (0.0012 * (late - 0.5) + 0.0005 * fibre - 0.0008 * pore - 0.0012 * arris);
        tone *= 1 - 0.12 * grain * pore;
      }
      if (rays > 0) {
        const fleck = smooth(0.6, 0.8, rowNoise(c, xm, from, 0.03, seed + 23));
        tone *= 1 + 0.25 * rays * fleck;
        mix *= 1 - rays * fleck;
      }
      if (checks > 0) {
        // Soft earlywood erodes, leaving latewood ridges; splits open along the grain.
        const open = split[x] ?? 0;
        height += checks * (0.0006 * late - 0.002 * open);
        tone *= 1 - checks * (0.75 * open + 0.08 * (1 - late));
        rough += checks * 0.1 * (1 - late);
        mix = Math.max(mix, checks * open);
      }
      if (paint > 0) {
        // Paint fails first at board edges and ends, then in blotches across the face.
        const nearEdge = 1 - smooth(gap, gap * 6, d);
        const chip = flaked(c, xm, ym, 0.04, chips, seed + 31, 0.28 + 0.52 * nearEdge);
        const film = paint * (1 - chip);
        height = height * (1 - 0.4 * film) - chip * paint * filmM;
        // The film follows the grain: board tone and rings still read through it, faintly.
        const under = (0.9 + 0.06 * h) * (1 + 0.05 * ring + 0.04 * fibre) * (0.55 + 0.45 * edge);
        tone = tone * (1 - film) + under * film;
        rough = rough * (1 - film) + (paintRough + 0.04 * fibre) * film;
        mix = mix * (1 - film) + paint * chip;
      }
      c.height[i] = height;
      c.tone[i] = tone;
      c.rough[i] = Math.min(1, rough);
      c.mix[i] = mix;
    }
  }
}

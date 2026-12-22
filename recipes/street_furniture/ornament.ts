// The lamp's cast ornament as one height-painted strip: a laurel wreath, the leaves of the coves,
// vase and capital, and one sunk panel of the pedestal, laid end to end along U. Modelling them as
// geometry costs more triangles than the whole post; painted as height they reach the normal map at
// about a millimetre a texel and the post stays a few turned shells. Same enamel as ENAMEL.

import { defineMaterial, dmath, type MaterialPainter, stripRect } from '@developerz.ai/ts23d';

/** Metres of strip each motif occupies along U, in order. */
const LAYOUT = {
  wreath: 0.8,
  cove: 1.2,
  panel: 0.7,
  vase: 0.45,
  capital: 0.45,
  rest: 0.4,
} as const;
export type Motif = Exclude<keyof typeof LAYOUT, 'rest'>;
const SPAN = 4;
const PAD = 1 / 8;
/** The band between the padded rows, metres: what one motif's height or a panel's width covers. */
const BAND = 0.076;

const start = (m: keyof typeof LAYOUT): number => {
  let at = 0;
  for (const [k, w] of Object.entries(LAYOUT)) {
    if (k === m) return at;
    at += w;
  }
  return at;
};

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const wave = (t: number): number => t - Math.floor(t);

/** A leaf blade: `x` across (−1..1 at its widest), `y` along (0 root, 1 tip). Height 0..1. */
function blade(x: number, y: number, tipSharp: number): number {
  if (y <= 0 || y >= 1) return 0;
  const width = dmath.pow(dmath.sin(Math.PI * dmath.pow(y, 0.8)), tipSharp);
  const q = Math.abs(x) / Math.max(1e-3, width);
  if (q >= 1) return 0;
  const body = Math.sqrt(1 - q * q);
  // Two cupped halves either side of a raised midrib, with side veins.
  const rib = 0.35 * (1 - smooth(0, 0.16, q));
  const vein = 0.1 * dmath.sin((y * 9 - q * 2.2) * Math.PI * 2) * smooth(0.1, 0.35, q) * (1 - q);
  return clamp(0.68 * body + rib + vein);
}

/** Upright leaves round a turned band, a dart between each pair, lips at the top. */
function leafRow(fx: number, fy: number, n: number): number {
  const t = wave(fx * n);
  const front = blade((t - 0.5) * 2.05, 0.04 + fy * 0.98, 0.45);
  const u = wave(fx * n + 0.5);
  const back = 0.55 * blade((u - 0.5) * 2.6, 0.02 + fy * 0.96, 0.6);
  return Math.max(front, back);
}

/** Laurel: pairs of leaves springing either side of a berry, overlapping along the garland. */
function laurel(fx: number, fy: number): number {
  const n = 11;
  let h = 0;
  const y = (fy - 0.5) * 2;
  for (let k = -1; k <= 1; k++) {
    const x = wave(fx * n) + k;
    for (const s of [-1, 1]) {
      // Leaf axis leans 32° off the garland, root near the middle line.
      const [dx, dy] = [x - 0.05, (y - s * 0.1) * 0.52];
      const [c, q] = [0.85, s * 0.53];
      const along = dx * c + dy * q;
      const across = -dx * q + dy * c;
      h = Math.max(h, blade(across / 0.27, along / 1.02, 0.75) * (0.8 + 0.2 * (1 - along)));
    }
    const berry = dmath.hypot((x - 0.5) * 2.1, y * 1.15 * 0.95) / 0.3;
    if (berry < 1) h = Math.max(h, 0.45 + 0.55 * Math.sqrt(1 - berry * berry));
  }
  return h * smooth(1, 0.9, Math.abs(y));
}

/** A sunk panel with rounded ends and a rolled edge: `x` along the shaft, `y` across the panel. */
function panel(xm: number, fy: number, length: number): number {
  const half = 0.0385;
  const r = 0.012;
  const [px, py] = [Math.abs(xm - length / 2) - (length / 2 - 0.012), Math.abs(fy - 0.5) * BAND];
  const [qx, qy] = [px + r, py - (half - 0.0065) + r];
  const d = Math.min(Math.max(qx, qy), 0) + dmath.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
  // 0 on the panel's floor, rising through a cove to a bead that stands on the frame.
  const floor = smooth(-0.007, 0.0005, d);
  const bead = dmath.exp(-dmath.pow((d - 0.0015) / 0.0016, 2));
  return clamp(0.72 * floor + 0.3 * bead);
}

const painter: MaterialPainter = (s, kit) => {
  kit.each((i, xm, ym) => {
    const fy = clamp((ym / s.metresV - PAD) / (1 - 2 * PAD));
    let h = 0.5;
    for (const m of ['wreath', 'cove', 'panel', 'vase', 'capital'] as const) {
      const x = xm - start(m);
      if (x < 0 || x >= LAYOUT[m]) continue;
      const fx = x / LAYOUT[m];
      if (m === 'wreath') h = laurel(fx, fy);
      else if (m === 'cove') h = leafRow(fx, fy, 16);
      else if (m === 'panel') h = panel(x, fy, LAYOUT.panel);
      else h = leafRow(fx, fy, 8);
    }
    const sand = kit.noise(xm, ym, 0.006, 0.006, 1, 2);
    s.height[i] = 0.0062 * h + 0.00012 * sand;
    // Rubbed ridges, dull hollows where the dust and old coats of paint gather.
    s.tone[i] = 0.62 + 0.55 * h;
    s.rough[i] = 0.62 - 0.27 * smooth(0.15, 0.75, h) + 0.04 * sand;
    s.metal[i] = 0;
  });
};

export const ORNAMENT = defineMaterial({
  id: 'street_ornament',
  row: 5,
  kind: 'flat',
  scaleMetres: BAND / (1 - 2 * PAD),
  spanMetres: SPAN,
  roughness: 0.36,
  paint: painter,
  description:
    'Black-enamelled cast ornament: laurel wreath, leaf rows, sunk panel (vertex colour = paint).',
  sources: [
    'https://www.nyc.gov/html/dot/downloads/pdf/nycdot-street-lighting-standard-drawings.pdf',
  ],
});

/** UV of a motif: `along` 0..1 the way it repeats (a panel: up the shaft), `up` 0..1 across it. */
export function motifUv(m: Motif): (along: number, up: number) => readonly [number, number] {
  const r = stripRect(ORNAMENT);
  const du = (r.u1 - r.u0) / SPAN;
  const dv = r.v1 - r.v0;
  return (along, up) => [
    r.u0 + (start(m) + along * LAYOUT[m]) * du,
    r.v0 + (PAD + 0.01 + (0.98 - 2 * PAD) * up) * dv,
  ];
}

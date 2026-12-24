// The bluefin against its sources: proportions as percentages of fork length measured on the compiled
// mesh, finlet rows, and the swim numbers read off the baked clips. `bun test recipes/bluefin_tuna`.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, stripRect, swimFindings, triangleCount } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { bodyChain, measureWave } from '../../src/qa/chain-wave.ts';
import { bluefin_tuna, CLIPS, PLAN } from './bluefin_tuna.ts';
import { scaleLossAt } from './colour.ts';
import { finlets, pectoralTip } from './fins.ts';
import { SKIN } from './material.ts';
import { belowZ, FL, plainPoint, topZ, xOf, Z0 } from './shape.ts';

const lod0 = compiled(bluefin_tuna, 0);
const mesh = (name: string): Mesh => {
  const m = lod0.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part ${name}`);
  return m;
};
const span = (m: Mesh, k: 0 | 1 | 2): number => {
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = k; i < m.positions.length; i += 3) {
    const v = m.positions[i] ?? 0;
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return hi - lo;
};
const maxOf = (m: Mesh, k: 0 | 1 | 2): number => {
  let hi = -Infinity;
  for (let i = k; i < m.positions.length; i += 3) hi = Math.max(hi, m.positions[i] ?? 0);
  return hi;
};
const percent = (v: number): number => (100 * v) / FL;
/** Least dip that counts as the groove (metres of skin) and as its painted line (summed colour). */
const GROOVE_DEPTH = 0.0015;
const LINE_DEPTH = 0.4;

interface FlankSample {
  readonly x: number;
  /** Half-width of the skin here, metres: a groove is a dip in it. */
  readonly y: number;
  /** Summed linear colour: the painted groove line is a dip in it. */
  readonly light: number;
}

/** The compiled skin's +Y flank column at the body axis, snout side first, over the gill region. */
function flankColumn(m: Mesh): FlankSample[] {
  const snout = maxOf(m, 0);
  const out: FlankSample[] = [];
  for (let v = 0; v < m.positions.length / 3; v++) {
    const [x, y, z] = [
      m.positions[v * 3] ?? 0,
      m.positions[v * 3 + 1] ?? 0,
      m.positions[v * 3 + 2] ?? 0,
    ];
    const back = (snout - x) / FL;
    if (y <= 0 || Math.abs(z - Z0) > 0.002 || back < 0.15 || back > 0.34) continue;
    const c = [m.colors[v * 3] ?? 0, m.colors[v * 3 + 1] ?? 0, m.colors[v * 3 + 2] ?? 0];
    out.push({ x, y, light: (c[0] ?? 0) + (c[1] ?? 0) + (c[2] ?? 0) });
  }
  return out.sort((a, b) => b.x - a.x);
}

/** X of the rearmost dip in `value` deeper than `depth` against the samples `reach` metres away. */
function rearmostDip(
  column: readonly FlankSample[],
  value: (s: FlankSample) => number,
  depth: number,
  reach = 0.03,
): number | null {
  const near = (x: number): number => {
    let best = column[0];
    for (const s of column) if (best && Math.abs(s.x - x) < Math.abs(best.x - x)) best = s;
    return best ? value(best) : 0;
  };
  // Only where both comparison points exist: at the window's ends a taper would read as a dip.
  const [front, rear] = [column[0]?.x ?? 0, column.at(-1)?.x ?? 0];
  const dips = column.map((s) => ({
    x: s.x,
    dip:
      s.x + reach > front || s.x - reach < rear
        ? -Infinity
        : (near(s.x + reach) + near(s.x - reach)) / 2 - value(s),
  }));
  let found: number | null = null;
  dips.forEach((d, i) => {
    const [a, b] = [dips[i - 1]?.dip ?? -Infinity, dips[i + 1]?.dip ?? -Infinity];
    if (d.dip >= depth && d.dip >= a && d.dip >= b) found = d.x;
  });
  return found;
}

/** The gill cover's rear edge on the compiled skin: carved groove and painted line must agree. */
function gillCoverX(m: Mesh): number {
  const column = flankColumn(m);
  const carved = rearmostDip(column, (s) => s.y, GROOVE_DEPTH);
  const painted = rearmostDip(column, (s) => s.light, LINE_DEPTH);
  if (carved === null || painted === null)
    throw new Error(`no gill cover on the flank (groove ${carved}, line ${painted})`);
  expect(Math.abs(carved - painted)).toBeLessThan(0.012);
  return carved;
}
const inside = (v: number, lo: number, hi: number): void => {
  expect(v).toBeGreaterThanOrEqual(lo);
  expect(v).toBeLessThanOrEqual(hi);
};

describe('proportions, % of fork length (FAO synopsis 62)', () => {
  it('body depth 24 to 28', () => inside(percent(span(mesh('body'), 2)), 24, 28));
  it('head 23 to 26, snout to gill cover on the compiled body', () => {
    const body = mesh('body');
    inside(percent(maxOf(body, 0) - gillCoverX(body)), 23, 26);
  });
  // A fin stands as high as its tip is off the skin where it starts; its root runs on down in the body.
  it('second dorsal 14 to 17', () => {
    inside(percent(maxOf(mesh('fin_dorsal_2'), 2) - topZ(0.5)), 14, 17);
  });
  it('anal 13 to 16', () => {
    const fin = mesh('fin_anal');
    inside(percent(belowZ(0.545) - (maxOf(fin, 2) - span(fin, 2))), 13, 16);
  });
  it('first dorsal stands 11', () => {
    const top = span(mesh('fin_dorsal_1'), 2);
    expect(percent(top)).toBeGreaterThan(10);
    expect(percent(top)).toBeLessThan(13.5);
  });
  it('pectoral 16 to 19, short of the second dorsal', () => {
    const root = plainPoint(0.262, 1.62);
    const tip = pectoralTip(1);
    const length = dmath.hypot(root[0] - tip[0], root[1] - 0.02 - tip[1], root[2] - tip[2]);
    inside(percent(length), 16, 19);
    expect(tip[0]).toBeGreaterThan(xOf(0.5));
  });
  it('keeps the back above the axis at the first dorsal', () => {
    expect(topZ(0.3)).toBeGreaterThan(plainPoint(0.3, Math.PI / 2)[2]);
  });
});

describe('materials', () => {
  // Bands across the strip's V: corselet, flank (both metal), fin, frayed edge (dielectric).
  const bandsOf = (m: Mesh): Set<number> => {
    const r = stripRect(SKIN);
    const out = new Set<number>();
    for (let i = 1; i < m.uvs.length; i += 2)
      out.add(Math.floor((((m.uvs[i] ?? 0) - r.v0) / (r.v1 - r.v0)) * 4));
    return out;
  };
  it('keeps the trunk on the metal bands and every fin off them', () => {
    for (const b of bandsOf(mesh('body'))) expect(b).toBeLessThan(2);
    for (const name of ['fin_dorsal_2', 'fin_anal', 'caudal_fin', 'pectoral_fin_l'])
      for (const b of bandsOf(mesh(name))) expect(b).toBeGreaterThanOrEqual(2);
  });
  it('rubs scales off the hero-side flank only, in patches big enough to read', () => {
    let [near, far] = [0, 0];
    for (let t = 0.3; t < 0.75; t += 0.005)
      for (let h = -0.5; h < 0.5; h += 0.02) {
        if (scaleLossAt(t, h, -1) > 0.5) near++;
        far = Math.max(far, scaleLossAt(t, h, 1));
      }
    expect(near).toBeGreaterThan(200);
    expect(far).toBe(0);
  });
  it('frays the median fins: some of their trailing edge is on the rough margin band', () => {
    expect(bandsOf(mesh('caudal_fin')).has(3)).toBe(true);
    expect(bandsOf(mesh('fin_dorsal_2')).has(3)).toBe(true);
  });
});

/** Water between two fins of a row, metres along the fish: the least at twenty heights both reach. */
function open(ahead: Mesh, behind: Mesh): number {
  const zs = [ahead, behind].map((m) => m.positions.filter((_, i) => i % 3 === 2));
  const low = Math.max(...zs.map((z) => Math.min(...z)));
  const high = Math.min(...zs.map((z) => Math.max(...z)));
  /** Where the fin's outline crosses a height. */
  const at = (m: Mesh, z: number): number[] => {
    const p = (i: number, k: number): number => m.positions[(m.indices[i] ?? 0) * 3 + k] ?? 0;
    return Array.from(m.indices).flatMap((_, i) => {
      const j = i % 3 === 2 ? i - 2 : i + 1;
      if (p(i, 2) < z === p(j, 2) < z) return [];
      return [p(i, 0) + ((p(j, 0) - p(i, 0)) * (z - p(i, 2))) / (p(j, 2) - p(i, 2))];
    });
  };
  let least = high > low ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
  for (let k = 0; k < 20; k++) {
    const z = low + ((high - low) * (k + 0.5)) / 20;
    least = Math.min(least, Math.min(...at(ahead, z)) - Math.max(...at(behind, z)));
  }
  return least;
}

describe('detail by LOD', () => {
  it('has nine dorsal and eight anal finlets on every LOD, each apart from the next', () => {
    // Failure first: far away each row was one yellow plank.
    for (const lod of [0, 1, 2] as const) {
      const rows = finlets(lod).map((m) => ({ m, up: (m.positions[2] ?? 0) > Z0 }));
      expect(rows.length).toBe(17);
      for (const up of [true, false]) {
        const row = rows.filter((r) => r.up === up);
        expect(row.length).toBe(up ? 9 : 8);
        for (let i = 1; i < row.length; i++) {
          const [ahead, behind] = [row[i - 1]?.m, row[i]?.m];
          expect(ahead && behind ? open(ahead, behind) : 0).toBeGreaterThan(0.02);
        }
      }
    }
  });
  it('sees a finlet drawn back into the next one, though both still start where they did', () => {
    const [first, second] = finlets(1);
    if (!first || !second) throw new Error('no finlets');
    const front = Math.max(...first.positions.filter((_, i) => i % 3 === 0));
    const positions = first.positions.map((v, i) => (i % 3 ? v : front - (front - v) * 3));
    expect(open({ ...first, positions }, second)).toBeLessThan(0);
  });
  it('keeps LOD2 to a few hundred triangles', () => {
    const c = compiled(bluefin_tuna, 2);
    expect(c.parts.reduce((t, p) => t + (p.mesh ? triangleCount(p.mesh) : 0), 0)).toBeLessThan(800);
  });
});

describe('swimming', () => {
  const sk = { bones: PLAN.bones };
  const body = bodyChain(sk);
  if (!body) throw new Error('no body chain');
  const wave = (name: string) => {
    const c = CLIPS.find((x) => x.name === name);
    const w = c && measureWave(sk, body, c);
    if (!w) throw new Error(`${name} does not travel`);
    return w;
  };

  it('passes the swim gate', () => {
    expect(swimFindings(lod0).map((f) => f.message)).toEqual([]);
  });
  it('holds the head still against the tail', () => {
    const w = wave('cruise');
    expect((w.excursion[0] ?? 1) / (w.excursion.at(-1) ?? 1)).toBeLessThan(0.35);
  });
  it('cruises inside the measured giant-bluefin tail-beat band', () => {
    const w = wave('cruise');
    inside(w.frequency, 0.8, 1.0);
    inside(w.speed / (w.frequency * body.length), 0.6, 0.8);
  });
  it('bursts faster on the same wave', () => {
    const [c, b] = [wave('cruise'), wave('burst')];
    expect(b.frequency / c.frequency).toBeGreaterThan(3);
    expect(b.wavelength / c.wavelength).toBeCloseTo(1, 0);
  });
  it('has no bite: a tuna has no protruding jaw clip here', () => {
    expect(CLIPS.some((c) => c.name === 'bite')).toBe(false);
  });
});

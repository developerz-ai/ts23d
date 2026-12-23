// The shark against its sources: sourced dimensions on the compiled mesh, the published swim numbers
// measured off the baked clips, and the jaw order of the bite. `bun test recipes/great_white`.

import { describe, expect, it } from 'bun:test';
import {
  createRng,
  dmath,
  type Mesh,
  merge,
  quatRotate,
  swimFindings,
  triangleCount,
  type Vec3,
} from '@developerz.ai/ts23d';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { bodyChain, measureWave } from '../../src/qa/chain-wave.ts';
import { clipPose, jointWorlds } from '../../src/qa/clip-pose.ts';
import {
  arcX,
  COLOUR,
  GILLS,
  gillField,
  L,
  MOUTH,
  plainPoint,
  T_DORSAL,
  T_EYE,
  T_PECTORAL,
  topZ,
  undersideZ,
  widthAt,
  X_MOUTH,
  xOf,
} from './anatomy.ts';
import {
  biteAt,
  copepods,
  DORSAL,
  dorsalCopepods,
  dorsalFin,
  dorsalNotch,
  PECTORAL,
  pectoralRoot,
  pectoralTip,
} from './fins.ts';
import { CLIPS, CRUISE_HZ, great_white, PLAN } from './great_white.ts';
import { REST_GAPE, TUCK_BAND } from './mouth-skin.ts';
import { farGills, PORE_COUNT, SCAR_COUNT, scars } from './skin-detail.ts';
import { eyeMesh, faceDetail } from './trunk.ts';

const lod0 = compiled(great_white, 0);
const mesh = (name: string): Mesh => {
  const m = lod0.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part ${name}`);
  return m;
};
const span = (m: Mesh, k: 0 | 1 | 2): [number, number] => {
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = k; i < m.positions.length; i += 3) {
    const v = m.positions[i] ?? 0;
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return [lo, hi];
};
const near = (v: number, want: number, tol: number): void => {
  expect(Math.abs(v / want - 1)).toBeLessThan(tol);
};
const clip = (name: string) => {
  const c = CLIPS.find((x) => x.name === name);
  if (!c) throw new Error(`no clip ${name}`);
  return c;
};
const sk = { bones: PLAN.bones };

describe('sourced dimensions', () => {
  it('is 4.5 m from snout to upper caudal tip', () => {
    const all = lod0.parts.flatMap((p) => (p.mesh ? [span(p.mesh, 0)] : []));
    near(Math.max(...all.map((s) => s[1])) - Math.min(...all.map((s) => s[0])), L, 0.01);
  });

  it('has the drone-measured body width', () => {
    const [lo, hi] = span(mesh('body'), 1);
    near(hi - lo, (0.197 * 450 - 4.84) / 100, 0.02);
  });

  it('stands the first dorsal its height above the back, over the pectoral rear', () => {
    near(span(mesh('dorsal_fin'), 2)[1] - topZ(T_DORSAL + 0.3 / L), DORSAL.height, 0.02);
    // Compagno: the origin sits over the pectoral's inner margin, root rear to free tip.
    expect(xOf(T_DORSAL)).toBeLessThan(pectoralRoot(1, T_PECTORAL + 0.09)[0]);
    expect(xOf(T_DORSAL)).toBeGreaterThan(pectoralTip(1)[0]);
  });

  it('gives the pectoral its leading-edge length', () => {
    const [a, b] = [pectoralRoot(1, T_PECTORAL), pectoralTip(1)];
    near(dmath.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), PECTORAL.margin, 0.05);
  });

  it('cuts exactly five gill slits into the flank', () => {
    let count = 0;
    let inside = false;
    for (let t = 0.1; t < 0.33; t += 0.0005) {
      const on = gillField(t, Math.PI / 2).slit > 0.5;
      if (on && !inside) count++;
      inside = on;
    }
    expect(count).toBe(GILLS.length);
    expect(count).toBe(5);
  });

  it('keeps LOD2 to a few hundred triangles', () => {
    const c = compiled(great_white, 2);
    const n = c.parts.reduce((t, p) => t + (p.mesh ? triangleCount(p.mesh) : 0), 0);
    expect(n).toBeLessThan(800);
  });

  it('carries its fights: a notch bitten from the first dorsal, copepods clinging to it', () => {
    expect(dorsalNotch(0.56)).toBeGreaterThan(0.3);
    expect(dorsalNotch(0.2)).toBeLessThan(0.01);
    const seats = dorsalCopepods();
    expect(seats.length).toBeGreaterThan(4);
    const fin = mesh('dorsal_fin');
    expect(triangleCount(fin)).toBeGreaterThan(triangleCount(dorsalFin(0)));
    expect(copepods(2, seats)).toEqual([]);
  });

  it('carries a healed bite across a pectoral: a crescent of tooth scars, clear of the root', () => {
    let peak = 0;
    for (let u = 0; u <= 1; u += 0.01)
      for (let c = 0; c <= 1; c += 0.01) peak = Math.max(peak, biteAt(u, c));
    expect(peak).toBeGreaterThan(0.8);
    expect(biteAt(0.02, 0.1)).toBeLessThan(0.05);
  });

  it('cuts the notch into the generated trailing edge, not only into dorsalNotch', () => {
    // dorsalFin(0) is a plate loft: 27 rings at u = 0.992 i / 26, 19 vertices each (trailing
    // edge at j 0, leading edge at j 9), then two poles.
    const fin = dorsalFin(0);
    const P = fin.positions;
    expect(P.length / 3).toBe(27 * 19 + 2);
    const at = (i: number, j: number): [number, number] => [
      P[(i * 19 + j) * 3] ?? 0,
      P[(i * 19 + j) * 3 + 2] ?? 0,
    ];
    const u = (i: number) => (0.992 * i) / 26;
    // The unnotched profile at ring 15 (u 0.57): the trailing edge between rings 12 and 18 (u 0.46,
    // 0.69, where the notch is zero), measured along the chord toward the leading edge.
    const pull = (i: number, lo: number, hi: number): number => {
      const [a, b] = [at(lo, 0), at(hi, 0)];
      const k = (u(i) - u(lo)) / (u(hi) - u(lo));
      const t: [number, number] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      const lead = at(i, 9);
      const c: [number, number] = [lead[0] - t[0], lead[1] - t[1]];
      const p = at(i, 0);
      return ((p[0] - t[0]) * c[0] + (p[1] - t[1]) * c[1]) / (c[0] * c[0] + c[1] * c[1]);
    };
    // dorsalNotch(0.572) ≈ 0.37 of the chord; the profile's own bend is a few hundredths.
    expect(pull(15, 12, 18)).toBeGreaterThan(0.25);
    // Away from the notch the same measure finds no dip.
    expect(Math.abs(pull(9, 6, 12))).toBeLessThan(0.05);
  });
});

describe('close-up detail', () => {
  const rng = (): ReturnType<typeof createRng> => createRng(7);

  it('puts the ampullae, nostrils and scars at LOD0 only', () => {
    expect(faceDetail(0, rng()).length).toBeGreaterThan(PORE_COUNT);
    expect(faceDetail(2, rng()).length).toBe(0);
    expect(scars(rng()).length).toBeGreaterThanOrEqual(SCAR_COUNT);
    const far = compiled(great_white, 2).parts.find((p) => p.name === 'body')?.mesh;
    expect(far ? triangleCount(far) : Infinity).toBeLessThan(triangleCount(mesh('body')) / 50);
  });

  it('scratches the snout, ahead of the eye on the right', () => {
    // Failure first: every scar lay behind the gills, and the snout that meets the seals was new.
    const snout = scars(rng()).filter((m) => (m.positions[0] ?? 0) > plainPoint(T_EYE, 1.2)[0]);
    expect(snout.length).toBe(5);
    for (const m of snout) expect(m.positions[1] ?? 0).toBeLessThan(0);
  });

  it('draws five dark gill slits a side on the far shark, facing out', () => {
    // Failure first: near they are grooves; far the skin has eight sides and they were gone.
    const slits = farGills();
    expect(slits.length).toBe(10);
    for (const m of slits)
      for (let i = 0; i < m.indices.length; i += 3) {
        const p = [0, 1, 2].map((k) => {
          const v = (m.indices[i + k] ?? 0) * 3;
          return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
        });
        const [a = [], b = [], c = []] = p;
        const e = (q: number[], k: number): number => (q[k] ?? 0) - (a[k] ?? 0);
        const ny = e(b, 2) * e(c, 0) - e(b, 0) * e(c, 2);
        expect(ny * (a[1] ?? 0)).toBeGreaterThan(0);
      }
  });

  it('places the same scars and pores every build', () => {
    const a = merge(scars(rng()));
    const b = merge(scars(rng()));
    expect([...a.positions]).toEqual([...b.positions]);
    const c = merge(faceDetail(0, rng()));
    const d = merge(faceDetail(0, rng()));
    expect([...c.positions]).toEqual([...d.positions]);
  });

  it('has a black eye: nothing in it or on its lid is lighter than the skin round it', () => {
    const lum = (c: ArrayLike<number>, i: number) =>
      0.2126 * (c[i] ?? 0) + 0.7152 * (c[i + 1] ?? 0) + 0.0722 * (c[i + 2] ?? 0);
    const skin = lum(COLOUR.backDark, 0);
    for (const lod of [0, 1, 2] as const) {
      const c = eyeMesh(1, lod).colors;
      for (let i = 0; i < c.length; i += 3) expect(lum(c, i)).toBeLessThan(skin);
    }
  });

  it('has a conical snout: from tip to eye the sides stay near a straight cone, never inside it', () => {
    // As a dome it was 2.3 times as wide as the cone a fifth of the way back; rounding the tip
    // off a cone costs 1.63 there and next to nothing by the eye.
    const cone = widthAt(T_EYE);
    // Pinched, it would be a needle on a wide head: rounding only ever adds to the cone.
    for (const k of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const wide = widthAt(T_EYE * k) / (cone * k);
      expect(wide).toBeLessThan(1.85 - 0.85 * k);
      expect(wide).toBeGreaterThan(1.5 - 0.5 * k);
    }
  });

  it('shows the upper teeth below the lip with the mouth at rest', () => {
    expect(span(mesh('jaw_upper'), 2)[0]).toBeLessThan(undersideZ(arcX(0), 0) - 0.01);
  });

  it('rests the lower jaw a little open', () => {
    expect(REST_GAPE).toBeGreaterThan(0);
    expect(span(mesh('jaw_lower'), 2)[0]).toBeLessThan(undersideZ(X_MOUTH - 0.12, 0) - 0.02);
  });
});

describe('swimming', () => {
  const body = bodyChain(sk);
  if (!body) throw new Error('no body chain');
  const wave = (name: string) => {
    const w = measureWave(sk, body, clip(name));
    if (!w) throw new Error(`${name} does not travel`);
    return w;
  };

  it('passes the swim gate', () => {
    expect(swimFindings(lod0).map((f) => f.message)).toEqual([]);
  });

  it('cruises at the white shark tail-beat frequency with a thrust-producing wave', () => {
    const w = wave('cruise');
    near(w.frequency, CRUISE_HZ, 0.03);
    const tail = w.excursion.at(-1) ?? 0;
    const st = (w.frequency * tail) / w.speed;
    expect(st).toBeGreaterThan(0.24);
    expect(st).toBeLessThan(0.35);
    expect(w.heading).toBe('tailward');
    expect(w.speed / (w.frequency * w.wavelength)).toBeLessThan(0.9);
  });

  it('bursts by frequency alone', () => {
    const [c, b] = [wave('cruise'), wave('burst')];
    expect(b.frequency / c.frequency).toBeGreaterThan(3);
    near((b.excursion.at(-1) ?? 0) / (c.excursion.at(-1) ?? 1), 1, 0.15);
  });

  it('ships every swim clip and turns both ways', () => {
    expect(CLIPS.map((c) => c.name).sort()).toEqual(
      ['bite', 'burst', 'cruise', 'cstart_l', 'cstart_r', 'idle', 'turn_l', 'turn_r'].sort(),
    );
  });
});

describe('bite', () => {
  const c = clip('bite');
  const sample = (n: number) => Array.from({ length: n + 1 }, (_, i) => (i / n) * c.seconds);
  const jawDrop = (t: number): number => {
    const w = jointWorlds(sk, clipPose(c, t));
    const [jaw, head] = [w.get('jaw_lower_0'), w.get('spine_0')];
    if (!jaw || !head) throw new Error('missing joints');
    const q = jaw.rot;
    return 2 * dmath.atan2(dmath.hypot(q[0], q[1], q[2]), Math.abs(q[3]));
  };
  const slide = (t: number): number => clipPose(c, t).translation.get('jaw_upper_0')?.[0] ?? 0;
  /** How far the upper jaw's front has come down, in the head's frame. */
  const sink = (t: number): number => {
    const bone = PLAN.bones.find((b) => b.name === 'jaw_upper_0');
    const pose = clipPose(c, t);
    if (!bone) throw new Error('no upper jaw bone');
    const d: Vec3 = [
      bone.tail[0] - bone.head[0],
      bone.tail[1] - bone.head[1],
      bone.tail[2] - bone.head[2],
    ];
    const r = quatRotate(pose.rotation.get('jaw_upper_0') ?? [0, 0, 0, 1], d);
    return d[2] - r[2] - (pose.translation.get('jaw_upper_0')?.[2] ?? 0);
  };

  it('throws the upper jaw forward and down to meet the lower jaw as it closes [TM84, W01]', () => {
    const ts = sample(240);
    const gape = ts.map(jawDrop);
    const out = ts.map(slide);
    const iGape = gape.indexOf(Math.max(...gape));
    const iOut = out.indexOf(Math.max(...out));
    expect(iOut).toBeGreaterThan(iGape);
    expect(Math.max(...out)).toBeGreaterThan(0.03);
    expect(sink(ts[iOut] ?? 0)).toBeGreaterThan(0.03);
    // Met, not shut: the lower jaw is still a little open, on the protruded upper jaw.
    expect(gape[iOut] ?? 0).toBeGreaterThan(0.05);
    expect(gape[iOut] ?? 0).toBeLessThan(0.5 * (gape[iGape] ?? 0));
  });

  it('keeps the protrusion inside the published bound', () => {
    expect(Math.max(...sample(240).map(slide))).toBeLessThan(0.3 * 0.24 * L);
  });

  it('covers the mouth pocket to its sides at rest and tucks no further than its band', () => {
    const [lo, hi] = span(mesh('jaw_lower'), 1);
    expect(hi - lo).toBeGreaterThan(2 * MOUTH.half);
    expect(hi - lo).toBeLessThan(2 * (MOUTH.half + TUCK_BAND));
  });
});

describe('pectoral fins far away', () => {
  it('stay grey above: a leading edge as white as the belly bled over half of the upper face', () => {
    for (const name of ['pectoral_fin_l', 'pectoral_fin_r']) {
      const fin = ([0, 1, 2] as const).map((lod) => {
        const a = compiled(great_white, lod);
        return { ...a, parts: a.parts.filter((p) => p.name === name) };
      });
      // It stood 15 to 22 off. Near, the right fin alone has its pale bite scar: that is 5 to 6 by itself.
      for (const { lod, apart } of lodColour(fin))
        expect({ name, lod, near: apart < 7 }).toEqual({ name, lod, near: true });
    }
  });
});

// What the kind hands a recipe that grooms its own coat: spec-level card counts reach the fur
// passes, and `info.rig` + `info.bare` let a recipe grow and skin head fur with the kind's own
// functions instead of re-implementing them.

import { describe, expect, it } from 'bun:test';
import { compile, createRng, dmath, type Mesh, place, Ts23dError } from '../core/index.ts';
import { type CreatureInfo, type CreatureOptions, defineCreature } from './creature.ts';
import { checkCreature } from './creature-check.ts';
import { v3 } from './creature-curve.ts';
import { earMesh } from './creature-ears.ts';
import { headLayout } from './creature-head.ts';
import { creatureHeadFur } from './creature-head-fur.ts';
import { earFrame } from './creature-head-parts.ts';
import { bonesOf } from './creature-skeleton.ts';
import type { CreatureSpec } from './creature-spec.ts';

const WOLF: CreatureSpec = {
  skeleton: 'quadruped',
  family: 'canid',
  mass: 40,
  length: 1.15,
  height: 0.8,
  colours: {
    coat: [0.4, 0.35, 0.3],
    nose: [0.02, 0.02, 0.02],
    iris: [0.6, 0.4, 0.1],
    keratin: [0.1, 0.09, 0.08],
  },
};

/** Nothing here reads a colour: the sculpt and the cards alone. */
const SHAPE = { paint: false } as const;

const tris = (m: Mesh | null | undefined): number => (m ? m.indices.length / 3 : 0);

describe('spec-level fur density', () => {
  it('refuses a card count that is not positive, naming the field', () => {
    for (const fur of [{ density: 0 }, { guard: -5 }]) {
      expect(() => checkCreature({ ...WOLF, fur })).toThrow(Ts23dError);
      expect(() => checkCreature({ ...WOLF, fur })).toThrow('fur.');
    }
  });

  it('half the undercoat and guard counts grow about half the cards, body and head', () => {
    const cards = (fur?: CreatureSpec['fur']): [number, number] => {
      const spec = { ...WOLF, ...(fur ? { fur } : {}) };
      const c = compile(defineCreature({ name: 'furred', spec, options: SHAPE }), { lod: 1 });
      const of = (name: string): number => tris(c.parts.find((p) => p.name === name)?.mesh);
      return [of('fur'), of('head_fur')];
    };
    const [body, head] = cards();
    const [halfBody, halfHead] = cards({ density: 900, guard: 260 });
    expect(body).toBeGreaterThan(1000);
    expect(halfBody / body).toBeGreaterThan(0.4);
    expect(halfBody / body).toBeLessThan(0.6);
    expect(halfHead / head).toBeGreaterThan(0.35);
    expect(halfHead / head).toBeLessThan(0.65);
  }, 120_000);
});

describe('grooming with the kind’s rig', () => {
  it('a recipe grows head fur from info.bare and skins it with info.rig, piece by piece', () => {
    const seen: CreatureInfo[] = [];
    const asset = defineCreature({
      name: 'self_groomed',
      spec: { ...WOLF, cards: false },
      options: SHAPE,
      extra: (_ctx, info) => void seen.push(info),
    });
    const c = compile(asset, { lod: 1 });
    const info = seen[0];
    if (!info) throw new Error('extra did not run');
    expect(c.parts.map((p) => p.name)).not.toContain('head_fur');
    // The head part is pitched about the atlas: back to head-local, then the kind's own pass.
    const part = c.parts.find((p) => p.name === info.parts.head)?.mesh;
    if (!part) throw new Error('no head mesh');
    const pitch = info.bones.head.pitch;
    const local = place(part, { pitch: -pitch });
    const cards = creatureHeadFur(local, WOLF, info.bare, {
      lod: 1,
      rng: createRng(7),
    });
    expect(tris(cards)).toBeGreaterThan(100);
    if (!cards) return;
    const skinned = info.rig.pieces(place(cards, { pitch }), 'head', info.bones.head.atlas);
    expect(skinned.joints?.length).toBe((skinned.positions.length / 3) * 4);
    // Rigid per card: the four vertices of a card's first quad share one set of joints.
    const j = skinned.joints ?? new Uint16Array();
    expect([...j.slice(0, 4)]).toEqual([...j.slice(4, 8)]);
    // No card on the nose leather.
    for (let i = 0; i < cards.positions.length; i += 3) {
      const d = dmath.hypot(
        (cards.positions[i] ?? 0) - info.bare.nose[0],
        Math.abs(cards.positions[i + 1] ?? 0) - Math.abs(info.bare.nose[1]),
        (cards.positions[i + 2] ?? 0) - info.bare.nose[2],
      );
      expect(d).toBeGreaterThan(info.bare.noseR * 0.5);
    }
  }, 120_000);
});

describe('face.earWidth', () => {
  /** Width of the left ear at half its height, metres. */
  const earSpan = (earWidth?: number): number => {
    const spec: CreatureSpec = {
      ...WOLF,
      face: { ears: 'erect', ...(earWidth ? { earWidth } : {}) },
    };
    const l = headLayout(bonesOf(spec), spec);
    const grey = (): [number, number, number] => [1, 1, 1];
    const P = earMesh(l, spec, 0, { back: grey, inside: grey })?.positions ?? [];
    const { up, side } = earFrame();
    let [lo, hi] = [0, 0];
    for (let i = 0; i < P.length; i += 3) {
      if ((P[i + 1] ?? 0) < 0) continue;
      const d = v3.sub([P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0], l.ear ?? [0, 0, 0]);
      if (Math.abs(v3.dot(d, up) - 0.5 * l.earHeight) > 0.06 * l.earHeight) continue;
      lo = Math.min(lo, v3.dot(d, side));
      hi = Math.max(hi, v3.dot(d, side));
    }
    return hi - lo;
  };

  it('refuses a width outside 0.5..2, naming the field', () => {
    expect(() => checkCreature({ ...WOLF, face: { earWidth: 3 } })).toThrow('face.earWidth');
  });

  it('1.4 makes the blade about 1.4× as wide at mid height; 1 is the default blade', () => {
    const base = earSpan();
    expect(base).toBeGreaterThan(0.01);
    expect(earSpan(1)).toBe(base);
    const wide = earSpan(1.4) / base;
    expect(wide).toBeGreaterThan(1.25);
    expect(wide).toBeLessThan(1.55);
  });
});

describe('options.head and options.body: a recipe sculpts its own forms', () => {
  const SPEC: CreatureSpec = { ...WOLF, cards: false, face: { ears: 'none' } };
  const lods: number[] = [];

  /** The head's top over the head height, and the body's widest |y| within 3 cm of the left
   *  stifle's height and x, each side: of one LOD1 build, with the hooks or without. */
  const built = (hooks: CreatureOptions) => {
    let info: CreatureInfo | undefined;
    const asset = defineCreature({
      name: 'landmarked',
      spec: SPEC,
      options: { ...SHAPE, ...hooks },
      extra: (_ctx, i) => {
        info = i;
      },
    });
    const { parts } = compile(asset, { lod: 1 });
    const mesh = (name: string) => parts.find((p) => p.name === name)?.mesh?.positions;
    const [head, body] = [mesh('head'), mesh('body')];
    const K = bonesOf(checkCreature(SPEC)).legs.find((l) => l.name === 'hind')?.joints[1];
    if (!info || !head || !body || !K) throw new Error('no info, head, body or stifle');
    let [top, left, right] = [-Infinity, 0, 0];
    for (let i = 2; i < head.length; i += 3) top = Math.max(top, head[i] ?? 0);
    for (let i = 0; i < body.length; i += 3)
      if (Math.abs((body[i] ?? 0) - K[0]) < 0.03 && Math.abs((body[i + 2] ?? 0) - K[2]) < 0.03) {
        left = Math.max(left, body[i + 1] ?? 0);
        right = Math.max(right, -(body[i + 1] ?? 0));
      }
    return { crown: top / info.head.H, left, right };
  };
  const plain = built({});
  // Both hooks in one build: the head and the body are separate sculpts.
  const own = built({
    head: (l) => [
      {
        shape: 'ellipsoid',
        at: [0.4 * l.lc, 0, 0.5 * l.H],
        size: [0.3 * l.lc, 0.3 * l.W, 0.7 * l.H],
        blend: 0.1 * l.L,
      },
    ],
    body: (b, lod) => {
      lods.push(lod);
      const K = b.legs.find((l) => l.name === 'hind')?.joints[1] ?? [0, 0, 0];
      // A patella knob proud of the outer stifle, left side (the sculpt mirrors it).
      return [{ shape: 'sphere', at: [K[0], K[1] + 0.05, K[2]], size: 0.03, blend: 0.01 }];
    },
  });

  it('a dome over the braincase raises the crown; without the hook the head is the kind’s', () => {
    expect(own.crown).toBeGreaterThan(plain.crown + 0.3);
  });

  it('a knob on the stifle stands proud on both sides; without the hook the body is the kind’s', () => {
    expect(own.left).toBeGreaterThan(plain.left + 0.02);
    expect(own.right).toBeGreaterThan(plain.right + 0.02);
    // The hook is told the LOD: the far legs are tubes outside the sculpt.
    expect(lods).toEqual([1]);
  });
});

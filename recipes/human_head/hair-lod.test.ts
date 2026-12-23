// The human's hair at the far LODs (D585–D587), measured on the compiled LOD1 and LOD2: the
// cards lie on the hair shell instead of standing off the skull as shards (LOD0's locks: p90
// 7 mm, p99 15 mm off what is under them), they still cover the scalp, the beard keeps its value
// (its paint alone faded toward skin over LOD2's 2.6 cm triangles) and the hair renders the same
// colour at LOD1 and LOD2.

import { describe, expect, it } from 'bun:test';
import { stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { cardStandoff, hairLook, quantile } from '../_lib/bust/hair.ts';
import { SK } from '../_lib/bust/human/spec.ts';
import { hairValue } from '../_lib/face/hair-cards.ts';
import { SKIN_WET } from '../_lib/face/skin-strip.ts';
import { beardline, hairline } from './hair.ts';
import { human_head } from './human_head.ts';

const near = compiled(human_head, 1);
const far = compiled(human_head, 2);
const mm = (m: number): number => Math.round(m * 10000) / 10;
const lum = (c: Vec3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const skull: Vec3 = [(SK.glabella[0] + SK.occiput[0]) / 2, 0, SK.euryon[2]];

describe('human hair at LOD2 (D585)', () => {
  // Before: p90 27.5 mm, the farthest 64 mm — a fan of wide shards off a bald-looking skull; laid
  // flat, still loose wire at its outline.
  it('is the hair shell, with no card to stand off it', () => {
    expect(far.parts.map((p) => p.name)).not.toContain('hair');
  });

  it('covers the scalp with hair (cards or the shell in the hair colour)', () => {
    const look = hairLook(far, { centre: skull, line: hairline });
    expect(look.rays).toBeGreaterThan(150);
    expect(lum(look.color)).toBeLessThan(0.08);
  });
});

describe('human hair at LOD1 (D586)', () => {
  // Before: p99 35 mm, the farthest 61 mm — a few spiky two-segment cards.
  it('lies on the head', () => {
    const d = cardStandoff(near);
    expect(mm(quantile(d, 0.99))).toBeLessThan(25);
    expect(mm(quantile(d, 1))).toBeLessThan(40);
  });

  it('covers the scalp with cards', () => {
    expect(hairLook(near, { centre: skull, line: hairline }).cards).toBeGreaterThan(0.8);
  });
});

describe('human parting at LOD1', () => {
  // Before: 0.82, one bare patch: the comb switched sides at the parting, and the few far locks
  // were spread evenly.
  it('is covered by locks from the hairline back', () => {
    const line = (p: Vec3): number =>
      Math.max(hairline(p) + 0.008, SK.glabella[0] - 0.09 - p[0], SK.euryon[2] + 0.03 - p[2]);
    const look = hairLook(near, { centre: skull, line, rays: 3000 });
    expect(look.rays).toBeGreaterThan(100);
    expect(look.cards).toBeGreaterThan(0.85);
  }, 120_000);
});

describe('human hair colour across LODs (D587)', () => {
  const chin: Vec3 = [SK.glabella[0] - 0.05, 0, SK.glabella[2] - 0.08];
  // Before: the LOD2 beard met 1.43 × LOD1's value (cards gone, the paint fading to skin).
  it('keeps the beard value at LOD2', () => {
    const at = (a: typeof near): number =>
      lum(hairLook(a, { centre: chin, line: beardline, rays: 1200 }).color);
    const k = at(far) / at(near);
    expect(k).toBeGreaterThan(0.8);
    expect(k).toBeLessThan(1.25);
  });

  // Seen from the top, the back and the side (the mean of the three: one spot is one card).
  it('renders the hair the same colour at LOD1 and LOD2', () => {
    const value = (a: typeof near): number =>
      VIEWS.reduce((s, dir) => s + lum(hairValue(a, skull, dir)), 0) / VIEWS.length;
    expect(Math.abs(value(far) / value(near) - 1)).toBeLessThan(0.1);
  });
});

const VIEWS: readonly Vec3[] = [
  [-0.3, 0.2, 1],
  [-1, 0.3, 0.5],
  [-0.2, 1, 0.4],
];

describe('human lips at LOD1', () => {
  it('fails if they wear the wet strip: on centimetre triangles its light ended in white teeth', () => {
    const wet = stripRect(SKIN_WET);
    const head = near.parts.find((p) => p.name === 'head')?.mesh;
    const rows = Array.from(
      { length: (head?.uvs.length ?? 0) / 2 },
      (_, i) => head?.uvs[i * 2 + 1],
    );
    expect(rows.length).toBeGreaterThan(1000);
    expect(rows.filter((v = 0) => v > wet.v0 && v < wet.v1).length).toBe(0);
  });
});

describe('human hair at LOD0', () => {
  const close = compiled(human_head, 0);

  // Before: the first two centimetres of every lock lay under the skin, and over the forehead no lock
  // from further up covers them: a bald patch behind the hairline.
  it('covers the front of the scalp with locks, from the hairline back', () => {
    const line = (p: Vec3): number =>
      Math.max(hairline(p) + 0.006, SK.glabella[0] - 0.07 - p[0], SK.glabella[2] + 0.04 - p[2]);
    const look = hairLook(close, { centre: skull, line, rays: 3000 });
    expect(look.rays).toBeGreaterThan(60);
    expect(look.cards).toBeGreaterThan(0.8);
  }, 120_000);

  // Before: a row of white teeth along the lower lip, where wet triangles met the beard.
  it('leaves the lips dry', () => {
    const wet = stripRect(SKIN_WET);
    const uvs = close.parts.find((p) => p.name === 'head')?.mesh?.uvs ?? [];
    expect(uvs.length).toBeGreaterThan(1000);
    expect(Array.from(uvs).filter((v, i) => i % 2 === 1 && v > wet.v0 && v < wet.v1).length).toBe(
      0,
    );
  }, 120_000);
});

// The face-check suites every bust shares (not exported): the bare LOD0 skin, soft and built, and
// the bands its face and pointed ears must hold. face-check.test.ts (goblin), face-check-elf and
// face-check-human read them: a LOD0 skull takes seconds to sample, so each head has its own file.

import { beforeAll, expect, it } from 'bun:test';
import { type Field, sculptField } from '@developerz.ai/ts23d';
import { skullLandmarks, skullOf } from '../face/skull.ts';
import { type BustRecipe, bustEdits } from './bust.ts';
import { BUILD } from './bust-checks.ts';
import { type EarGraft, graftFrame, graftLine } from './ear-graft.ts';
import { measureCheek, measureEar, measureOrbit } from './face-check.ts';

const fields = new Map<string, Field>();

/** A bust's bare skin at LOD0 (no hair, no outfit); `soft` leaves out its feature edits: the
 *  warped base alone, as the busts were before D570–D576. Built once per bust, by the
 *  suites' `beforeAll` (a field takes seconds: more than one test's time on a busy machine). */
export function skinOf(b: BustRecipe, soft = false): Field {
  const key = `${b.spec.H}:${b.spec.skin.join(',')}:${soft}`;
  const hit = fields.get(key);
  if (hit) return hit;
  const f = buildSkin(b, soft);
  fields.set(key, f);
  return f;
}

function buildSkin(b: BustRecipe, soft: boolean): Field {
  const bare: BustRecipe = { ...b, hair: () => [], outfit: () => [] };
  if (soft) {
    const { features: _f, ...rest } = bare;
    return sculptField(bustEdits(rest, 4, 0).edits, { color: b.spec.skin, mirror: 'y' }).field;
  }
  return sculptField(bustEdits(bare, 4, 0).edits, { color: b.spec.skin, mirror: 'y' }).field;
}

/** The landmarks of a bust's own skull (the human's build narrows the shared hero's shoulders). */
export function landmarks(b: BustRecipe): ReturnType<typeof skullLandmarks> {
  if (!b.skull) throw new Error('a bust without a skull stage has no landmarks to hold');
  return skullLandmarks(skullOf(b.skull, b.spec));
}

/** The face's structure (D570–D572): `depth` of the orbit and `cheek` over the jaw, ÷ H and metres. */
export function faceStructure(name: string, b: BustRecipe, depth: number, cheek: number): void {
  const k = landmarks(b);
  const H = b.spec.H;
  let base: ReturnType<typeof measureOrbit>;
  let o: ReturnType<typeof measureOrbit>;
  let cheeks: number[];
  beforeAll(() => {
    const [soft, built] = [skinOf(b, true), skinOf(b)];
    base = measureOrbit(soft, b.eye.centre, b.eye.r, b.eye.iris);
    o = measureOrbit(built, b.eye.centre, b.eye.r, b.eye.iris);
    cheeks = [soft, built].map((f) => measureCheek(f, k.zygion, k.gonion, H));
  }, BUILD);
  it(`${name}: the soft base fails every band (shallow orbit, no lid margin, flat cheek)`, () => {
    expect(base.depth / H).toBeLessThan(depth);
    expect(base.lid < 0.0015 || base.lid > 0.0045).toBe(true);
    expect(cheeks[0]).toBeLessThan(cheek);
  });
  it(`${name}: the brow overhangs the orbit, the lid has a margin, the cheekbone stands out`, () => {
    expect(o.depth / H).toBeGreaterThanOrEqual(depth);
    // The brow stays a brow: no more than 7 % H ahead of the cornea.
    expect(o.shelf / H).toBeLessThan(0.07);
    expect(o.lid).toBeGreaterThanOrEqual(0.0015);
    expect(o.lid).toBeLessThanOrEqual(0.0045);
    expect(cheeks[1]).toBeGreaterThanOrEqual(cheek);
  });
}

/** A pointed ear's cartilage from mid-blade to the tip (D573, D574), against the base's film. */
export function earBlade(name: string, b: BustRecipe, graft: EarGraft): void {
  const k = landmarks(b);
  const measure = (f: Field, g: EarGraft) =>
    measureEar(f, graftLine(k, g), graftFrame(k, g).f.w, k.eye[2], k.euryon[1], b.spec.H);
  let film: ReturnType<typeof measureEar>;
  let e: ReturnType<typeof measureEar>;
  beforeAll(() => {
    film = measure(skinOf(b, true), graft);
    e = measure(skinOf(b), graft);
  }, BUILD);
  it(`${name}: the base's stretched ear alone is a film (no cartilage at the tip)`, () => {
    expect(film.thick[2]).toBeLessThan(0.002);
  });
  it(`${name}: the ear is cartilage at least 4 mm thick from mid-blade to the tip`, () => {
    expect(e.thick[1]).toBeGreaterThanOrEqual(0.004);
    expect(e.thick[2]).toBeGreaterThanOrEqual(0.004);
    expect(Math.max(...e.thick)).toBeLessThan(0.013);
  });
}

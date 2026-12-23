// The roughness a hair card hands the strand lobes: on our strand strips the fibre's own (the strip
// holds the card's, `CARD_ROUGH` more, for renderers that light a card as one sheet); on a recipe's
// own strand material and on a texture set exactly what they say, never glossier.

import { afterAll, afterEach, describe, expect, it } from 'bun:test';
import { compile, defineAsset, type Mesh, type PartOptions } from '../../core/index.ts';
import {
  CARD_ROUGH,
  CREATURE_MATERIALS,
  defineMaterial,
  mappedOnto,
  materialSnapshot,
  resetMaterials,
  type StripId,
  strandCells,
  stripRect,
  type UvRect,
} from '../../material/index.ts';
import { cameraFor } from '../beauty.ts';
import { sheetTextures } from '../texture.ts';
import { checker, png, quad } from '../texture-set-fixtures.ts';
import { newHit } from './bvh.ts';
import { makeSky } from './sky.ts';
import { newSurf, surfAt } from './surf.ts';
import { buildWorld } from './world.ts';

const restoreMaterials = materialSnapshot();
resetMaterials();
afterEach(resetMaterials);
afterAll(restoreMaterials);

/** The 1 m quad facing +X, its UVs laid over `r` of the sheet, a rect of `strip`. */
function card(r: UvRect, strip: string): Mesh {
  const m = quad();
  const uvs = m.uvs.map((x, i) => (i % 2 ? r.v0 + x * (r.v1 - r.v0) : r.u0 + x * (r.u1 - r.u0)));
  return mappedOnto({ ...m, uvs }, strip as StripId);
}

/** The roughness the path tracer reads in the middle of `m` on a creature, under an ORM of `green`. */
function roughOf(m: Mesh, green: number, part: PartOptions = {}): number {
  const asset = compile(
    defineAsset({
      name: 'tuft',
      kind: 'creature',
      budget: { triangles: [2, 2, 2], textureSets: { count: 1, size: 1024 } },
      build: (ctx) => ctx.part('fur', m, { surface: 'cutout', ...part }),
    }),
  );
  const px = (g: number): Uint8Array => new Uint8Array(4 * 64 * 64).fill(g);
  const sheet = { size: 64, albedo: px(255), normal: px(128), orm: px(green) };
  const sky = makeSky({ sun: [0, 0, 1], sunColor: [1, 1, 1] });
  const cam = cameraFor(asset, { width: 16, height: 16 });
  const w = buildWorld(asset, cam, sheetTextures(sheet), { sky, floor: false });
  const [from, along, hit, s] = [[2, 0.1, 0.13], [-1, 0, 0], newHit(), newSurf()];
  expect(w.bvh.closest(from, along, Infinity, hit)).toBe(true);
  surfAt(w, hit, from, along, s);
  return s.rough;
}

describe('the roughness of a hair card', () => {
  it('is the fibre’s on our strand strips: hair and fur keep the gloss they had in heroes', () => {
    defineMaterial(CREATURE_MATERIALS.hair_locks);
    defineMaterial(CREATURE_MATERIALS.fur_clumps);
    const [lock] = strandCells('hair_locks', 'lock');
    const [fur] = strandCells('fur_clumps', 'fur');
    if (!lock || !fur) throw new Error('no strand cells');
    expect(roughOf(card(lock, 'hair_locks'), 153)).toBeCloseTo(0.4, 6);
    expect(roughOf(card(fur, 'fur_clumps'), 128 + CARD_ROUGH * 255)).toBeCloseTo(128 / 255, 6);
    // A sheet painted smoother than any of ours: a gloss still, not a mirror and not negative.
    expect(roughOf(card(fur, 'fur_clumps'), 20)).toBe(0.05);
  });

  it('fails if a recipe’s own strand material turns glossier: its roughness is what it says', () => {
    defineMaterial(CREATURE_MATERIALS.hair_locks);
    defineMaterial({
      id: 'own_strands',
      kind: 'flat',
      scaleMetres: 0.1,
      roughness: 0.6,
      description: 'strands of a recipe',
      sources: ['none: a test'],
    });
    expect(roughOf(card(stripRect('own_strands' as StripId), 'own_strands'), 153)).toBeCloseTo(
      0.6,
      6,
    );
  });

  it('fails if a texture set turns glossier, whatever row its UVs would be on', () => {
    defineMaterial(CREATURE_MATERIALS.hair_locks);
    const [lock] = strandCells('hair_locks', 'lock');
    if (!lock) throw new Error('no strand cells');
    const textures = { name: 'pelt', albedo: checker(), orm: png(4, () => [255, 153, 0]) };
    expect(roughOf(card(lock, 'hair_locks'), 0, { textures })).toBeCloseTo(0.6, 6);
  });
});

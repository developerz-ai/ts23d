// The bust's far LODs hold the head's planes (D551): LOD2 keeps the brow over the eye sockets, the
// nose and the lips that LOD1 has (a face box at half the head's cell), and LOD1's skin paint is
// filtered over each vertex's faces, not point-sampled into triangle-wide blotches (D552). Its
// garments' colour blocks end on the garments' edges (D616). Read on the goblin here, on the elf in
// bust-elf.test.ts, on the human in bust-human.test.ts.

import { beforeAll, describe, expect, it } from 'bun:test';
import { type CompiledAsset, dmath, type Mesh, sculpt, type Vec3 } from '@developerz.ai/ts23d';
import { GOBLIN_BUST } from '../../goblin_head/build.ts';
import { hiddenBody } from '../../goblin_head/clothes.ts';
import { goblin_head } from '../../goblin_head/goblin_head.ts';
import { bustEdits } from './bust.ts';
import {
  BUILD,
  built,
  edgeNoise,
  expectClothSection,
  expectFacePlanes,
  expectTrueSleeves,
  part,
} from './bust-checks.ts';
import { edgedColours, faceBlocks, type GarmentLayer, slice } from './layers.ts';

describe('goblin bust', () => {
  let near: CompiledAsset;
  let far: CompiledAsset;
  beforeAll(() => {
    near = built(goblin_head, 1);
    far = built(goblin_head, 2);
  }, BUILD);

  it('fails on a melted far face (D551): LOD2 keeps the sockets, nose and lips LOD1 has', () => {
    expectFacePlanes(near, far, GOBLIN_BUST);
  });

  it('fails on blotchy LOD1 paint (D552): the 1 cm vertices filter the paint, not sample it', () => {
    // Point-sampled, the paint's millimetre speckle and crevices jumped 0.028 (head) and 0.036
    // (bust) a goblin edge; LOD0's own 6 mm head is 0.014.
    expect(edgeNoise(part(near, 'head'))).toBeLessThan(0.022);
    expect(edgeNoise(part(near, 'bust'))).toBeLessThan(0.03);
  });

  it('fails on grey sleeves (D578): garment UVs hold the strip’s scale on every triangle', () => {
    expectTrueSleeves(near);
  });

  it('fails on skin meshed under the clothes (D584): no skin vertex lies a cm inside the hidden body', () => {
    // The skull stage's own neck and shoulders were meshed whole under the vest and shirt.
    const hidden = hiddenBody(bustEdits(GOBLIN_BUST, 2, 1).skin.field);
    for (const [built, name] of [
      [near, 'bust'],
      [far, 'head'],
    ] as const) {
      const m = part(built, name);
      let deep = 0;
      for (let i = 0; i < m.positions.length / 3; i++)
        if (
          hidden([
            m.positions[i * 3] ?? 0,
            m.positions[i * 3 + 1] ?? 0,
            m.positions[i * 3 + 2] ?? 0,
          ]) < -0.01
        )
          deep++;
      expect({ name, deep }).toEqual({ name, deep: 0 });
    }
  });

  it('fails on a dark arm cut (D579): the sawn section is the cloth it cuts, in shade', () => {
    expectClothSection(near, GOBLIN_BUST);
  });
});

describe('far garment edges (D616)', () => {
  const quad: Mesh = {
    positions: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]),
    normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array(8),
    colors: new Float32Array(12).fill(1),
    indices: Uint32Array.from([0, 1, 2, 0, 2, 3]),
  };
  /** The furthest any triangle of `m` reaches across the line x = `x0`, metres. */
  const across = (m: Mesh, x0: number): number => {
    let worst = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const xs = [0, 1, 2].map((k) => (m.positions[(m.indices[t + k] ?? 0) * 3] ?? 0) - x0);
      worst = Math.max(worst, Math.min(Math.max(...xs), -Math.min(...xs)));
    }
    return worst;
  };
  it('slice: no triangle is left across the line, and the surface keeps its area', () => {
    expect(across(quad, 0.3)).toBeGreaterThan(0.25);
    const cut = slice(
      quad,
      (p) => p[0] - 0.3,
      () => true,
    );
    // (Bisected to 1/256 of a 1 m edge.)
    expect(across(cut, 0.3)).toBeLessThan(5e-3);
    expect(cut.indices.length / 3).toBe(6);
    // Outside `within` nothing is cut.
    expect(
      slice(
        quad,
        (p) => p[0] - 0.3,
        () => false,
      ),
    ).toBe(quad);
  });
  it('fails on a toothed colour edge: a garment’s blocks end on its own edge', () => {
    const shell = (name: string, r: number, color: Vec3, from: number): GarmentLayer => ({
      name,
      strip: 'plain',
      color,
      cell: [0.01, 0.01, 0.01],
      part: 'clothes',
      edits: [
        {
          field: (p) => Math.max(Math.abs(dmath.hypot(p[0], p[1], p[2]) - r) - 0.002, from - p[0]),
          bounds: [
            [-0.2, -0.2, -0.2],
            [0.2, 0.2, 0.2],
          ],
          color,
        },
      ],
    });
    // A vest over a shirt, ending at x = 13 mm: an edge that follows no line of the far grid.
    const shirt = shell('shirt', 0.1, [1, 1, 1], -1);
    const vest = shell('vest', 0.106, [0.3, 0.15, 0.05], 0.013);
    const far = sculpt({
      edits: [{ shape: 'sphere', at: [0, 0, 0], size: 0.104 }],
      resolution: 0.02,
      color: [0, 0, 0],
    });
    /** How far a triangle in the vest's colour reaches past the vest's edge, metres. */
    const teeth = (m: Mesh): number => {
      let worst = 0;
      for (let t = 0; t < m.indices.length; t += 3) {
        const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
        if ((m.colors[(v[0] ?? 0) * 3] ?? 0) > 0.6) continue;
        worst = Math.max(worst, 0.013 - Math.min(...v.map((i) => m.positions[i * 3] ?? 0)));
      }
      return worst;
    };
    // Blocks on the far cell's own triangles (the vest's colour by vertex): teeth a cell deep.
    const colors = new Float32Array(far.colors.length);
    for (let i = 0; i < far.positions.length / 3; i++)
      colors.set((far.positions[i * 3] ?? 0) > 0.013 ? [0.3, 0.15, 0.05] : [1, 1, 1], i * 3);
    expect(teeth(faceBlocks({ ...far, colors }))).toBeGreaterThan(0.006);
    expect(teeth(edgedColours(far, [shirt, vest]))).toBeLessThan(0.003);
  });
});

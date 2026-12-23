// The cover of a crown is the sky its leaves hide. Failure cases first: cards laid twice in one place, and
// cards that show the clear part of the sheet, both counted as leaves by their area.
import { describe, expect, it } from 'bun:test';
import { type CompiledAsset, dmath, type Mesh, merge } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { oak } from '../../oak/oak.ts';
import { crownCover } from './cover.ts';

const crown = compiled(oak, 2);
const leaves = (change: (m: Mesh) => Mesh): CompiledAsset => ({
  ...crown,
  parts: crown.parts.map((p) =>
    p.name === 'leaves' && p.mesh ? { ...p, mesh: change(p.mesh) } : p,
  ),
});
/** Every third card: a crown one can see through. */
const thin = (m: Mesh): Mesh => ({
  ...m,
  indices: m.indices.filter((_, i) => Math.floor(i / 6) % 3 === 0),
});

describe('crown cover', () => {
  it('counts leaves behind one another once', () => {
    const once = crownCover(leaves(thin));
    expect(once).toBeWithin(0.1, 0.7);
    expect(crownCover(leaves((m) => merge([thin(m), thin(m), thin(m)])))).toBe(once);
  }, 120_000);

  it('gives nothing for cards seen edge-on, however many', () => {
    // Upright blades set round the axis like the vanes of a wheel: from the heart, 300 thin lines.
    const vanes = (m: Mesh): Mesh => {
      const corners = Array.from({ length: 300 }, (_, i) => {
        const a = (i / 300) * 2 * Math.PI;
        const [x, y] = [dmath.cos(a), dmath.sin(a)];
        return [0.6 * x, 0.6 * y, -1, x, y, 0, 0.6 * x, 0.6 * y, 1];
      }).flat();
      const leaf = Array.from(m.indices.slice(0, 3)).flatMap((v) => [
        m.uvs[v * 2],
        m.uvs[v * 2 + 1],
      ]);
      return {
        ...m,
        positions: Float32Array.from(corners),
        normals: Float32Array.from(corners, (_, i) => (i % 3 === 2 ? 1 : 0)),
        colors: new Float32Array(corners.length).fill(1),
        uvs: Float32Array.from({ length: 1800 }, (_, i) => leaf[i % 6] ?? 0),
        indices: Uint32Array.from({ length: 900 }, (_, i) => i),
      };
    };
    expect(crownCover(leaves(vanes))).toBe(0);
  }, 120_000);

  it('gives nothing for the clear part of a card', () => {
    // The corner of the twig's cell, where nothing is painted.
    const clear = (m: Mesh): Mesh => {
      const [u, v] = [Math.min(...m.uvs.filter((_, i) => i % 2 === 0)), m.uvs[1] ?? 0];
      const cell = [Math.floor(u * 16) / 16, Math.floor(v * 16) / 16] as const;
      return { ...m, uvs: m.uvs.map((_, i) => (cell[i % 2 === 0 ? 0 : 1] ?? 0) + 0.0005) };
    };
    expect(crownCover(leaves(clear))).toBe(0);
  }, 120_000);
});

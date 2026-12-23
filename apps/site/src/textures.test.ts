// The trim sheet on the page. Failure first: one that could not be painted left "Painting the trim
// sheet…" for good, and from afar a dark road turned pale, averaged with the sheet's other rows.

import { afterAll, afterEach, expect, it, mock, spyOn } from 'bun:test';
import { STRIP_H } from '@developerz.ai/ts23d/material';
import type { WebGLRenderer } from 'three';

// three.js mints UUIDs from Math.random, which the test preload seals, some while it is imported.
const sealed = Math.random;
let tick = 0;
Math.random = () => (tick++ % 997) / 997;
const { Mesh, MeshStandardMaterial } = await import('three');
const compile = await import('./compile.ts');
const { applySheet, lastMip, showSheet } = await import('./textures.ts');
const limits: unknown[][] = [];
const gl = {
  TEXTURE_2D: '2d',
  TEXTURE_MAX_LOD: 'max lod',
  texParameterf: (...o: unknown[]) => limits.push(o),
};
const gpu = {
  capabilities: { getMaxAnisotropy: () => 16 },
  getContext: () => gl,
} as unknown as WebGLRenderer;
afterAll(() => {
  Math.random = sealed;
});
afterEach(() => mock.restore());

it('says so and shows the toggle off when the sheet cannot be painted', async () => {
  spyOn(console, 'error').mockImplementation(() => {});
  spyOn(compile, 'trimSheet').mockRejectedValue(new TypeError('Failed to fetch a chunk'));
  const model = new Mesh(undefined, new MeshStandardMaterial());
  const ui = {
    textures: { disabled: false, checked: false },
    status: { textContent: null as string | null },
  };
  await showSheet(model, 1024, gpu, () => true, ui);
  expect(ui.textures).toEqual({ disabled: false, checked: false });
  expect(ui.status.textContent).toContain('could not be painted');
  // Switched off while it was painted: nothing is left to say.
  let on = true;
  const done = showSheet(model, 1024, gpu, () => on, ui);
  expect(ui.status.textContent).toContain('Painting');
  on = false;
  await done;
  expect(ui.status.textContent).toBe('');
});

it('keeps quiet about a sheet that came with its model, and never paints a failed one twice', async () => {
  spyOn(console, 'error').mockImplementation(() => {});
  const asked = spyOn(compile, 'trimSheet');
  const map = new Uint8Array(4 * 512 * 512);
  const sheet = Promise.resolve({ size: 512, albedo: map, normal: map, orm: map });
  const mat = new MeshStandardMaterial();
  const model = new Mesh(undefined, mat);
  const ui = {
    textures: { disabled: false, checked: false },
    status: { textContent: 'Showing oak at LOD 0.' as string | null },
  };
  await showSheet(model, 1024, gpu, () => true, ui, { sheet, settled: true });
  expect([mat.map !== null, ui.textures.checked]).toEqual([true, true]);
  expect(ui.status.textContent).toBe('Showing oak at LOD 0.');
  const failed = Promise.reject(new Error('no such row'));
  await showSheet(model, 1024, gpu, () => true, ui, { sheet: failed, settled: true });
  expect(ui.status.textContent).toContain('could not be painted');
  expect(asked).not.toHaveBeenCalled();
});

it('lets the GPU average the sheet only while a row still has two texels', () => {
  for (const size of [1024, 2048, 4096]) expect(size * STRIP_H).toBe(2 << lastMip(size));
  const mat = new MeshStandardMaterial();
  const map = new Uint8Array(4 * 1024 * 1024);
  applySheet(new Mesh(undefined, mat), { size: 1024, albedo: map, normal: map, orm: map }, gpu);
  for (const t of [mat.map, mat.normalMap, mat.aoMap]) t?.onUpdate?.(t);
  expect(limits).toEqual(Array(3).fill(['2d', 'max lod', lastMip(1024)]));
});

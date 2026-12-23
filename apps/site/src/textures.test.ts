// The viewer's sheet toggle when the sheet cannot be painted. Failure first: nobody caught it, and the
// page said "Painting the trim sheet…" for good.

import { afterAll, afterEach, expect, it, mock, spyOn } from 'bun:test';

// three.js mints UUIDs from Math.random, which the test preload seals, some while it is imported.
const sealed = Math.random;
let tick = 0;
Math.random = () => (tick++ % 997) / 997;
const { Mesh, MeshStandardMaterial } = await import('three');
const compile = await import('./compile.ts');
const { showSheet } = await import('./textures.ts');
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
  await showSheet(model, 1024, 1, () => true, ui);
  expect(ui.textures).toEqual({ disabled: false, checked: false });
  expect(ui.status.textContent).toContain('could not be painted');
  // Switched off while it was painted: nothing is left to say.
  let on = true;
  const done = showSheet(model, 1024, 1, () => on, ui);
  expect(ui.status.textContent).toContain('Painting');
  on = false;
  await done;
  expect(ui.status.textContent).toBe('');
});

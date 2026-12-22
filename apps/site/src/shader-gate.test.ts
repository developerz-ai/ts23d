import { expect, spyOn, test } from 'bun:test';
import type { Camera, Scene, WebGLRenderTarget } from 'three';
import { ShaderGate } from './shader-gate.ts';

const nothing = {} as Scene & Camera;
const film = {} as WebGLRenderTarget;

/** A renderer that notes the target each compile saw and links when told to. */
function fake(parallel = true, compiling = (): void => undefined) {
  const seen: (WebGLRenderTarget | null)[] = [];
  const links: { done(): void; fail(e: Error): void }[] = [];
  let target: WebGLRenderTarget | null = null;
  const renderer = {
    extensions: { has: (name: string) => parallel && name === 'KHR_parallel_shader_compile' },
    setRenderTarget: (t: WebGLRenderTarget | null) => {
      target = t;
    },
    compileAsync: () => {
      compiling();
      seen.push(target);
      return new Promise<Scene>((done, fail) => links.push({ done: () => done(nothing), fail }));
    },
  };
  return { gate: new ShaderGate(renderer, nothing, nothing), seen, links, target: () => target };
}

test('a failed compile opens the gate again: the viewer must not stay frozen', async () => {
  const { gate, links } = fake();
  const log = spyOn(console, 'warn').mockImplementation(() => undefined);
  const warm = gate.warm(null);
  links[0]?.fail(new Error('context lost'));
  // Nobody waits for the textures' warm-up, so it reports the failure instead of rejecting.
  await warm;
  expect(gate.open).toBe(true);
  expect(log).toHaveBeenCalledTimes(1);
  log.mockRestore();
});

test('a compile that throws at once leaves the canvas bound', async () => {
  const log = spyOn(console, 'warn').mockImplementation(() => undefined);
  const { gate, target } = fake(true, () => {
    throw new Error('no program');
  });
  await gate.warm(film);
  expect([gate.open, target()]).toEqual([true, null]);
  log.mockRestore();
});

test('no frame until the last of several compiles is linked', async () => {
  const { gate, links } = fake();
  const both = [gate.warm(null), gate.warm(null)];
  links[1]?.done();
  await both[1];
  expect(gate.open).toBe(false);
  links[0]?.done();
  await both[0];
  expect(gate.open).toBe(true);
});

test('compiles for the target the frame is drawn into, and leaves the canvas bound', async () => {
  const { gate, seen, links, target } = fake();
  const warm = gate.warm(film);
  expect(seen).toEqual([film]);
  expect(target()).toBeNull();
  links[0]?.done();
  await warm;
});

test('a GPU that cannot link in the background is not asked to', async () => {
  const { gate, seen } = fake(false);
  await gate.warm(null);
  expect(seen).toEqual([]);
  expect(gate.open).toBe(true);
});

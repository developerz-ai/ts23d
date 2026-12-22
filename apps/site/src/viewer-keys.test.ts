import { afterAll, describe, expect, test } from 'bun:test';
import { moveFor, type Steer, steer } from './viewer-keys.ts';

// three.js mints every object's UUID from Math.random, which the test preload seals. Nothing here
// depends on the ids, and three mints one while it loads: import it after the seal is lifted.
const sealed = Math.random;
let tick = 0;
Math.random = () => (tick++ % 997) / 997;
afterAll(() => {
  Math.random = sealed;
});

const { PerspectiveCamera } = await import('three');
const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');

const key = (k: string, held: Partial<Record<'shiftKey' | 'ctrlKey' | 'metaKey', boolean>> = {}) =>
  moveFor({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...held });

describe('moveFor', () => {
  test('keys that belong to the page or the browser are left alone', () => {
    for (const k of ['Tab', 'Enter', ' ', 'PageDown', 'Home', 'a']) expect(key(k)).toBeNull();
    expect(key('+', { ctrlKey: true })).toBeNull();
    expect(key('ArrowLeft', { metaKey: true })).toBeNull();
  });

  test('a plain arrow orbits (never pans); Shift pans; + and − zoom opposite ways', () => {
    expect(key('ArrowLeft')).toMatchObject({ kind: 'orbit', y: 0 });
    expect(key('ArrowUp', { shiftKey: true })).toMatchObject({ kind: 'pan', x: 0 });
    const [more, less] = [key('+'), key('-')];
    expect(more?.kind === 'zoom' && less?.kind === 'zoom' && more.by * less.by).toBeCloseTo(1);
  });
});

test('on the real controls: + comes closer, − backs off, an arrow turns at the same distance', () => {
  const camera = new PerspectiveCamera();
  camera.position.set(0, 2, 10);
  const controls = new OrbitControls(camera);
  controls.autoRotate = true;
  const press = (k: string): number => {
    const move = key(k);
    if (move) steer(controls satisfies Steer, move);
    return camera.position.length();
  };
  const start = camera.position.length();
  const closer = press('+');
  expect(closer).toBeLessThan(start);
  expect(press('-')).toBeCloseTo(start);
  const x = camera.position.x;
  expect(press('ArrowRight')).toBeCloseTo(start);
  expect(camera.position.x).not.toBeCloseTo(x);
  expect(controls.autoRotate).toBe(false);
});

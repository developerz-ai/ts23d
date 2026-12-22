import { describe, expect, it } from 'bun:test';
import { place } from './transform.ts';
import { checkPoint, show } from './units-check.ts';
import { said, tile } from './wrong-fixtures.ts';

describe('checkPoint', () => {
  it('sees the hole in [0, , 1], which every() steps over', () => {
    const holed: unknown[] = [0, 0, 1];
    delete holed[1];
    expect(said(() => checkPoint('p', holed))).toMatch(/p is \[0, undefined, 1\], not three/);
    expect(said(() => place(tile(), { scale: holed as never }))).toMatch(/scale is \[0, undefined/);
  });
});

describe('show', () => {
  it('never throws and never fills the screen, whatever it is given', () => {
    const loop: unknown[] = [1];
    loop.push(loop);
    expect(show(loop)).toBe('[1, [1, [1, […]]]]');
    expect(show({ a: { b: loop } })).toContain('…');
    expect(show(10n)).toBe('10');
    expect(show(new Float32Array(1000)).length).toBeLessThan(120);
    expect(show(() => 'a long body')).toBe('a function');
    expect(show({ x: 0, at: [1, 'two'] })).toBe("{ x: 0, at: [1, 'two'] }");
  });
});

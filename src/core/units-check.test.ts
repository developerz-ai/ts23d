import { describe, expect, it } from 'bun:test';
import { place } from './transform.ts';
import { checkDegrees, checkPoint, show } from './units-check.ts';
import { said, tile } from './wrong-fixtures.ts';

describe('checkPoint', () => {
  it('sees the hole in [0, , 1], which every() steps over', () => {
    const holed: unknown[] = [0, 0, 1];
    delete holed[1];
    expect(said(() => checkPoint('p', holed))).toMatch(/p is \[0, undefined, 1\], not three/);
    expect(said(() => place(tile(), { scale: holed as never }))).toMatch(/scale is \[0, undefined/);
  });
});

describe('checkDegrees', () => {
  const at = (v: number): string => said(() => checkDegrees('sway', v));
  it('refuses a usual angle in radians and says how to keep the number if it is meant', () => {
    expect(at(Math.PI / 6)).toMatch(/30° in radians.*degrees: 30 \(if you do mean 0\.5236°/);
    expect(at(-2 * Math.PI)).toMatch(/-360° in radians/);
  });
  it('leaves every other number alone: rounded, past one turn, plain degrees', () => {
    for (const v of [0.5236, 3.14, (5 * Math.PI) / 2, 3 * Math.PI, 90, 0])
      expect(at(v)).toBe('none');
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

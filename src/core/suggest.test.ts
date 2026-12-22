import { describe, expect, it } from 'bun:test';
import { checkKeys, checkWord, closestName, didYouMean, nameList } from './suggest.ts';
import { said } from './wrong-fixtures.ts';

describe('closestName', () => {
  it('stays silent when nothing is close: a wrong guess costs an agent a round', () => {
    expect(closestName('hull', ['turret', 'gun'])).toBeUndefined();
    expect(closestName('at', ['yaw', 'it'])).toBe('it');
    expect(closestName('x', ['y'])).toBeUndefined();
    expect(closestName('', ['a'])).toBeUndefined();
    expect(didYouMean('hull', [])).toBe('');
  });

  it('finds another case or separator, a slip, a swap', () => {
    expect(closestName('wheelLeft', ['wheel_right', 'wheel_left'])).toBe('wheel_left');
    expect(closestName('turet', ['turret', 'tube'])).toBe('turret');
    expect(closestName('trun', ['turn', 'train'])).toBe('turn');
    expect(didYouMean('turet', ['turret'])).toBe(" (did you mean 'turret'?)");
  });

  it('prefers the closer name, then the first listed', () => {
    expect(closestName('door_1', ['door_22', 'door_2', 'door_3'])).toBe('door_2');
  });
});

describe('checkKeys, checkWord', () => {
  it('describe a value JSON cannot write, instead of failing on it', () => {
    const loop: unknown[] = [];
    loop.push(loop);
    expect(said(() => checkKeys('ctx.part', loop, { at: true }))).toMatch(/^T3D_RECIPE.*got \[/);
    expect(said(() => checkWord('kind', 10n, { box: true }))).toMatch(/kind is 10, which is not/);
  });
});

describe('nameList', () => {
  it('cuts a long list and says how much is missing', () => {
    expect(nameList(['a', 'b'], 2)).toBe('a, b');
    expect(nameList(['a', 'b', 'c', 'd'], 2)).toBe('a, b, … (2 more)');
  });
});

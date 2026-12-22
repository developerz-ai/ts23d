import { expect, test } from 'bun:test';
import { Trail } from './trail.ts';

const at = (y: number, card: string | null = null) => ({ y, card });

test('Forward returns to where Back was pressed, which the entry itself could not note', () => {
  const trail = new Trail(null);
  const home = trail.leave(at(300, 'oak'));
  const asset = trail.push();
  trail.pop(home, at(916));
  expect(trail.left(home)).toEqual(at(300, 'oak'));
  trail.pop(asset, at(310));
  expect(trail.left(asset)).toEqual(at(916));
  trail.pop(home, at(920));
  expect(trail.left(home)).toEqual(at(310));
});

test('a new page in place of the ones ahead starts afresh', () => {
  const trail = new Trail(null);
  const home = trail.leave(at(0));
  trail.push();
  trail.pop(home, at(916));
  expect(trail.left(trail.push())).toBeNull();
});

test('after a reload an entry has what its own state says', () => {
  const before = new Trail(null);
  before.push();
  const kept = before.leave(at(42));
  expect(new Trail(kept).left(kept)).toEqual(at(42));
  expect(new Trail(null).left(null)).toBeNull();
});

test('an anchor followed by the browser is a new entry; the one it left keeps its place', () => {
  const trail = new Trail(null);
  const page = trail.leave(at(900));
  const anchor = trail.pop(null, at(0));
  expect(trail.left(anchor)).toBeNull();
  trail.pop(page, at(0));
  expect(trail.left(page)).toEqual(at(900));
});

import { describe, expect, it } from 'bun:test';
import { box } from '../primitives/index.ts';
import { unitNormals } from './unit-normals.ts';

const b = box({ size: [1, 1, 1], color: [1, 1, 1] });

describe('unitNormals', () => {
  it('gives a vertex without a normal the direction of its triangles', () => {
    const lost = { ...b, normals: new Float32Array(b.normals.length) };
    expect([...unitNormals(lost).normals].map(Math.round)).toEqual([...b.normals]);
  });

  it('restores a length lost to interpolation and leaves sound normals untouched', () => {
    const short = { ...b, normals: b.normals.map((v) => v * 0.95) };
    expect(unitNormals(short).normals).toEqual(b.normals);
    expect(unitNormals(b)).toBe(b);
  });
});

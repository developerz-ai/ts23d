// The nose meets the grit head on: `roadFilm` puts spray on the nose (x > 1.85 m), so the fleck
// sampler must reach it. Failure first: it stopped at the station where the rocker is at x 1.75 m,
// where no sampled line passes 1.8 m, and the nose carried no flecks at all. And they are of every
// size with thin rims: they were cut-out shards of one size, which read as print.
import { describe, expect, test } from 'bun:test';
import { createRng } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { roadster_v10 } from '../roadster_v10.ts';
import { roadSpatter } from './film.ts';
import { bodySurface } from './shape.ts';

describe('roadster_v10 road spatter', () => {
  test('flecks reach the nose', () => {
    const c = compiled(roadster_v10, 1);
    const film = c.parts.find((p) => p.name === 'road_film');
    const pos = film?.mesh?.positions ?? new Float32Array();
    let nose = 0;
    for (let i = 0; i < pos.length / 3; i++) if ((pos[i * 3] ?? 0) > 1.85) nose++;
    expect(nose).toBeGreaterThan(30);
  }, 120_000);

  test('is mist first and drops last, and no drop ends in a hard edge', () => {
    const { shell } = roadSpatter(bodySurface(), 0, createRng(5));
    // A shard's three corners are its own; a drop is five triangles round one middle.
    const uses = new Map<number, number>();
    for (const v of shell.indices) uses.set(v, (uses.get(v) ?? 0) + 1);
    const middles = [...uses].filter(([, n]) => n === 5).map(([v]) => v);
    const shards = shell.indices.length / 3 - middles.length * 5;
    expect(middles.length).toBeGreaterThan(40);
    expect(shards).toBeGreaterThan(4 * middles.length);
    const red = (v: number): number => shell.colors[v * 3] ?? 0;
    const rims = [...uses].filter(([, n]) => n === 2).map(([v]) => v);
    expect(Math.max(...rims.map(red))).toBeLessThan(Math.min(...middles.map(red)));
  });
});

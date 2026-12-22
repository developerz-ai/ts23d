import { expect, it } from 'bun:test';
import { compile, defineAsset, dmath } from '../core/index.ts';
import { decodePng } from '../material/index.ts';
import { box } from '../primitives/index.ts';
import { bounds, viewSpan } from './sheet.ts';
import { thumbnail } from './thumbnail.ts';

// Cropping to what was drawn hides a cut: the card looks framed, but a side of the asset is flat.
// So the share of its own frame the silhouette fills is checked, not only that the border is clear.
it.each([
  ['wide', [4, 4, 0.4]],
  ['tall', [0.6, 0.6, 5]],
  ['cubic', [2, 2, 2]],
  ['long', [12, 2, 3]],
] as const)('shows the whole of a %s asset, clear of the border', (_, size) => {
  const a = defineAsset({
    name: 'block',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) => ctx.part('body', box({ size: [...size], color: [0.6, 0.2, 0.2] })),
  });
  const n = 256;
  const { data } = decodePng(thumbnail(compile(a), { size: n }));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < n * n; i++)
    if ((data[i * 4 + 3] ?? 0) > 127) {
      xs.push(i % n);
      ys.push(Math.floor(i / n));
    }
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  expect(Math.min(x0, y0)).toBeGreaterThan(0);
  expect(Math.max(x1, y1)).toBeLessThan(n - 1);
  // What a camera along `dir` sees of the box: three faces, inside the frame of its projection.
  const view = { label: '', dir: [-1, 0.75, -0.45], up: [0, 0, 1] } as const;
  const [dx, dy, dz] = view.dir;
  const seen =
    (-dx * size[1] * size[2] + dy * size[0] * size[2] - dz * size[0] * size[1]) /
    dmath.hypot(dx, dy, dz);
  const [w, h] = viewSpan(view, bounds(compile(a)));
  const fill = xs.length / ((x1 - x0 + 1) * (y1 - y0 + 1));
  expect(Math.abs(fill - seen / (w * h))).toBeLessThan(0.02);
});

it('renders a deterministic transparent-background PNG', () => {
  const a = defineAsset({
    name: 'cube',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [0.6, 0.2, 0.2] })),
  });
  const png = thumbnail(compile(a), { size: 64 });
  expect([...png.subarray(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG');
  expect(Bun.hash(png)).toBe(Bun.hash(thumbnail(compile(a), { size: 64 })));
});

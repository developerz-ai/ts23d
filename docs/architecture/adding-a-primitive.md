# Adding a primitive

**A primitive is a pure function `(options) => Mesh`.** No `ctx`, no parts, no RNG unless a `seed` is an option. It lives in `src/primitives/` (tier 2) and imports `core`, `grammar` and `material` only.
First search `src/primitives/index.ts` and [`recipes/_parts`](../../recipes/_parts/README.md): a shape used by one asset belongs in that recipe's folder.

| Step | Rule |
|---|---|
| 1. Test first | `x.test.ts` beside it (see `prism.test.ts`): bad input throws, then triangle count, bounds, outward normals, same bytes twice |
| 2. Options | readonly interface `XOptions`, exported. Metres. `color: Vec3` (linear), `strip?: StripId` (default `'plain'`), `at?: Vec3` |
| 3. Validate | use `check.ts` before emitting: `count()` for segments, `positive()` for sizes, `profileOf()` for point lists, `spanOf()` for faces. Bad input throws `T3D_RECIPE_INVALID` with a `fix:`; never NaN, inside-out or silently empty geometry |
| 4. Placement | base at `at` (z = 0 is the ground) unless the shape has a natural centre (`cylinder`, `lathe` with `axis`). Say which in the doc comment |
| 5. Geometry | `MeshBuilder`: `vertex({ p, n, uv, color })`, `quad(a, b, c, d)` counter-clockwise from outside. Use `dmath`, never the `Math.sin` family or `**` |
| 6. UVs | map into `stripRect(strip)` by world metres. V cannot wrap: cut faces into bands of the strip's height (`strip-uv.ts`), or mirror V on organic surfaces |
| 7. LOD | take a resolution option (`segments`, `resolution`). The recipe picks it from `ctx.lod`; a primitive never reads LOD |
| 8. Contact | put a vertex at the contact point of a shape that rests on something: a coarse wheel can miss its rail |
| 9. Export | a named export from `src/primitives/index.ts` |
| 10. Use it | one recipe in `recipes/` uses it, so the recipes gate holds it |
| 11. Docs | the primitive table in [02-dsl](../idea/02-dsl.md#primitives); `CHANGELOG.md` under `[Unreleased]` |

## Skeleton

A real one of about the same size: `src/primitives/tiled.ts`.

```ts
// A flat quad on one trim strip at true scale: a sign, a plate, a test card.

import { type Mesh, MeshBuilder, type Vec3 } from '../core/index.ts';
import { mappedOnto, type StripId, stripRect } from '../material/index.ts';
import { spanOf } from './check.ts';
import { stripU, stripV, stripVMetres } from './strip-uv.ts';

export interface CardOptions {
  /** One corner, metres. */
  readonly at: Vec3;
  /** Edge along the strip, metres. */
  readonly u: Vec3;
  /** The other edge. */
  readonly v: Vec3;
  readonly color: Vec3;
  readonly strip?: StripId;
}

export function card(o: CardOptions): Mesh {
  const { lu, lv, n } = spanOf('card', o.at, o.u, o.v); // throws on zero, parallel or NaN edges
  const strip = o.strip ?? 'plain';
  const rect = stripRect(strip);
  const band = stripVMetres(strip);
  const b = new MeshBuilder();
  /** At fraction `s` along u and `y` metres up v, in the band that starts at `y0`. */
  const corner = (s: number, y: number, y0: number): number =>
    b.vertex({
      p: [
        o.at[0] + o.u[0] * s + (o.v[0] * y) / lv,
        o.at[1] + o.u[1] * s + (o.v[1] * y) / lv,
        o.at[2] + o.u[2] * s + (o.v[2] * y) / lv,
      ],
      n,
      uv: [stripU(rect, lu * s), stripV(rect, (y - y0) / band)],
      color: o.color,
    });
  for (let y = 0; y < lv - 1e-9; y += band) {
    const top = Math.min(y + band, lv);
    b.quad(corner(0, y, y), corner(1, y, y), corner(1, top, y), corner(0, top, y));
  }
  return mappedOnto(b.build(), strip);
}
```

Done when `bun test src/primitives/<name>.test.ts` passes, the recipe's render shows it, and `bun run verify` is green.

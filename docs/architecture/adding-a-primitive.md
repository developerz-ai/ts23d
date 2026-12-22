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

import { cross, length, type Mesh, MeshBuilder, normalize, type Vec3 } from '../core/index.ts';
import { type StripId, stripRect } from '../material/index.ts';
import { positive } from './check.ts';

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
  positive('card u length', length(o.u), '2');
  positive('card v length', length(o.v), '1');
  const rect = stripRect(o.strip ?? 'plain');
  const n = normalize(cross(o.u, o.v));
  const reps = length(o.u) / rect.metres;
  const b = new MeshBuilder();
  const corner = (s: number, t: number): number =>
    b.vertex({
      p: [
        o.at[0] + o.u[0] * s + o.v[0] * t,
        o.at[1] + o.u[1] * s + o.v[1] * t,
        o.at[2] + o.u[2] * s + o.v[2] * t,
      ],
      n,
      uv: [rect.u0 + s * reps, rect.v0 + t * (rect.v1 - rect.v0)],
      color: o.color,
    });
  b.quad(corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1));
  return b.build();
}
```

Done when `bun test src/primitives/<name>.test.ts` passes, the recipe's render shows it, and `bun run verify` is green.

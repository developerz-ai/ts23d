# Adding a kind

**A kind is a library of builder functions `(ctx, options) => void | value`.** Builders add named parts to the caller's `ctx`; the recipe keeps control of layout, naming and LOD. It lives in `src/kinds/` (tier 3) and
imports any lower tier.

| Step | Rule |
|---|---|
| 1. Duplicate check | read [09-kinds](../idea/09-kinds.md) first and extend a shipped kind when you can |
| 2. Domain params | what the domain uses: Whyte `2-6-2`, length / beam / draft, species + height, roof pitch in degrees. Not raw coordinates |
| 3. Names | every part prefixed by a caller-supplied `prefix` or `name`. `axle_*` and `wheel_*` spin about Y, `prop_*` and `rotor_*` about their own axis, `door_*` hinges at its pivot |
| 4. Pivots | movable pieces get a `ctx.group` at the hinge with the mesh inside. Yaw on the group, motion on the child |
| 5. LOD | read `ctx.lod`: drop details, lower segments. Masses and pivots survive to LOD2 |
| 6. Randomness | only `ctx.rng.fork('<kind>:<prefix>')`, so adding the kind does not shift other draws |
| 7. Real units | defaults from real references, cited in a comment (standard gauge 1.435 m) |
| 8. Test | beside it: part names, triangles per LOD, QA passes on a minimal asset |
| 9. Recipe | at least one `recipes/*/*.ts` uses it; its contact sheet is the review artefact |
| 10. Export and docs | `src/kinds/index.ts`, [09-kinds](../idea/09-kinds.md), [07-what-fits](../idea/07-what-fits.md), `CHANGELOG.md` |

## Shape

```ts
// Bollards: a row of posts from a real spacing.

import type { BuildContext, Vec3 } from '../core/index.ts';
import { lathe } from '../primitives/index.ts';

export interface BollardRowOptions {
  readonly prefix: string;
  /** Posts along +Y. */
  readonly count: number;
  /** Metres between centres. */
  readonly spacing: number;
  readonly height: number;
  readonly radius: number;
  readonly color: Vec3;
}

export function bollardRow(ctx: BuildContext, o: BollardRowOptions): void {
  const post = lathe({
    profile: [[0, 0], [o.radius, 0], [o.radius, o.height], [0, o.height]],
    segments: ctx.pick([32, 16, 8]),
    color: o.color,
    strip: 'iron_cast',
  });
  for (let i = 0; i < o.count; i++)
    ctx.part(`${o.prefix}_${i}`, post, { at: [0, i * o.spacing, 0] });
}
```

A kind that needs a missing primitive adds the primitive first ([adding-a-primitive.md](adding-a-primitive.md)), in its own PR.

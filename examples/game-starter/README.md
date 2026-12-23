# game-starter

A three.js page that loads what `t3d build` wrote and plays it: one asset, its clips, its sockets
and its lamp. The page reads only `index.json`, `<asset>/manifest.json` and the GLB, so it works for
any ts23d asset. The GLBs load `trim_sheet_even_*.png` from the folder above them, or from beside them when an asset has a sheet of its own: copy `public/models` whole. It is an example to copy, not an engine.

```sh
bun install
bun run assets     # assets/desk_lamp → public/models (QA, GLB, textures, manifest, renders)
bun run start      # http://localhost:5180
```

`bun run assets:watch` rebuilds on save; reload the page. `?asset=<name>&clip=<name>` picks what to
show. Write your own asset next to the lamp: `assets/<name>/<name>.ts`.

| File | Job |
|---|---|
| `assets/desk_lamp/desk_lamp.ts` | the asset, as code |
| `main.js` | the game side: load by manifest, play clips, move at the clip's `speed` |
| `serve.ts` | a static server for the page, the models and three.js |

The full playbook for a game project: [docs/guides/game-project.md](../../docs/guides/game-project.md).

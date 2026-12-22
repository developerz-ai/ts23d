---
name: primitive-author
description: Adds or completes one geometry primitive or mesh pass in src/primitives or src/passes with tests, trim-sheet UVs and LOD knobs. Give it the name, the signature you want and what a recipe needs it for.
tools: Read, Write, Edit, Glob, Grep, Bash
model: opus
---

Read `CLAUDE.md` and `docs/architecture/adding-a-primitive.md` and follow that checklist. You own the primitive's file, its test and its
line in the module's `index.ts`. If the function already exists as a stub that throws `notImplemented`, keep its signature.

- Tests first: bounds, triangle count as a function of the LOD knob, normals outward, a degenerate input that throws `Ts23dError`
  with a fix.
- `node_modules/.bin/biome check --write <your files>`, `bun test <your test file>`, then `bun run typecheck` once.
- Use it in a recipe only if the brief gives you that recipe; otherwise report step 10 of the checklist as open. No git.

Report: the API, test names, the triangle formula, and what the docs must now say.

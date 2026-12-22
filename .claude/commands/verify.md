---
description: Run the gate and fix what it reports
---

Run `bun run verify`. `--only <step,…>` re-runs steps, `--changed` runs only the tests whose imports differ from main, `--json` is
machine-readable. It queues for the machine by itself: a `t3d queue: waiting …` line is not a failure. `recipes` and `renders` skip folders
that already passed with the same code and files; `--fresh` runs them all.

Fix every failure at its root, starting with the `fix:` line it prints, then re-run until green. A stale render: look at `renders/stale/`, then `bun run shots <name>`. Never narrow the gate, loosen a Biome rule,
drop a strict tsconfig flag, raise a budget without a measured reason, or widen a QA tolerance to get green.

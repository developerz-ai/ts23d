#!/usr/bin/env bun
// `t3d` — compile TypeScript recipes to GLB, gate them, and shoot contact sheets. Requires Bun (the
// library runs under Node; this binary does not). `t3d --help` prints the commands; args.ts holds
// the flags, recipe-run.ts the output layout. Exit 0 ok · 1 QA findings or a coded error · 2 usage.
// `@part` is not a command: it is how a build starts its helper processes (helpers.ts).

import { run } from './run.ts';

const argv = process.argv.slice(2);
process.exitCode =
  argv[0] === '@part' ? await (await import('./part.ts')).partMain(argv.slice(1)) : await run(argv);

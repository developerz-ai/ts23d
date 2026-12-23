// What each `t3d` flag means, once: `t3d <command> --help` prints the rows its command reads.
// `[value placeholder, meaning]`; an empty placeholder is a switch. The parser is args.ts.

export const FLAG_HELP = {
  '--out': [
    '<dir>',
    'output root (default: out); each asset gets <dir>/<asset>/, <dir>/index.json lists them',
  ],
  '--watch': [
    '',
    'rebuild on save: only the recipes that import the saved file; a failing recipe does not stop it',
  ],
  '--lods': [
    '<list|mode>',
    'levels: 0,1,2 (default) · 0 = near only · 0,2 = near + far. Files: both (default) = lod0/1/2.glb + <asset>.glb · split = lodN.glb only · single = <asset>.glb only (LOD1/2 as MSFT_lod alternates with screen-coverage hints; viewers without MSFT_lod show LOD0)',
  ],
  '--profile': [
    '<engine>',
    'defaults for unreal | unity | godot (split LODs, 4096 sheet; unreal/godot name colliders UCX_ / -convcolonly with --physics) · rt (no baked AO) · web (one MSFT_lod file, 2048 sheet); an explicit --lods or --sheet-size wins',
  ],
  '--sheet': [
    '<mode>',
    'external (default): one shared trim_sheet_even_{albedo,normal,orm}.png in <out>/ (trim_sheet_even_owners.json records whose materials it holds; an asset that does not fit gets its own) · embed: textures inside each GLB · none: vertex colour only',
  ],
  '--sheet-size': ['<n>', '512 (fastest while iterating) | 1024 | 2048 (default) | 4096 (finals)'],
  '--no-shot': ['', 'skip hero.png and sheet.png'],
  '--animations': ['', "bake the 'run' clip and the declared clips (default)"],
  '--no-animations': ['', 'write no clips'],
  '--physics': [
    '',
    'rigid body, fitted colliders and mass (KHR_physics_rigid_bodies / KHR_implicit_shapes, Khronos drafts)',
  ],
  '--no-sounds': ['', 'skip <clip>.wav files and KHR_audio_emitter'],
  '--variant': [
    '<name>',
    "show that livery (an asset's `variants`) → hero_<name>.png, sheet_<name>.png; GLBs carry every variant anyway",
  ],
  '--size': ['<WxH>', 'beauty render size (default 1600x900)'],
  '--az': ['<deg>', 'camera azimuth from the front (default -35: front-left 3/4)'],
  '--el': ['<deg>', 'camera elevation (default 18)'],
  '--fov': ['<deg>', 'field of view (default 30)'],
  '--quality': [
    '<mode>',
    'raster (default) | path: path traced (sun + sky, bounces, skin diffusion; deterministic, slower)',
  ],
  '--spp': ['<n>', 'samples per pixel for --quality path (default 64)'],
  '--require-neural': [
    '',
    'a request with no committed model output is an error, not a CPU fallback',
  ],
  '--yes-spend': ['', 'allow a run estimated above 50 credits, or one that cannot be priced'],
  '--allow-bad-input': [
    '',
    'send mesh images that fail the input-image rules (recorded in record.json)',
  ],
  '--evals': ['<n>', 'evaluation budget (default 120)'],
  '--seed': ['<n>', 'optimiser or model seed (default 1)'],
  '--method': ['<name>', 'cmaes (default) | coordinate'],
  '--model': [
    '<name>',
    'mock (default: procedural, offline) | http (needs --endpoint and --prompt)',
  ],
  '--endpoint': ['<url>', 'your model server, for --model http'],
  '--prompt': ['<text>', 'what the surface should look like'],
  '--negative': ['<text>', 'what it should not'],
  '--views': ['<n>', 'camera views to finish, 1…24 (default 8)'],
  '--atlas': ['<px>', 'finish atlas edge, 256…4096 (default 1024; --hero 2048)'],
  '--timeout': ['<s>', 'seconds one http model request may take (default 300)'],
  '--force': ['', 'write the finished GLB even when its QA rejects it'],
  '--hero': ['', 'bake the hero texture tier from the sculpt field instead (ADR 012)'],
  '--no-wait': [
    '',
    'refuse a busy machine (T3D_QUEUE_BUSY) instead of queueing; a wait line on stderr is not a failure',
  ],
  '--max-wait': [
    '<s>',
    'give up after s seconds in the queue (default 1800); the queue is off under CI',
  ],
  '--json': [
    '',
    'one JSON envelope on stdout: { ok, data } or { ok: false, error: { code, message, fix }, data? }; human text goes to stderr',
  ],
  '--help': ['', 'this text (also -h)'],
} as const satisfies Readonly<Record<string, readonly [value: string, meaning: string]>>;

export type FlagName = keyof typeof FLAG_HELP;

const WIDTH = 100;

/** `text` wrapped at WIDTH columns, every line after the first indented by `indent`. */
export function wrap(text: string, indent: number): string {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && indent + line.length + 1 + word.length > WIDTH) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  return [...lines, line].join(`\n${' '.repeat(indent)}`);
}

/** Two columns: `  <left>  <text>`, the text wrapped under itself. */
export function rows(pairs: readonly (readonly [string, string])[], pad = 0): string {
  const width = Math.max(pad, ...pairs.map(([left]) => left.length));
  return pairs
    .map(([left, text]) => `  ${left.padEnd(width)}  ${wrap(text, width + 4)}`)
    .join('\n');
}

/** The help rows of `flags`, in the order given. */
export const flagRows = (flags: readonly FlagName[]): [string, string][] =>
  flags.map((f) => [`${f} ${FLAG_HELP[f][0]}`.trim(), FLAG_HELP[f][1]]);

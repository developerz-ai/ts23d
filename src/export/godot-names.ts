// Names Godot's scene importer acts on. Its "name suffixes" (on by default) turn a node called
// `front_wheel` into a VehicleWheel3D named `front`, delete one called `sail_noimp`, and import a
// clip called `walk_loop` as `walk`, so game code that looks for the authored name finds nothing.
// Under the `godot` profile each such name is an export warning. Rules read from Godot 4.5
// `resource_importer_scene.cpp` (`_teststr`, `_pre_fix_node`): case ignored, trailing digits and
// underscores skipped, the suffix after `-` or `_`, or anywhere after `$`.

import type { Json } from './bin-writer.ts';
import type { ExportWarning } from './glb-options.ts';

/** Suffix → what the importer makes of the node; the mesh ones act only on a node with a mesh. */
const ANY_NODE: readonly (readonly [string, string])[] = [
  ['noimp', 'deletes the node'],
  ['convcolonly', 'replaces the node with a collision shape'],
  ['colonly', 'replaces the node with a collision shape'],
  ['vehicle', 'makes it a VehicleBody3D'],
  ['wheel', 'makes it a VehicleWheel3D'],
];
const MESH_NODE: readonly (readonly [string, string])[] = [
  ['rigid', 'makes it a RigidBody3D'],
  ['convcol', 'adds a collision shape'],
  ['col', 'adds a collision shape'],
  ['navmesh', 'makes it a navigation region'],
  ['occonly', 'replaces it with an occluder'],
  ['occ', 'adds an occluder'],
];
const CLIP: readonly (readonly [string, string])[] = [
  ['loop_mode', 'loops the clip'],
  ['loop', 'loops the clip'],
  ['cycle', 'loops the clip'],
];

function hinted(name: string, hints: readonly (readonly [string, string])[]) {
  const bare = name.toLowerCase().replace(/[\d\s_]+$/, '');
  return hints.find(
    ([s]) => bare.endsWith(`-${s}`) || bare.endsWith(`_${s}`) || bare.includes(`$${s}`),
  );
}

const warning = (what: string, name: string, [suffix, does]: readonly [string, string]) => ({
  code: 'T3D_RECIPE_INVALID',
  message: `Godot reads the end of ${what} name '${name}' as an import hint: it ${does} and drops '${suffix}' from the name`,
  fix: `rename it so it does not end in '${suffix}' (front_wheel → wheel_front), or turn off nodes/use_name_suffixes in Godot's import settings`,
});

/** One warning per node and clip name Godot would act on (its own collider nodes aside). */
export function godotNameWarnings(
  nodes: readonly Json[],
  animations: readonly Json[],
): ExportWarning[] {
  const out = new Map<string, ExportWarning>();
  nodes.forEach((n, i) => {
    const name = String(n['name']);
    const ours = (n['extras'] as { ts23d?: { convention?: string } } | undefined)?.ts23d;
    if (i === 0 || ours?.convention) return; // the scene root is exempt
    const hint =
      hinted(name, ANY_NODE) ?? (n['mesh'] === undefined ? undefined : hinted(name, MESH_NODE));
    if (hint) out.set(`node ${name}`, warning('node', name, hint));
  });
  for (const a of animations) {
    const name = String(a['name']);
    const hint = hinted(name, CLIP);
    if (hint) out.set(`clip ${name}`, warning('clip', name, hint));
  }
  return [...out.values()];
}

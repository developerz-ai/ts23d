// The options of `ctx.part`, `ctx.group` and `ctx.use`, checked at the call: `t3d build` runs a
// recipe without tsc, so a misspelt option or kind would otherwise do nothing, silently. Sockets
// and emitters: validate-node.ts.

import { Ts23dError } from './errors.ts';
import type { Mesh } from './mesh.ts';
import type { Connect, ConnectAs, PartOptions, Surface, UseOptions } from './part.ts';
import type { ColliderKind } from './physics.ts';
import { checkSeed } from './rng.ts';
import { checkKeys, checkWord, type Keys } from './suggest.ts';
import { checkPoint, checkRadians, show } from './units-check.ts';
import { checkPhysical, checkShell } from './validate-declared.ts';

/** The merged static root node of every exported GLB (export `mergeToPivots`). */
export const ROOT_PART = 'body';

/** Every name an engine binds to: parts, joints, bones, clips, slots, assets. */
export const NAME = /^[a-z][a-z0-9_]*$/;

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });
};

/** 'wheelLeft', 'my-crate', 'Front Door' → the snake_case the author meant ('' when hopeless). */
export function snakeCase(name: unknown): string {
  const s = String(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[_0-9]+|_+$/g, '');
  return typeof name === 'string' && NAME.test(s) ? s : '';
}

/** Words other tools use for our placement options. */
export const MOVED = {
  position: 'at',
  pos: 'at',
  offset: 'at',
  origin: 'at',
  pivot: 'at',
  translate: 'at',
  translation: 'at',
  rotation: 'turn it about Z with yaw (radians), any other way in the mesh: place(mesh, { pitch })',
  rotate: 'turn it about Z with yaw (radians), any other way in the mesh: place(mesh, { pitch })',
  heading: 'yaw',
  pitch: 'a part turns about Z only: tilt the mesh, place(mesh, { pitch })',
  roll: 'a part turns about Z only: tilt the mesh, place(mesh, { roll })',
  scale: 'a part has no scale: size the mesh, place(mesh, { scale })',
} as const;

const PART: Keys<PartOptions> = {
  at: true,
  parent: true,
  yaw: true,
  motion: true,
  clearOf: true,
  surface: true,
  paint: true,
  finish: true,
  connect: true,
  collider: true,
  density: true,
  shell: true,
  sound: true,
  textures: true,
  cad: true,
};
const PART_MEANT = {
  ...MOVED,
  animation: 'motion',
  spin: "write motion: { kind: 'spin', axis: [0, 1, 0], rps: 1 }",
  color: "colour the mesh where it is built: box({ size, color: hex('#7a5530') })",
  colour: "colour the mesh where it is built: box({ size, color: hex('#7a5530') })",
  material: "pick the material where the mesh is built: box({ size, color, strip: 'wood' })",
};
const SURFACES: Readonly<Record<Surface, true>> = {
  opaque: true,
  cutout: true,
  glass: true,
  translucent: true,
  ice: true,
  liquid: true,
  jelly: true,
};
const COLLIDERS: Readonly<Record<ColliderKind, true>> = {
  auto: true,
  box: true,
  sphere: true,
  capsule: true,
  cylinder: true,
  convex: true,
  mesh: true,
  none: true,
};
const CONNECTS: Readonly<Record<ConnectAs, true>> = {
  grown: true,
  welded: true,
  bolted: true,
  rest: true,
  hinge: true,
  socket: true,
  free: true,
};

/** Options are one object: `ctx.part('a', mesh, [0, 0, 1])` meant `{ at: [0, 0, 1] }`. */
export function checkObject(where: string, o: unknown, eg: string): void {
  if (typeof o !== 'object' || o === null || Array.isArray(o))
    invalid(
      `${where} has ${o === undefined ? 'no options' : `${show(o)} for its options`}`,
      `pass one object: ${eg}`,
    );
}

function checkNames(where: string, v: unknown, eg: string): void {
  if (!(Array.isArray(v) && v.every((n) => typeof n === 'string')))
    invalid(`${where} is ${show(v)}, not a list of names`, `write an array: ${eg}`);
}

function checkConnect(where: string, c: Connect): void {
  checkObject(`${where} connect`, c, "connect: { as: 'bolted', to: 'hull' }");
  checkKeys(
    `${where} connect`,
    c,
    { as: true, to: true, why: true },
    { kind: 'as', reason: 'why' },
  );
  checkWord(`${where} connect.as`, c.as, CONNECTS);
  if (c.as === 'free' && !c.why?.trim())
    throw new Ts23dError('T3D_CONNECT_INVALID', {
      cause: `${where} is connect: free without a why`,
      fix: "say why it is meant to be loose: connect: { as: 'free', why: 'debris on the deck' }",
    });
}

/**
 * A part, group, socket or emitter as it enters the scene: a snake_case name (it becomes the GLB
 * node name and what measures, joints, clips and `clearOf` select), known options with the right
 * types, and not `body` for a pivot (group, moving part, emitter…): that names the merged root.
 */
export function checkPart(asset: string, name: string, mesh: Mesh | null, o: PartOptions): void {
  if (typeof name !== 'string' || !NAME.test(name))
    invalid(
      `part ${show(name)} in '${asset}' is not snake_case`,
      `rename it to ${snakeCase(name) || '[a-z][a-z0-9_]* (wheel_0, door_left)'}: it becomes the GLB node name`,
    );
  const where = `part '${name}' in '${asset}'`;
  checkObject(where, o, `ctx.part('${name}', mesh, { at: [0, 0, 1] })`);
  checkKeys(where, o, PART, PART_MEANT);
  if (o.at !== undefined) checkPoint(`${where} at`, o.at, 'at: [x, y, z] in metres');
  if (o.yaw !== undefined) checkRadians(`${where} yaw`, o.yaw);
  if (o.clearOf !== undefined) {
    checkNames(`${where} clearOf`, o.clearOf, "clearOf: ['axle']");
    const glob = o.clearOf.find((n) => /[*?]/.test(n));
    if (glob !== undefined)
      invalid(
        `${where} clearOf has '${glob}', but it takes whole part names, not globs`,
        "list each part it passes through: clearOf: ['link_0', 'link_1']",
      );
  }
  if (o.surface !== undefined) checkWord(`${where} surface`, o.surface, SURFACES);
  if (o.collider !== undefined) checkWord(`${where} collider`, o.collider, COLLIDERS);
  checkPhysical(`${where} density`, o.density);
  checkShell(`${where} shell`, o.shell);
  if (o.sound !== undefined && o.motion === undefined)
    throw new Ts23dError('T3D_AUDIO_INVALID', {
      cause: `${where} has sound.onMotion but no motion`,
      fix: "give it the motion that plays it, or use ctx.emitter(name, { kind: 'sound', clip }) for a sound of its own",
    });
  if (o.parent !== undefined && (typeof o.parent !== 'string' || o.parent === name))
    invalid(
      `${where} has ${o.parent === name ? 'itself' : show(o.parent)} for its parent`,
      "name another part that is already added: parent: 'turret'",
    );
  if (o.connect !== undefined) checkConnect(where, o.connect);
  if (name === ROOT_PART && (mesh === null || o.motion))
    invalid(
      `'${asset}' declares a pivot named '${ROOT_PART}'`,
      `rename the group; \`${ROOT_PART}\` is the merged static root`,
    );
}

const USE: Keys<UseOptions> = { prefix: true, at: true, yaw: true, parent: true, seed: true };
const USE_MEANT = {
  ...MOVED,
  name: 'prefix',
  id: 'prefix',
  scale: 'an instance has no scale: give the child a size parameter (defineFamily)',
};

/** `ctx.use(child, { prefix })`: a real asset, and a prefix that starts every part's name. */
export function checkUse(asset: string, child: unknown, o: UseOptions): void {
  const where = `ctx.use in '${asset}'`;
  checkObject(where, o, "ctx.use(house, { prefix: 'house_3', at: [0, 0, 0] })");
  if (typeof o.prefix !== 'string' || !NAME.test(o.prefix))
    invalid(
      `${where} has prefix ${show(o.prefix)}, which is not snake_case`,
      `give each instance its own prefix: { prefix: '${snakeCase(o.prefix) || 'house_3'}' } → house_3_roof, house_3_door_0`,
    );
  if ((child as { __ts23d?: unknown } | null | undefined)?.__ts23d !== 'asset')
    invalid(
      `ctx.use('${o.prefix}') in '${asset}' got ${child === undefined ? 'undefined' : 'something other than an asset'}`,
      child === undefined
        ? 'the import or lookup found nothing: check the exported name, and that the two files do not import each other'
        : "pass what defineAsset returns (a family: family.variant({ name: 'x' }); a mesh: ctx.part)",
    );
  checkKeys(`ctx.use('${o.prefix}') in '${asset}'`, o, USE, USE_MEANT);
  if (o.at !== undefined) checkPoint(`ctx.use('${o.prefix}') at`, o.at, 'at: [x, y, z] in metres');
  if (o.yaw !== undefined) checkRadians(`ctx.use('${o.prefix}') yaw`, o.yaw);
  if (o.seed !== undefined) checkSeed(o.seed, `ctx.use('${o.prefix}') seed`);
}

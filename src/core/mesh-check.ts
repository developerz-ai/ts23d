// A mesh as it enters the scene (`ctx.part`): the right shape, whole arrays, finite numbers and
// indices that exist, refused here so the error points at the call and not at a NaN in the GLB.
// The same pass gives the mesh a stamp, which finds a mesh somebody edits after it was added.

import { Ts23dError } from './errors.ts';
import type { Mesh } from './mesh.ts';

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });
};

/** What was passed instead of a mesh, in words, and what to write instead. */
function misfit(name: string, v: unknown): readonly [string, string] {
  if (v === undefined)
    return [
      'undefined instead of a mesh',
      `return the mesh from the function that builds it (a missing \`return\`?); for an empty pivot use ctx.group('${name}')`,
    ];
  if (typeof v === 'function')
    return ['a function instead of a mesh', 'call it: pass the mesh it returns'];
  if (Array.isArray(v))
    return [
      `an array of ${v.length} instead of one mesh`,
      `join them: ctx.part('${name}', merge([…])), or add each under its own name`,
    ];
  if (typeof v !== 'object' || v === null)
    return [`${JSON.stringify(v)} instead of a mesh`, 'pass what a primitive returns, e.g. box(…)'];
  if ('__ts23d' in v)
    return ['an asset instead of a mesh', `place it: ctx.use(asset, { prefix: '${name}' })`];
  if ('build' in v && typeof v.build === 'function')
    return ['a MeshBuilder instead of a mesh', 'finish it: pass builder.build()'];
  if ('mesh' in v) return ['an object holding a mesh', 'pass its `.mesh`'];
  return [
    `{ ${Object.keys(v).slice(0, 5).join(', ')} } instead of a mesh`,
    `the mesh comes second and the options third: ctx.part('${name}', mesh, { at: [0, 0, 1] })`,
  ];
}

const FIX =
  'build it with MeshBuilder or a primitive; a hand-made Mesh has 3 positions, 3 normals, 2 uvs and 3 colors per vertex (Float32Array) and 3 indices per triangle (Uint32Array)';

/** Values per vertex of every attribute. */
const WIDTHS = [
  ['positions', 3],
  ['normals', 3],
  ['uvs', 2],
  ['colors', 3],
] as const;

/** The skin and the morph targets, where a mesh has them: `deformStamp` reads them next. */
function checkDeform(where: string, m: Mesh): void {
  const { joints, weights, morphs }: { joints?: unknown; weights?: unknown; morphs?: unknown } = m;
  const bad =
    joints !== undefined && !(joints instanceof Uint16Array)
      ? 'joints that are not a Uint16Array'
      : weights !== undefined && !(weights instanceof Float32Array)
        ? 'weights that are not a Float32Array'
        : morphs !== undefined &&
            // `Array.from` fills the holes that `every` steps over.
            !(
              Array.isArray(morphs) &&
              Array.from(morphs).every((t) => t?.positions instanceof Float32Array)
            )
          ? 'morphs that are not a list of { name, positions: Float32Array }'
          : undefined;
  if (bad) invalid(`${where} has ${bad}`, 'let `skin` and `morph` build them');
}

function checkArrays(where: string, m: Mesh): void {
  // Positions come first in WIDTHS, so without them the loop stops there.
  const verts = ((m.positions as unknown) instanceof Float32Array ? m.positions.length : 0) / 3;
  for (const [k, width] of WIDTHS) {
    const a: unknown = m[k];
    if (!(a instanceof Float32Array))
      invalid(
        `${where} has ${a === undefined ? `no ${k}` : `${k} that are not a Float32Array`}`,
        FIX,
      );
    if (m[k].length !== verts * width || !Number.isInteger(verts))
      invalid(
        `${where} has ${m.positions.length} position values but ${m[k].length} of ${k}, not ${width} per vertex`,
        FIX,
      );
  }
  if (!((m.indices as unknown) instanceof Uint32Array) || m.indices.length % 3 !== 0)
    invalid(`${where} has indices that are not a Uint32Array of whole triangles`, FIX);
  checkDeform(where, m);
}

/** Word view of an attribute (a Float32Array is always 4-byte aligned). */
const words = (a: Float32Array | Uint32Array): Uint32Array =>
  new Uint32Array(a.buffer, a.byteOffset, a.length);

/** FNV-1a over 32-bit words; `bad` is the first word that is a NaN or an infinity, else −1. */
function scan(a: Float32Array, seed: number): { readonly hash: number; readonly bad: number } {
  const w = words(a);
  let h = seed;
  let bad = -1;
  for (let i = 0; i < w.length; i++) {
    const x = w[i] ?? 0;
    // An all-ones exponent is NaN or ±Infinity.
    if ((x & 0x7f800000) === 0x7f800000 && bad < 0) bad = i;
    h = Math.imul(h ^ x, 0x01000193);
  }
  return { hash: h, bad };
}

/** `h` with the skin and the morph targets mixed in: they shape the part like its positions do. */
function deformStamp(m: Mesh, seed: number): number {
  let h = seed;
  for (const j of m.joints ?? []) h = Math.imul(h ^ j, 0x01000193);
  if (m.weights) h = scan(m.weights, h).hash;
  for (const t of m.morphs ?? []) h = scan(t.positions, h).hash;
  return h;
}

/** Changes when any vertex attribute or index does (32 bits: an edit check, not an identity). */
export function meshStamp(m: Mesh): number {
  let h = 0x811c9dc5;
  for (const [k] of WIDTHS) h = scan(m[k], h).hash;
  for (let i = 0; i < m.indices.length; i++) h = Math.imul(h ^ (m.indices[i] ?? 0), 0x01000193);
  return deformStamp(m, h);
}

/** Refuses anything but a sound mesh for part `name` of `asset`; returns the mesh's stamp. */
export function checkPartMesh(asset: string, name: string, mesh: unknown): number {
  const where = `the mesh of part '${name}' in '${asset}'`;
  if (typeof mesh !== 'object' || mesh === null || !('positions' in mesh)) {
    const [got, fix] = misfit(name, mesh);
    invalid(`part '${name}' in '${asset}' got ${got}`, fix);
  }
  const m = mesh as Mesh;
  checkArrays(where, m);
  let h = 0x811c9dc5;
  for (const [k, width] of WIDTHS) {
    const { hash, bad } = scan(m[k], h);
    if (bad >= 0)
      invalid(
        `${where} has ${m[k][bad]} in ${k} (vertex ${Math.floor(bad / width)})`,
        'an input of the call that built it was undefined, NaN or zero: check its numbers (a missing option, a divide by zero, a zero-length vector normalised)',
      );
    h = hash;
  }
  const verts = m.positions.length / 3;
  for (let i = 0; i < m.indices.length; i++) {
    const v = m.indices[i] ?? 0;
    if (v >= verts)
      invalid(
        `${where}: triangle ${Math.floor(i / 3)} uses vertex ${v}, but there are ${verts} (0 to ${verts - 1})`,
        'indices are the numbers MeshBuilder.vertex() returned, counted from 0; when joining arrays by hand add the vertex offset (merge([…]) does)',
      );
    h = Math.imul(h ^ v, 0x01000193);
  }
  return deformStamp(m, h);
}

/** Every mesh seen so far and what it was: a mesh is a value, in this build and in the next one. */
const seen = new WeakMap<Mesh, { readonly stamp: number; readonly owner: string }>();

/** Remembers what `mesh` is the first time, and refuses it when it is something else later. */
export function vouch(mesh: Mesh, stamp: number, owner: string): void {
  const first = seen.get(mesh);
  if (first === undefined) seen.set(mesh, { stamp, owner });
  else if (first.stamp !== stamp) edited(first.owner);
}

/**
 * The meshes one build added or borrowed, to catch an edit after they were handed over. An edited
 * mesh changes the parts that already hold it, and the next LOD or build of the same recipe.
 */
export class MeshLedger {
  private readonly held = new Set<Mesh>();
  /** Those of `held` that went through `checkPartMesh` (a lent one has not). */
  private readonly sound = new Set<Mesh>();
  private readonly asset: string;

  constructor(asset: string) {
    this.asset = asset;
  }

  /**
   * Checks `mesh` for part `name`: once per build, since many parts may share one. `settle` finds an
   * edit made between two of them.
   */
  add(name: string, mesh: Mesh): void {
    if (this.sound.has(mesh)) return;
    const stamp = checkPartMesh(this.asset, name, mesh);
    vouch(mesh, stamp, `part '${name}' in '${this.asset}'`);
    this.sound.add(mesh);
    this.held.add(mesh);
  }

  has(mesh: Mesh): boolean {
    return this.held.has(mesh);
  }

  /** Compares `mesh` again at the end of the build: one that somebody lent it (`lendMesh`). */
  hold(mesh: Mesh): void {
    this.held.add(mesh);
  }

  /** At the end of the build: every mesh is still what it was when it was handed over. */
  settle(): void {
    for (const mesh of this.held) {
      const first = seen.get(mesh);
      if (first !== undefined && first.stamp !== meshStamp(mesh)) edited(first.owner);
    }
  }
}

function edited(owner: string): never {
  return invalid(
    `the mesh of ${owner} was edited after it was handed over, so everything that holds it changed too`,
    'edit a copy with its own array, before ctx.part: { ...mesh, normals: mesh.normals.slice() } to edit the normals, and so for each array you change',
  );
}

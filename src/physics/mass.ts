// Mass properties of a compiled asset in its own frame (metres, Z up): per shell, volume ×
// density of its strip (or area × wall thickness for hollow `shell` parts), summed into mass,
// centre of mass and the inertia tensor, then diagonalised for KHR_physics_rigid_bodies.
// Solid parts integrate the UNION of their shells (solid.ts), so overlapping merged pieces count
// once; open shells borrow their convex hull only where a ray falls through a hole, and are counted.

import type { CompiledAsset, Mesh, Part, Quat, Vec3 } from '../core/index.ts';
import { worldMesh, worldTransforms } from '../core/index.ts';
import { densityOf, ownDensities, triangleRow, triangleStrip } from './density.ts';
import { eigenSym, type Mat3, quatFromAxes } from './linalg.ts';
import {
  accumulate,
  addSheet,
  addTetra,
  emptyMoments,
  inertiaAboutCom,
  type Moments,
  triangleArea,
} from './moments.ts';
import { type Shell, shellsOf } from './shells.ts';
import { solidMass, triangle } from './solid.ts';

type AssetPhysics = NonNullable<CompiledAsset['physics']>;

interface Densities {
  /** `physics.density`: what the recipe says per strip. */
  readonly recipe: AssetPhysics['density'];
  /** What the asset's own materials declare, by sheet row. */
  readonly own: ReadonlyMap<number, number>;
}

export interface PartMass {
  readonly name: string;
  readonly mass: number;
  /** Solid volume counted (m³; hollow shells count area × thickness). */
  readonly volume: number;
  /** Estimated ± error of `volume` (m³) where overlapping/open shells were ray-integrated; 0 exact. */
  readonly volumeError: number;
  /** The strip carrying most of the part's area (its physics material). */
  readonly strip: string;
  readonly openShells: number;
  readonly invertedShells: number;
}

export interface MassProperties {
  /** kg (the recipe's `physics.mass` when set; spread over the surface when no volume is enclosed). */
  readonly mass: number;
  /** Mass from volume × density, before any override. */
  readonly computedMass: number;
  readonly centerOfMass: Vec3;
  /** Inertia tensor about the centre of mass, kg·m², asset frame. */
  readonly inertia: Mat3;
  /** Principal moments (descending) and the rotation from the asset frame to their axes. */
  readonly inertiaDiagonal: Vec3;
  readonly inertiaOrientation: Quat;
  readonly parts: readonly PartMass[];
  readonly openShells: number;
  /** Σ of the parts' `volumeError` (m³): how far the union integration may be off. */
  readonly volumeError: number;
}

/** What most of the triangles' area is, of whatever `of` tells them apart by. */
function dominant<K extends string | number>(
  m: Mesh,
  tris: readonly number[],
  of: (t: number) => K,
  none: K,
): K {
  const area = new Map<K, number>();
  for (const t of tris) {
    const s = of(t);
    area.set(s, (area.get(s) ?? 0) + triangleArea(...triangle(m, t)));
  }
  let best = none;
  let most = -1;
  for (const [s, a] of [...area].sort(([x], [y]) => (x < y ? -1 : 1)))
    if (a > most) [best, most] = [s, a];
  return best;
}

const dominantStrip = (m: Mesh, tris: readonly number[]): string =>
  dominant(m, tris, (t) => triangleStrip(m.uvs, m.indices, t), 'plain');

/** kg/m³ of a shell: the recipe's word for its strip, else its project material's own, else the table. */
function shellDensity(m: Mesh, tris: readonly number[], by: Densities): number {
  const strip = dominantStrip(m, tris);
  if (strip === 'custom' && by.recipe?.['custom'] === undefined && by.own.size > 0) {
    const custom = tris.filter((t) => triangleStrip(m.uvs, m.indices, t) === 'custom');
    const row = dominant(m, custom, (t) => triangleRow(m.uvs, m.indices, t), -1);
    return by.own.get(row) ?? densityOf(strip);
  }
  return densityOf(strip, by.recipe);
}

/** Hollow shell: area × wall, capped at the solid it encloses when closed. */
function hollowMass(m: Mesh, s: Shell, rho: number, wall: number) {
  const solid = emptyMoments();
  const sheet = emptyMoments();
  let vol = 0;
  let area = 0;
  for (const t of s.triangles) {
    const [a, b, c] = triangle(m, t);
    vol += addTetra(solid, a, b, c, rho);
    area += addSheet(sheet, a, b, c, rho * wall);
  }
  const inverted = s.closed && vol < 0;
  if (!s.closed || area * wall < Math.abs(vol))
    return { moments: sheet, volume: area * wall, inverted };
  const out = emptyMoments();
  accumulate(out, solid, inverted ? -1 : 1);
  return { moments: out, volume: Math.abs(vol), inverted };
}

function partMass(
  part: Part,
  mesh: Mesh,
  phys: AssetPhysics | undefined,
  own: ReadonlyMap<number, number>,
  into: Moments,
): PartMass {
  const wall = part.shell ?? phys?.shell;
  const shells = shellsOf(mesh);
  const rhos = shells.map(
    (s) => part.density ?? shellDensity(mesh, s.triangles, { recipe: phys?.density, own }),
  );
  const sum = emptyMoments();
  let volume = 0;
  let volumeError = 0;
  let openShells = 0;
  let invertedShells = 0;
  if (wall === undefined) {
    const r = solidMass(mesh, shells, rhos);
    accumulate(sum, r.moments);
    [volume, volumeError, openShells, invertedShells] = [r.volume, r.error, r.open, r.inverted];
  } else
    shells.forEach((s, i) => {
      const r = hollowMass(mesh, s, rhos[i] ?? 0, wall);
      accumulate(sum, r.moments);
      volume += r.volume;
      if (!s.closed) openShells++;
      if (r.inverted) invertedShells++;
    });
  accumulate(into, sum);
  const all = shells.flatMap((s) => s.triangles);
  return {
    name: part.name,
    mass: sum.mass,
    volume,
    volumeError,
    strip: dominantStrip(mesh, all),
    openShells,
    invertedShells,
  };
}

/** Every triangle as a thin sheet of unit areal density: where mass sits when no volume is enclosed. */
function sheetMoments(meshes: readonly Mesh[]): Moments {
  const out = emptyMoments();
  for (const m of meshes)
    for (let t = 0; t < m.indices.length / 3; t++) addSheet(out, ...triangle(m, t), 1);
  return out;
}

/** Mass, centre of mass and inertia of `asset` (pass the LOD0 compile: it is the real shape). */
export function massProperties(asset: CompiledAsset, phys = asset.physics): MassProperties {
  const world = worldTransforms(asset.parts);
  const total = emptyMoments();
  const own = ownDensities(asset);
  const parts: PartMass[] = [];
  const meshes: Mesh[] = [];
  for (const p of asset.parts) {
    const t = world.get(p.name);
    if (!p.mesh || !t || p.mesh.indices.length === 0) continue;
    const mesh = worldMesh(p.mesh, t);
    meshes.push(mesh);
    parts.push(partMass(p, mesh, phys, own, total));
  }
  const computedMass = total.mass;
  if (phys?.mass !== undefined) {
    // Flat or open parts without `shell` enclose no volume: the declared mass is then spread over
    // the surface, so a dynamic body never exports mass 0 (infinite mass in KHR rigid bodies).
    const from = computedMass > 0 ? total : sheetMoments(meshes);
    if (from.mass > 0) {
      const scaled = emptyMoments();
      accumulate(scaled, from, phys.mass / from.mass);
      Object.assign(total, scaled);
    }
  }
  const { com, inertia } = inertiaAboutCom(total);
  const eig = eigenSym(inertia);
  return {
    mass: total.mass,
    computedMass,
    centerOfMass: com,
    inertia,
    inertiaDiagonal: eig.values,
    inertiaOrientation: quatFromAxes(...eig.axes),
    parts,
    openShells: parts.reduce((n, p) => n + p.openShells, 0),
    volumeError: parts.reduce((n, p) => n + p.volumeError, 0),
  };
}

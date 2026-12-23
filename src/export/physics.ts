// Rigid body + colliders for the GLB (`toGlb(asset, { physics: true })`): KHR_physics_rigid_bodies
// motion on the LOD0 root (mass, centre of mass, principal inertia), one collider node per pivot
// as a child of that pivot's node, shapes in KHR_implicit_shapes, convex hulls and static trimeshes
// as meshes no node instances — so no viewer draws them. Engine-convention nodes (UCX_, -colonly)
// are opt-in (physics-engines.ts): they are visible meshes to anything that ignores the names.
// A skinned asset adds one capsule trigger per bone on its joint node (physics-hitbox.ts).

import type { CompiledAsset, Mesh } from '../core/index.ts';
import {
  bodyKindOf,
  type Collider,
  checkPhysics,
  HULL_MAX_VERTICES,
  type MassProperties,
  massFindings,
  massProperties,
  physicsMaterialOf,
  triangleStrip,
} from '../physics/index.ts';
import type { Json } from './bin-writer.ts';
import { attach, type GltfDoc } from './hierarchy.ts';
import { type ColliderPiece, colliderPieces } from './physics-compound.ts';
import {
  type EngineConvention,
  hullMesh,
  renderMeshOf,
  writeConventionNode,
  writePositionsMesh,
} from './physics-engines.ts';
import { fitHitboxes, type Hitbox, writeHitboxes } from './physics-hitbox.ts';
import { type PivotGeometry, pivotGeometry } from './physics-pivots.ts';
import type { Written } from './written-as.ts';

export const RIGID_BODIES = 'KHR_physics_rigid_bodies';
export const IMPLICIT_SHAPES = 'KHR_implicit_shapes';

export interface PhysicsOptions {
  /** Extra engine-convention collider nodes (visible meshes in generic viewers). Default none. */
  readonly conventions?: readonly EngineConvention[];
  /** Convex hull vertex cap; default 64. */
  readonly maxHullVertices?: number;
}

export interface ColliderReport {
  readonly node: string;
  readonly shape: Collider['kind'];
  /** Collider volume ÷ convex hull volume (1 = tight). */
  readonly ratio: number;
  readonly strip: string;
}

export interface PhysicsReport {
  readonly body: 'static' | 'dynamic' | 'kinematic';
  readonly mass: MassProperties;
  readonly colliders: readonly ColliderReport[];
  /** Per-bone capsule triggers on the joint nodes (skinned assets only). */
  readonly hitboxes: readonly Hitbox[];
  /** QA `mass` findings (empty unless `real.mass` is declared and missed). */
  readonly findings: readonly { readonly message: string; readonly fix: string }[];
}

function dominantStrip(m: Mesh): string {
  const count = new Map<string, number>();
  for (let t = 0; t < m.indices.length / 3; t++) {
    const s = triangleStrip(m.uvs, m.indices, t);
    count.set(s, (count.get(s) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? 'plain';
}

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;
const rv = (v: readonly number[]): number[] => v.map(r6);

function shapeJson(c: Collider): Json | null {
  if (c.kind === 'box') return { type: 'box', box: { size: rv(c.size) } };
  if (c.kind === 'sphere') return { type: 'sphere', sphere: { radius: r6(c.radius) } };
  if (c.kind === 'capsule' || c.kind === 'cylinder') {
    const p = { height: r6(c.height), radiusTop: r6(c.radius), radiusBottom: r6(c.radius) };
    return { type: c.kind, [c.kind]: p };
  }
  return null;
}

function placement(c: Collider): Json {
  if (c.kind === 'sphere') return { translation: rv(c.center) };
  if (c.kind === 'box' || c.kind === 'capsule' || c.kind === 'cylinder')
    return { translation: rv(c.center), rotation: rv(c.rotation) };
  return {};
}

/** The written LOD0 tree the colliders hang on. */
export interface PhysicsTree {
  /** Its nodes are `root` up to, not including, `end`. */
  readonly root: number;
  readonly end: number;
  readonly joints: ReadonlyMap<string, number>;
  readonly written: Written;
  /** Every part kept its own mesh: an Unreal hull covers one, not all that move together. */
  readonly keepParts: boolean;
}

/** Writes colliders + body into `doc`, on the LOD0 tree; call before sealing the bin. */
export function writePhysics(
  doc: GltfDoc,
  asset: CompiledAsset,
  { root, end, joints, written, keepParts }: PhysicsTree,
  o: PhysicsOptions = {},
): { used: string[]; extensions: Json; report: PhysicsReport } {
  checkPhysics(asset);
  const body = bodyKindOf(asset);
  const nodeOf = new Map<string, number>();
  for (let i = end - 1; i > root; i--) {
    const n = doc.nodes[i]?.['name'];
    if (typeof n === 'string') nodeOf.set(n, i);
  }
  const shapes: Json[] = [];
  const materials: Json[] = [];
  const matIndex = new Map<string, number>();
  const colliders: ColliderReport[] = [];
  const ucx = new Map<string, number>();
  // Unreal counts per render mesh: two colliders of one pivot may share it.
  const hull = (parent: number, target: string, { mesh, fit }: ColliderPiece): void => {
    const index = ucx.get(target) ?? 0;
    ucx.set(target, index + 1);
    attach(doc, parent, writeConventionNode(doc, 'unreal', target, index, fit.collider, mesh));
  };
  const cut = (g: PivotGeometry): ColliderPiece[] =>
    colliderPieces(g, body === 'static', o.maxHullVertices ?? HULL_MAX_VERTICES);
  for (const g of pivotGeometry(asset, written.own)) {
    const parent = g.pivot === null ? root : nodeOf.get(g.pivot);
    if (parent === undefined) continue;
    const pieces = cut(g);
    const unreal = o.conventions?.includes('unreal') ?? false;
    const apart = unreal && keepParts && g.parts.length > 1;
    const target =
      (unreal ? renderMeshOf(doc, g.parts, written.into, nodeOf) : undefined) ?? g.label;
    pieces.forEach(({ mesh, fit }, k) => {
      const c = fit.collider;
      const suffix = pieces.length > 1 ? `_${k}` : '';
      const strip = dominantStrip(mesh);
      if (!matIndex.has(strip)) {
        matIndex.set(strip, materials.length);
        materials.push({ ...physicsMaterialOf(strip) });
      }
      const shape = shapeJson(c);
      if (shape) shapes.push(shape);
      const geometry: Json = shape
        ? { shape: shapes.length - 1 }
        : c.kind === 'convex'
          ? {
              mesh: writePositionsMesh(doc, hullMesh(c.hull), `${g.label}_hull${suffix}`),
              convexHull: true,
            }
          : { mesh: writePositionsMesh(doc, mesh, `${g.label}_trimesh${suffix}`) };
      const name = `${g.label}_collider${suffix}`;
      doc.nodes.push({
        name,
        ...placement(c),
        extras: { ts23d: { collider: c.kind } },
        extensions: {
          [RIGID_BODIES]: { collider: { geometry, physicsMaterial: matIndex.get(strip) } },
        },
      });
      attach(doc, parent, doc.nodes.length - 1);
      for (const engine of o.conventions ?? []) {
        if (engine === 'godot')
          attach(doc, parent, writeConventionNode(doc, engine, g.label, k, c, mesh));
        else if (!apart) hull(parent, target, { mesh, fit });
      }
      colliders.push({ node: name, shape: c.kind, ratio: r6(fit.ratio), strip });
    });
    if (apart)
      g.parts.forEach((part, i) => {
        const mesh = g.pieces[i] ?? g.mesh;
        const one = { ...g, label: part, parts: [part], mesh, pieces: [mesh] };
        for (const piece of cut(one))
          hull(parent, renderMeshOf(doc, [part], written.into, nodeOf) ?? part, piece);
      });
  }
  const hitboxes = joints.size ? fitHitboxes(asset) : [];
  writeHitboxes(doc, hitboxes, joints, shapes, RIGID_BODIES);
  const mass = massProperties(asset);
  const rootNode = doc.nodes[root];
  if (rootNode && body !== 'static') {
    const motion: Json = {
      ...(body === 'kinematic' ? { isKinematic: true } : {}),
      // Never on r6's fixed grid: a coin's inertia is about 1e-7 kg·m², and a 0 here means
      // infinite (the body would not turn).
      mass: mass.mass,
      centerOfMass: rv(mass.centerOfMass),
      inertiaDiagonal: [...mass.inertiaDiagonal],
      inertiaOrientation: rv(mass.inertiaOrientation),
    };
    const ext = (rootNode['extensions'] as Json | undefined) ?? {};
    rootNode['extensions'] = { ...ext, [RIGID_BODIES]: { motion } };
  }
  const used = [RIGID_BODIES, ...(shapes.length ? [IMPLICIT_SHAPES] : [])];
  const extensions: Json = {
    // Every collider opted out: no materials, and glTF forbids an empty array.
    ...(materials.length ? { [RIGID_BODIES]: { physicsMaterials: materials } } : {}),
    ...(shapes.length ? { [IMPLICIT_SHAPES]: { shapes } } : {}),
  };
  const findings = massFindings(asset, mass);
  return { used, extensions, report: { body, mass, colliders, hitboxes, findings } };
}

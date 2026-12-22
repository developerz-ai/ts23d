// What one build collects: named parts, joints and bones, each unique, parents first, plus what
// the assets it uses bring along. `compile` (asset.ts) drives it and turns it into the result.

import { type Clip, useClip } from './clip.ts';
import type { CompiledAsset } from './definition.ts';
import { Ts23dError } from './errors.ts';
import { useJoint } from './joint.ts';
import { noteMeshMaterials } from './material-use.ts';
import type { Mesh } from './mesh.ts';
import { MeshLedger } from './mesh-check.ts';
import { checkMotion, checkPivot } from './motion-check.ts';
import type { Joint, Part, PartOptions, UseOptions } from './part.ts';
import { type Bone, useBone } from './skeleton.ts';
import { didYouMean, nameList } from './suggest.ts';
import { show } from './units-check.ts';
import { type UsedDeclarations, useDeclarations } from './use-decl.ts';
import { usedPart } from './use-part.ts';
import { checkPart } from './validate-part.ts';
import type { Vec3 } from './vec.ts';
import type { WeatherCoverage } from './weather-coverage.ts';
import { transformOf } from './world.ts';

/** Slots the asset declares: a used child keeps its paint and finish only on these. */
export interface Slots {
  readonly paint: object;
  readonly finishes: object;
}

export class Scene {
  readonly parts = new Map<string, Part>();
  readonly joints = new Map<string, Joint>();
  readonly bones = new Map<string, Bone>();
  readonly weather: WeatherCoverage[] = [];
  readonly clips: Clip[] = [];
  readonly declared: UsedDeclarations[] = [];
  readonly ledger: MeshLedger;
  private readonly asset: string;
  private readonly slots: Slots;
  private closed = false;

  constructor(asset: string, slots: Slots) {
    this.asset = asset;
    this.slots = slots;
    this.ledger = new MeshLedger(asset);
  }

  /** The build is over, returned or thrown: a ctx kept past it may add nothing more. */
  close(): void {
    this.closed = true;
  }

  add(name: string, mesh: Mesh | null, o: PartOptions = {}, node?: Partial<Part>): void {
    this.live(`part('${name}')`);
    checkPart(this.asset, name, mesh, o);
    if (o.parent !== undefined && !this.parts.has(o.parent))
      throw new Ts23dError('T3D_PART_UNKNOWN', {
        cause: `part '${name}' parents to '${o.parent}', which does not exist yet${didYouMean(o.parent, this.parts.keys())}`,
        fix: `add the parent (ctx.group or ctx.part) before its children (parts so far: ${nameList(this.parts.keys()) || 'none'})`,
      });
    if (o.motion && o.yaw)
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `part '${name}' sets both yaw and motion`,
        fix: 'put the yaw on a parent ctx.group and the motion on the part inside it',
      });
    if (o.motion) checkMotion(name, o.motion);
    if (mesh !== null) this.ledger.add(name, mesh);
    if (o.motion && mesh && o.at === undefined && o.parent === undefined)
      checkPivot(name, o.motion, mesh);
    // A mesh built outside this build (a module-level constant) brings its materials here (D354).
    if (mesh && !o.textures) noteMeshMaterials(mesh, name);
    this.hold({
      name,
      mesh,
      at: o.at ?? [0, 0, 0],
      parent: o.parent ?? null,
      yaw: o.yaw ?? 0,
      motion: o.motion ?? null,
      ...(o.clearOf ? { clearOf: o.clearOf } : {}),
      ...(o.surface && o.surface !== 'opaque' ? { surface: o.surface } : {}),
      ...(o.paint !== undefined ? { paint: o.paint } : {}),
      ...(o.finish !== undefined ? { finish: o.finish } : {}),
      ...(o.collider !== undefined ? { collider: o.collider } : {}),
      ...(o.density !== undefined ? { density: o.density } : {}),
      ...(o.shell !== undefined ? { shell: o.shell } : {}),
      ...(o.connect ? { connect: o.connect } : {}),
      ...(o.sound ? { sound: o.sound } : {}),
      ...(o.textures ? { textures: o.textures } : {}),
      ...(o.cad ? { cad: o.cad } : {}),
      ...node,
    });
  }

  /** An empty node that carries data: a socket, an emitter, an instance's root. */
  node(name: string, at: Vec3 | undefined, parent: string | undefined, data: Partial<Part>): void {
    // Only `undefined` is left out: an empty parent is a mistake `add` refuses by name.
    const place = {
      ...(at !== undefined ? { at } : {}),
      ...(parent !== undefined ? { parent } : {}),
    };
    this.add(name, null, place, data);
  }

  /** Coverage a weathering pass measured (`ctx.weathered`). */
  cover(coverage: readonly WeatherCoverage[]): void {
    this.live('weathered()');
    if (!Array.isArray(coverage))
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `ctx.weathered got ${show(coverage)}, not a list of measured coverage`,
        fix: 'do not call it yourself: weather(ctx, meshes, { … }) wears the mesh and records it',
      });
    this.weather.push(...coverage);
  }

  joint(j: Joint): void {
    this.live(`joint('${j.name}')`);
    if (this.joints.has(j.name))
      throw new Ts23dError('T3D_PART_DUPLICATE', {
        cause: `joint '${j.name}' was declared twice in '${this.asset}'`,
        fix: 'give each joint a unique name — wrist_l, wrist_r, grip',
      });
    this.joints.set(j.name, j);
  }

  bone(b: Bone): string {
    this.live(`bone('${b.name}')`);
    if (this.bones.has(b.name))
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `bone '${b.name}' was declared twice in '${this.asset}'`,
        fix: 'give each bone a unique name: thigh_l, thigh_r',
      });
    if (b.parent !== undefined && !this.bones.has(b.parent))
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `bone '${b.name}' parents to '${b.parent}', which does not exist yet${didYouMean(b.parent, this.bones.keys())}`,
        fix: `declare the parent bone first (bones so far: ${nameList(this.bones.keys()) || 'none'})`,
      });
    this.bones.set(b.name, b);
    return b.name;
  }

  /** Everything the compiled child `sub` holds, under the group `o.prefix`. */
  use(sub: CompiledAsset, o: UseOptions): void {
    this.node(o.prefix, o.at, o.parent, { yaw: o.yaw ?? 0 });
    // The child's bones follow the ones already declared: its joint indices move up by that many.
    const frame = {
      ...this.slots,
      prefix: o.prefix,
      bones: sub.skeleton ? this.bones.size : 0,
    };
    for (const p of sub.parts) this.hold(usedPart(p, frame));
    for (const w of sub.weather ?? [])
      this.weather.push({ ...w, target: `${o.prefix}_${w.target}` });
    // The instance's own ancestor chain, not the whole growing scene: N uses stay linear.
    const xf = transformOf(this.parts, o.prefix);
    for (const j of sub.joints ?? []) this.joint(useJoint(j, o.prefix, xf));
    for (const b of sub.skeleton?.bones ?? []) this.bone(useBone(b, o.prefix, xf));
    for (const c of sub.clips ?? []) this.clips.push(useClip(c, o.prefix, xf.yaw));
    this.declared.push(useDeclarations(sub, o.prefix, xf));
  }

  private hold(p: Part): void {
    if (this.parts.has(p.name))
      throw new Ts23dError('T3D_PART_DUPLICATE', {
        cause: `part '${p.name}' was added twice in '${this.asset}'`,
        fix: 'give each part a unique name — suffix the loop index, e.g. wheel_0, wheel_1',
      });
    this.parts.set(p.name, p);
  }

  private live(call: string): void {
    if (this.closed)
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `ctx.${call} runs after the build of '${this.asset}' returned`,
        fix: 'add everything before build returns: no await, no callback that runs later',
      });
  }
}

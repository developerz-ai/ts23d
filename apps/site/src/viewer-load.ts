// The viewer's load step: compile the asset in the worker pool, read its engine hooks, pick the
// scenario, and in Scene mode also compile the diorama base it stands on (if the scenario wants
// one: open water has none). No three.js staging here.

import type { AnimationClip } from 'three';
import type { BuildRequest } from './compile-protocol.ts';
import { type Loaded, loadBuilt } from './load-built.ts';
import { type Hooks, readHooks } from './scenarios/hooks.ts';
import { pickScenario } from './scenarios/pick.ts';
import type { ScenarioDef } from './scenarios/types.ts';
import { disposeTree } from './stage.ts';
import type { Subject } from './subject.ts';
import { sheetOwner } from './textures.ts';

export interface Staged {
  readonly loaded: Loaded;
  readonly clip: AnimationClip | null;
  readonly hooks: Hooks;
  readonly def: ScenarioDef;
  /** The diorama base (Scene mode, when the scenario has ground), else null. */
  readonly base: Loaded | null;
}

export async function loadStaged(
  asset: Subject,
  request: BuildRequest,
  scene: boolean,
): Promise<Staged> {
  const loaded = await loadBuilt(request);
  // Whose trim sheet the textures toggle binds: each asset has its own (its materials' rows).
  sheetOwner.set(loaded.scene, request);
  const clip = loaded.animations.find((c) => c.name === 'run') ?? null;
  const hooks = readHooks(loaded.scene, asset.kind, clip, loaded.animations, loaded.built.medium);
  const def = pickScenario(hooks);
  const footprint = scene ? def.ground(hooks) : null;
  const base = footprint
    ? await loadBuilt({
        target: { kind: 'diorama', name: `${asset.name}_${def.id}`, footprint },
        lod: 0,
        animations: false,
      })
    : null;
  return { loaded, clip, hooks, def, base };
}

export function disposeStaged(s: Staged): void {
  disposeTree(s.loaded.scene);
  if (s.base) disposeTree(s.base.scene);
}

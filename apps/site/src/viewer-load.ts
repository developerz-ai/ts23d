// The viewer's load step: compile the asset in the worker pool, read its engine hooks, pick the
// scenario, and in Scene mode also compile the diorama base it stands on (if the scenario wants
// one: open water has none). No three.js staging here.

import type { AnimationClip } from 'three';
import { build, trimSheet } from './compile.ts';
import type { BuildRequest, Sheet, SheetSize } from './compile-protocol.ts';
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
  /** Its trim sheet, once asked for; null when it is shown without. */
  readonly sheet: Promise<Sheet> | null;
  /** `sheet` is painted, or failed: there is nothing more to wait for. */
  readonly settled: boolean;
}

/** How long a model that is there waits for its sheet, ms: then it shows in its plain colours. */
const PATIENCE = 6000;

/** Whether `sheet` is painted, or failed, while it is `wanted` and before the patience ends. */
function settles(sheet: Promise<Sheet>, wanted: () => boolean): Promise<boolean> {
  return new Promise((done) => {
    const t0 = performance.now();
    const look = setInterval(() => {
      if (!wanted() || performance.now() - t0 > PATIENCE) end(false);
    }, 50);
    const end = (settled: boolean): void => {
      clearInterval(look);
      done(settled);
    };
    // Why it failed is for the viewer to say, which gets the promise.
    const there = (): void => end(true);
    sheet.then(there, there);
  });
}

export async function loadStaged(
  asset: Subject,
  request: BuildRequest,
  scene: boolean,
  /** Size of the trim sheet it is wanted with now; null: without, or not at all any more. */
  size: () => SheetSize | null,
): Promise<Staged> {
  // Painted in another worker while this thread reads the GLB. (`loadBuilt` says why a build failed.)
  const asked = build(request).then(
    ({ regions }) => {
      const px = regions.length > 0 ? size() : null;
      return px && { sheet: trimSheet(px, request) };
    },
    () => null,
  );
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
  const sheet = (await asked)?.sheet ?? null;
  const settled = sheet !== null && (await settles(sheet, () => size() !== null));
  return { loaded, clip, hooks, def, base, sheet, settled };
}

export function disposeStaged(s: Staged): void {
  disposeTree(s.loaded.scene);
  if (s.base) disposeTree(s.base.scene);
}

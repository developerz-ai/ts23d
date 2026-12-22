// `t3d build` / `t3d shot` for one asset → <out>/<asset>/: the GLBs, hero / thumb / sheet PNGs,
// sound clips and manifest.json. QA covers exactly the LODs asked for: every gate per LOD (folded
// across LODs), the LOD-chain gates when more than one LOD is built, and `budget.draws` (draw calls
// exist only after export's per-pivot merge, so export counts them: `drawFindings`, which the
// testing module's `assertQaPass` runs too).

import { join } from 'node:path';
import type { Asset, CompiledAsset, Lod } from '../core/index.ts';
import { drawFindings, exportLodGlb, soundFiles, toGlb } from '../export/index.ts';
import { codeOf, type Finding, runLodQa, runQa } from '../qa/index.ts';
import type { Args } from './args.ts';
import { compileOnce } from './compile-cache.ts';
import { drawLooks, type Look } from './looks.ts';
import { type AssetManifest, manifestOf } from './manifest.ts';
import { foldLods } from './report.ts';
import type { RunSheets } from './run-sheets.ts';
import { outDir, writeWhole } from './write-file.ts';

/** Per-LOD gates folded across LODs, then the LOD-chain gates and the draw-call budget. */
export function qaOf(asset: Asset, lods: readonly CompiledAsset[]): Finding[] {
  return [
    ...foldLods(lods.map((a) => ({ lod: a.lod, findings: runQa(a) }))),
    ...runLodQa(lods),
    ...drawFindings(asset, lods),
  ];
}

/** Work another process may be doing for this build already; undefined: it could not, do it here. */
export interface Ahead {
  readonly findings?: Promise<readonly Finding[] | undefined>;
  readonly looks?: Promise<readonly Look[] | undefined>;
}

/**
 * Compile one asset, bind its trim sheet and write its GLBs and sounds; resolves to the rest of the
 * build (QA, images, manifest), so a run of many assets can start the next one meanwhile. Assets
 * must be started one after another: which rows of a shared sheet an asset gets depends on the ones
 * before it.
 */
export async function startBuild(
  asset: Asset,
  args: Args,
  sheets?: RunSheets,
  ahead: Ahead = {},
): Promise<() => Promise<AssetManifest>> {
  const lods = args.lods.map((lod: Lod) => compileOnce(asset, { lod }));
  // After the compile: a recipe that throws leaves no empty folder behind.
  const dir = await outDir(args.out, asset.name);
  const known = ahead.findings ? undefined : qaOf(asset, lods);
  // The asset's own sheet (its materials are known now); external mode writes its PNGs here.
  const bound = await sheets?.bind(dir, lods);
  // Manifest paths are relative to `dir`; `write` returns the relative name.
  const write = async (name: string, bytes: Uint8Array | string): Promise<string> => {
    await writeWhole(join(dir, name), bytes);
    return name;
  };
  const glbOptions = {
    animations: args.animations,
    ...(bound ? { sheet: bound.binding } : {}),
    ...(args.physics ? { physics: true } : {}),
    ...(args.profile ? { profile: args.profile } : {}),
    ...(args.sounds ? {} : { sounds: false }),
  };
  // Clips the GLBs' KHR_audio_emitter entries reference, beside them (and for shot: to listen to).
  const sounds: string[] = [];
  for (const s of args.sounds && lods[0] ? soundFiles(lods[0]) : [])
    sounds.push(await write(s.file, s.bytes));
  const glbs: string[] = [];
  if (args.cmd === 'build' && args.lodFiles !== 'single')
    for (const a of lods) glbs.push(await write(`lod${a.lod}.glb`, toGlb(a, glbOptions)));
  const packed =
    args.cmd === 'build' && args.lodFiles !== 'split' ? exportLodGlb(lods, glbOptions) : undefined;
  const single = packed && (await write(`${asset.name}.glb`, packed.glb));
  const phys = packed?.physics;
  if (phys) {
    const [cx, cy, cz] = phys.mass.centerOfMass;
    console.log(
      `${asset.name}  physics ${phys.body}  mass ${(phys.mass.mass / 1000).toFixed(2)} t  centre of mass [${cx.toFixed(2)}, ${cy.toFixed(2)}, ${cz.toFixed(2)}] m  colliders ${phys.colliders.length}`,
    );
  }
  return async () => {
    const looks = (await ahead.looks) ?? drawLooks(asset, args, lods, bound?.painted);
    for (const l of looks) await write(l.file, l.png);
    const findings = [...(known ?? (await ahead.findings) ?? qaOf(asset, lods))];
    // The default `mass` gate may already report these; add only what it didn't.
    for (const f of phys?.findings ?? [])
      if (!findings.some((g) => g.message.endsWith(f.message)))
        findings.push({
          gate: 'mass',
          code: codeOf('mass', f.message),
          message: `LOD0: ${f.message}`,
          fix: f.fix,
        });
    const manifest = manifestOf(
      asset,
      lods,
      {
        lods: glbs,
        ...(single ? { single } : {}),
        ...Object.fromEntries(looks.map((l) => [l.key, l.file])),
        ...(sounds.length ? { sounds } : {}),
      },
      findings,
      packed?.coverage ?? [],
      { animations: args.animations },
    );
    await write('manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);
    return manifest;
  };
}

export const buildOne = async (
  asset: Asset,
  args: Args,
  sheets?: RunSheets,
): Promise<AssetManifest> => (await startBuild(asset, args, sheets))();

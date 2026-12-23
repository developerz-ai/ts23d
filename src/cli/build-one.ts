// `t3d build` / `t3d shot` for one asset → <out>/<asset>/: the GLBs, hero / thumb / sheet PNGs,
// sound clips and manifest.json. QA covers exactly the LODs asked for: every gate per LOD (folded
// across LODs), the LOD-chain gates when more than one LOD is built, and `budget.draws` (draw calls
// exist only after export's per-pivot merge, so export counts them: `drawFindings`, which the
// testing module's `assertQaPass` runs too).

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Asset, CompiledAsset, Lod } from '../core/index.ts';
import {
  drawFindings,
  type ExportWarning,
  exportGlb,
  exportLodGlb,
  needsLod0,
  soundFiles,
} from '../export/index.ts';
import { clipOffsets, codeOf, type Finding, runLodQa, runQa } from '../qa/index.ts';
import type { Args } from './args.ts';
import { compileOnce } from './compile-cache.ts';
import { drawLooks, type Look } from './looks.ts';
import { type AssetManifest, manifestOf } from './manifest.ts';
import { withOutLock } from './out-lock.ts';
import { foldLods } from './report.ts';
import type { RunSheets } from './run-sheets.ts';
import { runnable } from './runnable.ts';
import { type FileToWrite, outDir, writeTogether } from './write-file.ts';

/** Per-LOD gates folded across LODs, then the LOD-chain gates and the draw-call budget. */
export function qaOf(asset: Asset, lods: readonly CompiledAsset[]): Finding[] {
  return [
    ...foldLods(lods.map((a) => ({ lod: a.lod, findings: runQa(a) }))),
    ...runLodQa(lods),
    ...drawFindings(asset, lods),
  ];
}

/** What QA cannot prove and what the exporter noticed, once each: advice, never a failed build. */
function printWarnings(
  asset: string,
  warnings: readonly Pick<ExportWarning, 'code' | 'message' | 'fix'>[],
): void {
  for (const [message, w] of new Map(warnings.map((x) => [x.message, x])))
    console.error(`! ${asset}  ${w.code}: ${message}\n  fix: ${runnable(w.fix)}`);
}

/**
 * The LODs a file's clips are read by: a key gives one weight per morph target of the whole chain, in
 * the order the LODs first name them, and any of them may name one that no other has. So a build of
 * some LODs compiles the others too when a clip gives several weights and does not say whose they
 * are (`Track.targets`); they are not written, drawn or checked.
 */
const chainOf = (asset: Asset, lods: readonly CompiledAsset[]): readonly CompiledAsset[] =>
  lods.some(needsLod0)
    ? ([0, 1, 2] as const).map(
        (lod) => lods.find((l) => l.lod === lod) ?? compileOnce(asset, { lod }),
      )
    : lods;

/** Work another process may be doing for this build already; undefined: it could not, do it here. */
export interface Ahead {
  readonly findings?: Promise<readonly Finding[] | undefined>;
  readonly looks?: Promise<readonly Look[] | undefined>;
}

/**
 * Compile one asset, bind its trim sheet and make its GLBs and sounds; resolves to the rest of the
 * build (QA, images, manifest, then every file at once: a build stopped halfway, as `--watch` does
 * on a save, leaves the last whole one), so a run of many assets can start the next one meanwhile.
 * The images of a first build do not wait: there is no older file they could stand beside, and the
 * trim sheet takes seconds. Assets must be started one after another: which rows of a shared sheet
 * an asset gets depends on the ones before it.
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
  sheets?.soon?.();
  const first = !existsSync(join(dir, 'manifest.json'));
  const files: FileToWrite[] = [];
  const show = async (looks: readonly Look[]): Promise<readonly Look[]> => {
    const images = looks.map((l): FileToWrite => [join(dir, l.file), l.png]);
    files.push(...images); // with the rest at the end too: another build may have been first
    if (first)
      await withOutLock(dir, async () => {
        if (!existsSync(join(dir, 'manifest.json'))) await writeTogether(images);
      });
    return looks;
  };
  const sent = ahead.looks?.then((l) => l && show(l));
  sent?.catch(() => {}); // awaited below, and thrown there
  const drawn = sent ? undefined : await show(drawLooks(asset, args, lods));
  const known = ahead.findings ? undefined : qaOf(asset, lods);
  // The asset's own sheet: its materials are known now.
  const bound = await sheets?.bind(dir, lods);
  files.push(...(bound?.files ?? []));
  // Manifest paths are relative to `dir`; `add` returns the relative name.
  const add = (name: string, bytes: Uint8Array | string): string => {
    files.push([join(dir, name), bytes]);
    return name;
  };
  const glbOptions = {
    animations: args.animations,
    ...(args.animations && args.cmd === 'build' ? { lods: chainOf(asset, lods) } : {}),
    ...(bound ? { sheet: bound.binding } : {}),
    ...(args.physics ? { physics: true } : {}),
    ...(args.profile ? { profile: args.profile } : {}),
    ...(args.sounds ? {} : { sounds: false }),
  };
  // Clips the GLBs' KHR_audio_emitter entries reference, beside them (and for shot: to listen to).
  const sounds: string[] = [];
  for (const s of args.sounds && lods[0] ? soundFiles(lods[0]) : [])
    sounds.push(add(s.file, s.bytes));
  const glbs: string[] = [];
  const warnings: ExportWarning[] = [];
  if (args.cmd === 'build' && args.lodFiles !== 'single')
    for (const a of lods) {
      const out = exportGlb(a, glbOptions);
      glbs.push(add(`lod${a.lod}.glb`, out.glb));
      warnings.push(...(out.warnings ?? []));
    }
  const packed =
    args.cmd === 'build' && args.lodFiles !== 'split' ? exportLodGlb(lods, glbOptions) : undefined;
  const single = packed && add(`${asset.name}.glb`, packed.glb);
  printWarnings(asset.name, [...clipOffsets(lods), ...warnings, ...(packed?.warnings ?? [])]);
  const phys = packed?.physics;
  if (phys) {
    const [cx, cy, cz] = phys.mass.centerOfMass;
    console.log(
      `${asset.name}  physics ${phys.body}  mass ${(phys.mass.mass / 1000).toFixed(2)} t  centre of mass [${cx.toFixed(2)}, ${cy.toFixed(2)}, ${cz.toFixed(2)}] m  colliders ${phys.colliders.length}`,
    );
  }
  return async () => {
    const looks = drawn ?? (await sent) ?? (await show(drawLooks(asset, args, lods)));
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
    const voucher = join(dir, add('manifest.json', `${JSON.stringify(manifest, null, 2)}\n`));
    // Two builds of one asset, in this process or another: one whole set, then the other. The lock
    // of the asset's own folder: the one of --out is held for as long as the shared sheet is painted.
    await withOutLock(dir, () => writeTogether(files, voucher));
    return manifest;
  };
}

export const buildOne = async (
  asset: Asset,
  args: Args,
  sheets?: RunSheets,
): Promise<AssetManifest> => (await startBuild(asset, args, sheets))();

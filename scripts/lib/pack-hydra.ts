// Regression for D633: the installed CLI paints the shipped Hydra's recipe-defined materials.

import { dirname, join, resolve } from 'node:path';
import { readGlbChunks, sheetFileName } from '../../src/export/index.ts';

type Mode = 'external' | 'embed';
type Fail = (step: string, cause: string) => never;

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const isPng = (bytes: Uint8Array): boolean =>
  bytes.length > PNG_SIGNATURE.length && PNG_SIGNATURE.every((byte, i) => bytes[i] === byte);

function object(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value))
    return value as Record<string, unknown>;
}

function items(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function int(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : -1;
}

async function checkSheet(glb: string, mode: Mode, bad: (cause: string) => never): Promise<void> {
  const { json, bin } = readGlbChunks(await Bun.file(glb).bytes());
  const materials = items(json['materials']);
  const trim = materials.findIndex((m) => object(m)?.['name'] === 'ts23d_trim');
  const used = items(json['meshes']).some((mesh) =>
    items(object(mesh)?.['primitives']).some((p) => object(p)?.['material'] === trim),
  );
  if (trim < 0 || !used) bad('no mesh primitive uses the trim-sheet material');

  const material = object(materials[trim]);
  const pbr = object(material?.['pbrMetallicRoughness']);
  const textures = items(json['textures']);
  const images = items(json['images']);
  const views = items(json['bufferViews']);
  for (const [map, binding] of [
    ['albedo', pbr?.['baseColorTexture']],
    ['normal', material?.['normalTexture']],
    ['orm', pbr?.['metallicRoughnessTexture']],
    ['orm', material?.['occlusionTexture']],
  ] as const) {
    const texture = object(textures[int(object(binding)?.['index'])]);
    const image = object(images[int(texture?.['source'])]);
    if (image?.['name'] !== `trim_sheet_${map}`) bad(`no trim-sheet ${map} image bound`);
    if (mode === 'external') {
      const uri = image['uri'];
      const filename = sheetFileName(map);
      if ((uri !== filename && uri !== `../${filename}`) || image['bufferView'] !== undefined)
        bad(`expected a relative URI for the external ${map} sheet, got ${String(uri)}`);
      const png = Bun.file(resolve(dirname(glb), uri));
      if (!(await png.exists()) || !isPng(await png.bytes())) bad(`missing or invalid PNG: ${uri}`);
    } else {
      if (image['uri'] !== undefined || image['mimeType'] !== 'image/png')
        bad(`expected the ${map} sheet to be an embedded PNG without a URI`);
      const view = object(views[int(image['bufferView'])]);
      const offset = int(view?.['byteOffset'] ?? 0);
      const size = int(view?.['byteLength']);
      if (
        view?.['buffer'] !== 0 ||
        offset < 0 ||
        offset % 4 !== 0 ||
        size <= 0 ||
        size > bin.length - offset ||
        !isPng(bin.subarray(offset, offset + size))
      )
        bad(`invalid BIN buffer view for the embedded ${map} PNG`);
    }
  }
}

export async function packHydra(app: string, fail: Fail): Promise<void> {
  const installed = join(app, 'node_modules', '@developerz.ai', 'ts23d');
  const recipe = join(installed, 'recipes', 'hydra', 'hydra.ts');
  for (const mode of ['external', 'embed'] as const) {
    const step = `8 Hydra (${mode === 'external' ? 'default external' : 'embed'})`;
    const out = join(app, `hydra-${mode}`);
    const cmd = [
      process.execPath,
      join(installed, 'dist', 'cli', 'bin.js'),
      'build',
      recipe,
      '--no-shot',
      '--sheet-size',
      '512',
      '--out',
      out,
      ...(mode === 'embed' ? ['--sheet', 'embed'] : []),
    ];
    const p = Bun.spawnSync(cmd, {
      cwd: app,
      env: { PATH: process.env['PATH'] ?? '', TS23D_HOME: join(app, '.ts23d-home') },
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: 120_000,
      killSignal: 'SIGKILL',
    });
    const log = `${p.stdout.toString()}\n${p.stderr.toString()}`.trim();
    if (p.exitCode !== 0) fail(step, `installed t3d exited ${p.exitCode}\n${log}`);
    if (!log.includes('QA PASS')) fail(step, `no QA PASS in:\n${log}`);
    for (const lod of [0, 1, 2]) {
      const glb = join(out, 'hydra', `lod${lod}.glb`);
      try {
        await checkSheet(glb, mode, (cause) => {
          throw new Error(cause);
        });
      } catch (e) {
        fail(step, `${glb}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    console.log(`✔ (${step}): QA PASS, trim-sheet PNGs bound at all three LODs`);
  }
}

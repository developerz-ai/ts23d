// Download buttons: one GLB per LOD. Nothing compiles until a button is pressed (LOD0 of a heavy
// asset is a 20-second compile and a 30 MB file); labels show the committed triangle counts, then
// the real size once built. The bytes are exactly what `toGlb` writes (pivots merged, `rest` +
// `run` clips baked), minus sound emitters: a download is one file, and KHR_audio_emitter would
// reference `<clip>.wav` files that do not come with it (`exportOptions`, glb-export.ts).

import { build, LODS, recipe } from './compile.ts';
import { formatCount } from './count.ts';
import type { Subject } from './subject.ts';

const kib = (n: number): string =>
  n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;

function save(name: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: 'model/gltf-binary' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function renderDownloads(root: HTMLElement, asset: Subject): void {
  const buttons = LODS.map((lod) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'download';
    const file = `${asset.name}_lod${lod}.glb`;
    const lodSpan = Object.assign(document.createElement('span'), {
      className: 'download-lod',
      textContent: `LOD${lod}`,
    });
    const size = Object.assign(document.createElement('span'), { className: 'download-size' });
    const tris = asset.triangles[lod];
    size.textContent = tris ? `${formatCount(tris)} tris` : 'compile & save';
    const spoken = Object.assign(document.createElement('span'), {
      className: 'visually-hidden',
      textContent: `Download ${file}, `,
    });
    b.append(spoken, lodSpan, size);
    b.addEventListener('click', () => {
      if (b.hasAttribute('aria-busy')) return; // this file is on its way
      b.setAttribute('aria-busy', 'true');
      size.textContent = 'compiling…';
      build(recipe(asset.name, lod, asset.file, asset.neural)).then(
        ({ glb, triangles }) => {
          b.removeAttribute('aria-busy');
          size.textContent = `${kib(glb.byteLength)} · ${formatCount(triangles)} tris`;
          save(file, glb);
        },
        (error: unknown) => {
          console.error(`ts23d: ${file} was not built`, error);
          b.removeAttribute('aria-busy');
          size.textContent = 'failed: try again';
        },
      );
    });
    return b;
  });
  root.replaceChildren(...buttons);
}

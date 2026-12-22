// "Use it": how this asset gets into a project, with its own file, clip and pivot names. The build
// command runs the recipe the npm package ships; a model-tier asset needs the repository, because
// the package leaves the committed model outputs out. Engine notes follow docs/guides/game-project.md.

import { highlight } from '../highlight.ts';
import { type Item, PACKAGE, REPO } from '../item.ts';
import type { MediaFacts } from '../media-types.ts';
import { type Html, html } from './html.ts';

/** The commands that build `item` (GLB × 3 LODs, textures, manifest, QA) on a visitor's machine. */
export const buildCommands = (item: Item, neural: boolean): string =>
  neural
    ? [
        `git clone ${REPO}.git && cd ts23d && bun install`,
        `bun run t3d build recipes/${item.file} --out models`,
      ].join('\n')
    : [
        `bun add -d ${PACKAGE}`,
        `bun run t3d build node_modules/${PACKAGE}/recipes/${item.file} --out models`,
      ].join('\n');

/** The clip a snippet plays: what the asset does on its own, not a one-off action. */
const clipOf = (f: MediaFacts): MediaFacts['clips'][number] | null =>
  ['run', 'walk', 'cruise', 'slither', 'idle']
    .map((n) => f.clips.find((c) => c.name === n))
    .find((c) => c !== undefined) ??
  f.clips[0] ??
  null;

/** The pivot a snippet points at: one worth steering (a turret, a door), not a wheel that spins. */
const pivotOf = (f: MediaFacts): string | undefined =>
  (f.pivots.find((p) => p.motion !== 'spin') ?? f.pivots[0])?.name;

export function threeSnippet(item: Item, f: MediaFacts): string {
  const clip = clipOf(f);
  const pivot = pivotOf(f);
  return [
    ...(clip ? [`import { AnimationMixer${clip.loop ? '' : ', LoopOnce'} } from 'three';`] : []),
    `import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';`,
    '',
    `const gltf = await new GLTFLoader().loadAsync('/models/${item.name}_lod0.glb');`,
    'scene.add(gltf.scene);',
    ...(clip
      ? [
          'const mixer = new AnimationMixer(gltf.scene); // each frame: mixer.update(seconds)',
          `mixer.clipAction(gltf.animations.find((a) => a.name === '${clip.name}'))${clip.loop ? '' : '.setLoop(LoopOnce, 1)'}.play();`,
        ]
      : []),
    ...(pivot
      ? [`const pivot = gltf.scene.getObjectByName('${pivot}'); // rotate it yourself`]
      : []),
  ].join('\n');
}

export function godotSnippet(item: Item, f: MediaFacts): string {
  const clip = clipOf(f);
  const pivot = pivotOf(f);
  return [
    `var asset = preload("res://models/${item.name}_lod0.glb").instantiate()`,
    'add_child(asset)',
    ...(clip
      ? [
          'var player: AnimationPlayer = asset.find_child("AnimationPlayer")',
          ...(clip.loop
            ? [`player.get_animation("${clip.name}").loop_mode = Animation.LOOP_LINEAR`]
            : []),
          `player.play("${clip.name}")`,
        ]
      : []),
    ...(pivot ? [`var pivot = asset.find_child("${pivot}") # rotate it yourself`] : []),
  ].join('\n');
}

const code = (text: string, syntax: 'ts' | 'hash', kind = 'snippet'): Html =>
  html`<div class="${kind}" data-copyable><pre tabindex="0"><code>${highlight(text, syntax)}</code></pre></div>`;

const GUIDE = `${REPO}/blob/main/docs/guides/game-project.md#engine-notes`;

export function useHtml(item: Item, f: MediaFacts, neural: boolean): Html {
  const lods = `${item.name}_lod0/1/2.glb`;
  const engines: readonly (readonly [id: string, label: string, body: Html])[] = [
    ['three', 'three.js', code(threeSnippet(item, f), 'ts')],
    ['godot', 'Godot', code(godotSnippet(item, f), 'hash')],
    [
      'unity',
      'Unity',
      html`<ol><li>Package Manager, add by name: <code>com.unity.cloud.gltfast</code>.</li><li>Copy ${lods} into <code>Assets/Models/</code>; each imports as a prefab.</li><li>Put the three into one LOD Group. Clips and pivots keep the names listed above.</li></ol>`,
    ],
    [
      'unreal',
      'Unreal',
      html`<ol><li>Import <code>${item.name}_lod0.glb</code> with Interchange (drag it into the Content Browser).</li><li>Add lod1 and lod2 as LOD slots of the mesh.</li><li>For <code>UCX_</code> collision hulls build with <code>--profile unreal --physics</code>.</li></ol>`,
    ],
  ];
  return html`<div class="use-build"><h3>Build it yourself</h3><p>GLB per LOD, the trim-sheet textures, <code>manifest.json</code> and QA, on your machine. ${
    neural
      ? 'This tier uses model outputs committed in the repository, so build it from a clone.'
      : 'The recipe ships in the npm package; copy it to make your own version.'
  }</p>${code(buildCommands(item, neural), 'hash', 'snippet command')}</div><div class="use-engine"><h3>In your engine</h3><p>A GLB downloaded here is one self-contained file: metres, Y up, colours included. The names below are the downloads’; a build writes <code>models/${item.name}/lod0.glb</code>, <code>lod1.glb</code> and <code>lod2.glb</code>.</p><fieldset class="segmented" data-engines><legend class="visually-hidden">Engine</legend>${engines.map(
    ([id, label], i) =>
      html`<label><input type="radio" name="engine" value="${id}"${i === 0 && html` checked`} /><span>${label}</span></label>`,
  )}</fieldset>${engines.map(([id, , body]) => html`<div class="engine" data-engine="${id}">${body}</div>`)}<p class="section-note"><a href="${GUIDE}" rel="noopener">Engine notes in the docs</a></p></div>`;
}

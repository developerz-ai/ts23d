// One live LOD2 render of an asset as an image URL (thumbnails.ts asks for it, lazily).

import { recipe } from './compile.ts';
import type { Item } from './item.ts';
import { loadBuilt } from './load-built.ts';
import { lookFor } from './look.ts';
import { disposeTree, Stage } from './stage.ts';
import { studioRenderer } from './studio.ts';

const W = 800;
const H = 450;
const renderer = studioRenderer();
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
const stage = new Stage(false);
stage.resize(W, H);

export async function renderCard(item: Item): Promise<string> {
  const { scene, built } = await loadBuilt(recipe(item.name, 2, item.file));
  stage.setLook(lookFor(item.category, built.medium), renderer);
  stage.show(scene, true);
  stage.syncShadow();
  stage.bakeContact(renderer);
  renderer.render(stage.scene, stage.camera);
  const url = renderer.domElement.toDataURL('image/png');
  disposeTree(scene);
  return url;
}

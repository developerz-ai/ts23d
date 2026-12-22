// Compiled bytes → a three.js scene with its clips: the one place GLTFLoader is used. Only the live
// views import it (viewer, home stage, live card renders), so three.js stays out of the first page.

import type { AnimationClip, Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { build } from './compile.ts';
import type { BuildRequest, BuildResult } from './compile-protocol.ts';

export interface Loaded {
  readonly scene: Object3D;
  /** Bind clips by name: `rest` comes first (so viewers open still), `run` plays the motion. */
  readonly animations: readonly AnimationClip[];
  /** The build actually shown (the un-animated one if the animated GLB failed to parse). */
  readonly built: BuildResult;
}

const loader = new GLTFLoader();

function parse(glb: Uint8Array): Promise<Pick<Loaded, 'scene' | 'animations'>> {
  const buffer = glb.slice().buffer;
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', (g) => resolve({ scene: g.scene, animations: g.animations }), reject);
  });
}

/**
 * Compile and load, degrading gracefully: if the animated GLB fails to parse, load the same asset
 * without baked clips rather than show nothing.
 */
export async function loadBuilt(request: BuildRequest): Promise<Loaded> {
  const built = await build(request);
  try {
    return { ...(await parse(built.glb)), built };
  } catch (error) {
    if (request.animations === false) throw error;
    console.warn('ts23d: animated GLB failed to parse; loading it without clips', error);
    const plain = await build({ ...request, animations: false });
    return { ...(await parse(plain.glb)), built: plain };
  }
}

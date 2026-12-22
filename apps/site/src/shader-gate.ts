// Keeps the page responsive while the GPU links shaders. The first frame with new materials would
// block the main thread until every program is linked (seconds for a many-material model on a weak
// GPU). `warm` has them linked in the background instead, and the viewer draws no frame meanwhile:
// the canvas keeps its last picture, or the poster over it.

import type { Camera, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';

/** Without it the driver links while the page waits, whoever asks: warming would only add to it. */
const PARALLEL = 'KHR_parallel_shader_compile';

type Renderer = Pick<WebGLRenderer, 'compileAsync' | 'setRenderTarget'> & {
  readonly extensions: Pick<WebGLRenderer['extensions'], 'has'>;
};

export class ShaderGate {
  private waiting = 0;

  constructor(
    private readonly renderer: Renderer,
    private readonly scene: Scene,
    private readonly camera: Camera,
  ) {}

  /** True while a frame would not stall. */
  get open(): boolean {
    return this.waiting === 0;
  }

  /**
   * Link every shader the scene needs now. `target` is what the next frame is drawn into (null for
   * the canvas): the same material is a different program for each kind of target.
   */
  async warm(target: WebGLRenderTarget | null): Promise<void> {
    if (!this.renderer.extensions.has(PARALLEL)) return;
    this.waiting++;
    try {
      await this.link(target);
    } catch (error) {
      // Only the head start is lost: the next frame links what it draws.
      console.warn('ts23d: the shaders were not linked ahead of the frame', error);
    } finally {
      this.waiting--;
    }
  }

  private link(target: WebGLRenderTarget | null): Promise<unknown> {
    this.renderer.setRenderTarget(target);
    try {
      return this.renderer.compileAsync(this.scene, this.camera);
    } finally {
      this.renderer.setRenderTarget(null);
    }
  }
}

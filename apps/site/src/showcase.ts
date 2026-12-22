// The home page's stage, live: featured assets compiled in the browser (heavy ones at LOD1),
// slowly orbiting in the studio light, one after another. Nothing here loads until the visitor asks
// for it (the button on the stage): before that the page shows the committed beauty render, which
// stays until the first compile lands. A water asset has no floor: the stage turns to deep water and
// the animal swims on the spot while it orbits. A compile that fails moves on to the next asset
// after a pause, until a whole cycle has failed (`retry.ts`); then `onState` hears 'failed'.

import { dmath } from '@developerz.ai/ts23d/core';
import { type AnimationClip, AnimationMixer, type Object3D, Vector3 } from 'three';
import { recipe } from './compile.ts';
import type { Item } from './item.ts';
import { loadBuilt } from './load-built.ts';
import { startLod } from './lod-policy.ts';
import { lookFor } from './look.ts';
import { qualityTier } from './quality.ts';
import { retryAfter } from './retry.ts';
import { inPlace, swimClip } from './scenarios/clips.ts';
import { disposeTree, Stage } from './stage.ts';
import { studioRenderer } from './studio.ts';

const HOLD = 11; // seconds per featured asset

/** What the stage is doing, for the button that controls it. */
export type StageState = 'loading' | 'playing' | 'paused' | 'failed';

export class Showcase {
  private readonly stage = new Stage(false);
  private readonly renderer = studioRenderer(qualityTier());
  private readonly center = new Vector3();
  private distance = 10;
  private angle = 0.75;
  /** Seconds the asset on stage has been moving; a pause does not count. */
  private held = 0;
  private index = -1;
  private last = 0;
  private model: Object3D | null = null;
  private mixer: AnimationMixer | null = null;
  private busy = false;
  /** Compiles failed in a row; while above zero the retry timer, not the frame loop, advances. */
  private failures = 0;
  private paused = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly featured: readonly Item[],
    /** Told each asset as it comes on stage, at the LOD shown. */
    private readonly onShow: (item: Item, lod: number) => void,
    private readonly onState: (state: StageState) => void,
  ) {
    const canvas = this.renderer.domElement;
    canvas.className = 'showcase-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    root.append(canvas);
    new ResizeObserver(() => this.resize()).observe(root);
    this.resize();
    new IntersectionObserver(([e]) => {
      this.renderer.setAnimationLoop(e?.isIntersecting ? (t) => this.tick(t / 1000) : null);
    }).observe(root);
    void this.next();
  }

  /** Stop or resume the orbit, the swimming and the change of asset. */
  toggle(): void {
    this.paused = !this.paused;
    if (this.model) this.onState(this.paused ? 'paused' : 'playing');
  }

  private async next(): Promise<void> {
    if (this.busy || this.featured.length === 0) return;
    this.busy = true;
    const index = (this.index + 1) % this.featured.length;
    const item = this.featured[index];
    try {
      if (!item) return;
      // Heavy assets (sculpts, near-million-triangle cars) orbit at LOD1.
      const lod = startLod({ ...item, triangles: item.media?.triangles ?? [] });
      const { scene, animations, built } = await loadBuilt(recipe(item.name, lod, item.file));
      const water = built.medium === 'water';
      this.root.classList.add('swapping');
      await new Promise((r) => setTimeout(r, this.model ? 450 : 0));
      this.mixer?.stopAllAction();
      if (this.model) disposeTree(this.model);
      this.model = scene;
      this.mixer = water ? this.swimmer(scene, animations) : null;
      this.root.closest('.showcase')?.classList.toggle('underwater', water);
      this.stage.setLook(lookFor(item.category, built.medium), this.renderer);
      this.stage.setFloor(!water);
      const sphereCenter = this.stage.show(scene, true);
      this.center.copy(sphereCenter);
      this.distance = this.stage.camera.position.distanceTo(sphereCenter) * 0.78;
      this.stage.syncShadow();
      if (!water) this.stage.bakeContact(this.renderer);
      this.index = index;
      this.failures = 0;
      this.held = 0;
      this.onShow(item, lod);
      this.onState(this.paused ? 'paused' : 'playing');
      this.root.classList.add('live');
      this.root.classList.remove('swapping');
    } catch (error) {
      console.warn(`ts23d: showcase skipped ${item?.name}`, error);
      this.index = index;
      const wait = retryAfter(++this.failures, this.featured.length);
      // `busy` is cleared below, long before the timer fires.
      if (wait !== null) setTimeout(() => void this.next(), wait);
      else this.onState('failed');
    } finally {
      this.busy = false;
    }
  }

  private swimmer(scene: Object3D, clips: readonly AnimationClip[]): AnimationMixer | null {
    const clip = swimClip(clips);
    if (!clip) return null;
    const mixer = new AnimationMixer(scene);
    mixer.clipAction(inPlace(clip)).play();
    return mixer;
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.root;
    if (!w || !h) return; // hidden behind an asset's page
    this.renderer.setSize(w, h, false);
    this.stage.resize(w, h);
    // On wide screens the copy sits on the left, so shift the subject right.
    if (w > 900) this.stage.camera.setViewOffset(w, h, -w * 0.2, h * 0.02, w, h);
    else this.stage.camera.clearViewOffset();
  }

  private tick(t: number): void {
    const dt = Math.min(t - this.last, 0.1);
    this.last = t;
    if (!this.paused) {
      this.held += dt;
      this.angle += dt * 0.12;
      this.mixer?.update(dt);
    }
    const c = this.stage.camera;
    const elev = 0.38;
    // Narrow screens frame the subject alone, so pull back to keep it whole.
    const d = this.distance * (this.root.clientWidth < 900 ? 1.3 : 1);
    c.position.set(
      this.center.x + dmath.sin(this.angle) * d * dmath.cos(elev),
      this.center.y + d * dmath.sin(elev),
      this.center.z + dmath.cos(this.angle) * d * dmath.cos(elev),
    );
    c.lookAt(this.center);
    const due = this.model && this.failures === 0 && this.held > HOLD;
    if (due && this.featured.length > 1 && !this.paused) void this.next();
    this.renderer.render(this.stage.scene, c);
  }
}

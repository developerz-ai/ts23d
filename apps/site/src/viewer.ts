// The viewer: a compiled asset in one of two modes. Studio (default) is a product shot (category
// look; AO + MSAA on the high tier): orbit, a slow turntable, any baked clip on Play, a skinned
// asset's skeleton. Scene runs a looping scenario on a diorama picked from the named parts; a water
// asset swims with no diorama or floor. Playback rules: autoplay.ts. Heavy assets open at LOD1 with
// a LOD0 button; the worker compiles meanwhile and the page never waits for it or for the GPU.

import { AnimationMixer, Box3, Group, type Object3D, Timer, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { playingOnArrival } from './autoplay.ts';
import { backdrop } from './backdrop.ts';
import { categoryOf } from './categories.ts';
import { type BuildRequest, cancelBuild, isReady, type Lod, recipe } from './compile.ts';
import { LOOKS, type Look, lookFor } from './look.ts';
import { MeasureTools } from './measure-tools.ts';
import { Particles } from './particles.ts';
import type { Post } from './post.ts';
import { FrameBudget, qualityTier, tierPinned } from './quality.ts';
import type { Scenario } from './scenarios/types.ts';
import { ShaderGate } from './shader-gate.ts';
import { Shown } from './shown.ts';
import { disposeTree, Stage } from './stage.ts';
import { anisotropyOf, studioRenderer } from './studio.ts';
import type { Subject } from './subject.ts';
import { bindTextureSets } from './texture-sets.ts';
import { setWireframe, showSheet } from './textures.ts';
import { reducedMotion } from './theme.ts';
import { listenToKeys, nameView } from './viewer-keys.ts';
import { disposeStaged, loadStaged, type Staged } from './viewer-load.ts';
import { Motion, pickable } from './viewer-motion.ts';
import { Outline, renderBuild } from './viewer-panels.ts';
import { Progress, syncLod0 } from './viewer-progress.ts';
import { bindUi, type Mode, showScenario, syncUi, wireUi } from './viewer-ui.ts';
import { CancelledError } from './worker-pool.ts';

export class Viewer {
  readonly stage = new Stage(true);
  private readonly tier = qualityTier();
  private readonly sheetSize = this.tier === 'high' ? 2048 : 1024;
  private readonly renderer = studioRenderer(this.tier);
  private readonly budget = new FrameBudget(() => this.degrade());
  private post: Post | null = null;
  private look: Look = LOOKS.studio;
  private readonly controls: OrbitControls;
  private readonly timer = new Timer();
  private readonly particles = new Particles(7, 2000);
  private readonly ui: ReturnType<typeof bindUi>;
  readonly tools: MeasureTools;
  private readonly progress: Progress;
  private readonly motion: Motion;
  private asset: Subject | null = null;
  private readonly shown = new Shown(); // the asset + tier on screen, not the one asked for
  private pending: BuildRequest | null = null;
  private lod: Lod = 0;
  private mode: Mode = 'studio';
  private model: Object3D | null = null;
  private display: Object3D | null = null;
  private scenario: Scenario | null = null;
  private mixer: AnimationMixer | null = null;
  private readonly outline = new Outline(this.stage.scene);
  private readonly shaders = new ShaderGate(this.renderer, this.stage.scene, this.stage.camera);
  private playing = false;
  private wireframe = false;
  /** Shown with its sheet, as a textured GLB looks: a leaf without it is a white card. */
  private textured = true;
  private time = 0;
  private token = 0;
  /** Told the model's measured size (glTF frame, metres) whenever an asset loads. */
  onSize: ((size: Vector3) => void) | null = null;
  /** Told the shown model (null while compiling), e.g. to anchor positional sounds on its nodes. */
  onModel: ((model: Object3D | null) => void) | null = null;
  /** Told when an asset stands on screen, whoever asked: the page, or a visitor switching its LOD. */
  onShown: ((asset: Subject) => void) | null = null;

  constructor(root: HTMLElement) {
    this.ui = bindUi(root);
    this.progress = new Progress(this.ui.loading, root);
    const pick = (): void => {
      this.playing = true;
      syncUi(this.ui, this.lod, this.mode, this.playing);
    };
    const fit = (box: Box3): void => this.stage.frame(box, this.controls.target);
    this.motion = new Motion(this.ui, this.stage.scene, pick, fit);
    this.ui.lod0.addEventListener('click', () => {
      if (this.asset) void this.show(this.asset, 0, false);
    });
    this.stage.scene.add(this.particles.object);
    this.stage.setLook(this.look, this.renderer);
    this.ui.textures.checked = this.textured;
    if (this.tier === 'high')
      void import('./post.ts').then(({ Post }) => {
        this.post = new Post(this.renderer, this.stage.scene, this.stage.camera);
        this.post.fit(this.stage.contentBox());
        this.resize();
      });
    const canvas = this.renderer.domElement;
    this.ui.viewport.prepend(canvas);
    this.controls = new OrbitControls(this.stage.camera, canvas);
    this.tools = new MeasureTools(root, this.stage, canvas, this.stage.camera);
    this.controls.enableDamping = !reducedMotion();
    this.controls.autoRotateSpeed = 0.6;
    listenToKeys(canvas, this.controls);
    // Any touch of the controls stops the turntable: the user is looking at something.
    this.controls.addEventListener('start', () => {
      this.controls.autoRotate = false;
    });
    new ResizeObserver(() => this.resize()).observe(this.ui.viewport);
    wireUi(this.ui, {
      lod: (lod) => {
        if (this.asset) void this.show(this.asset, lod, false);
      },
      mode: (mode) => {
        this.mode = mode;
        this.playing = mode === 'scene' && !reducedMotion();
        if (this.asset) void this.show(this.asset, this.lod, true);
      },
      play: () => {
        this.playing = !this.playing;
        syncUi(this.ui, this.lod, this.mode, this.playing);
      },
      wireframe: (on) => {
        this.wireframe = on;
        if (this.model) setWireframe(this.model, this.wireframe);
      },
      textures: (on) => {
        this.textured = on;
        void this.applyTextures();
      },
    });
    new IntersectionObserver(([e]) => {
      this.renderer.setAnimationLoop(e?.isIntersecting ? (t) => this.tick(t) : null);
    }).observe(this.ui.viewport);
  }

  /** Stop a compile nobody is waiting for any more (the visitor left the asset page). */
  abandon(): void {
    if (this.pending) cancelBuild(this.pending);
    [this.pending, this.token] = [null, this.token + 1];
    this.progress.stop();
  }

  /** Compile and show `asset`, unless another request comes in between; `onShown` tells when it stands. */
  async show(asset: Subject, lod: Lod = this.lod, reframe = false): Promise<void> {
    const other = asset.name !== this.asset?.name;
    if (other) this.mode = 'studio';
    [this.asset, this.lod] = [asset, lod];
    const ticket = ++this.token;
    const scenic = this.mode === 'scene';
    const request = recipe(asset.name, lod, asset.file, asset.neural);
    if (this.pending && other) cancelBuild(this.pending);
    this.pending = request;
    const ready = await isReady(request);
    if (ticket !== this.token) return;
    syncLod0(this.ui.lod0, asset, lod, true);
    syncUi(this.ui, lod, this.mode, this.playing);
    this.ui.status.textContent = this.progress.load(asset, lod, ready);
    let staged: Staged;
    try {
      staged = await loadStaged(asset, request, scenic, () =>
        ticket === this.token && this.textured ? this.sheetSize : null,
      );
    } catch (error) {
      // A visible message, not a rethrow: every caller fires and forgets.
      if (ticket === this.token && !(error instanceof CancelledError))
        this.ui.status.textContent = this.progress.fail(asset.name, error);
      return;
    }
    if (ticket !== this.token) {
      disposeStaged(staged);
      return;
    }
    this.pending = null;
    const fresh = this.shown.arrive(asset);
    const frame = reframe || fresh;
    const { loaded, clip, hooks, def, base } = staged;
    this.progress.stop();
    this.teardown();
    this.look = lookFor(categoryOf(asset.kind, asset.tags, asset.name), loaded.built.medium);
    const water = this.look === LOOKS.water;
    this.stage.setLook(this.look, this.renderer);
    this.stage.scene.background = backdrop(this.look);
    this.model = loaded.scene;
    const carrier = new Group().add(loaded.scene);
    this.display = base ? new Group().add(base.scene, carrier) : carrier;
    const floor = !base && !water;
    this.stage.setFloor(floor);
    this.stage.showGrid(Boolean(base));
    if (this.model) setWireframe(this.model, this.wireframe);
    const sets = bindTextureSets(loaded.scene, anisotropyOf(this.renderer));
    const dressed = this.applyTextures(staged);
    const center = this.stage.show(this.display, frame || scenic);
    if (floor) this.stage.bakeContact(this.renderer, [this.particles.object]);
    this.tools.attach(scenic ? null : loaded.scene, asset.name);
    this.post?.fit(this.stage.contentBox());
    const clips = scenic ? [] : pickable(loaded.animations);
    this.mixer = loaded.animations.length ? new AnimationMixer(loaded.scene) : null;
    if (scenic) {
      this.scenario = def.create({
        hooks,
        carrier,
        scene: this.stage.scene,
        camera: this.stage.camera,
        stage: this.stage,
        particles: this.particles,
        mixer: this.mixer,
        clip,
        reducedMotion: reducedMotion(),
      });
      showScenario(this.ui, def.title, def.describe(hooks));
    } else {
      this.motion.bind(loaded.scene, this.mixer, clips);
      if (frame) {
        this.controls.target.copy(center);
        this.controls.autoRotate = !reducedMotion();
      }
    }
    this.controls.enabled = !scenic;
    this.time = 0;
    const scenario = this.scenario;
    const emitters = this.particles.attach(loaded.scene, (e) =>
      (e.when ?? 'always') === 'moving' ? (scenario ? scenario.moving() : 1) : 1,
    );
    const { mode, playing } = this;
    const swims = water && this.motion.has;
    this.playing = playingOnArrival({ fresh, mode, playing, swims, reduced: reducedMotion() });
    if (fresh) this.onSize?.(new Box3().setFromObject(loaded.scene).getSize(new Vector3()));
    this.onModel?.(scenic ? null : loaded.scene);
    syncUi(this.ui, lod, this.mode, this.playing);
    syncLod0(this.ui.lod0, asset, lod, false);
    this.ui.play.disabled = this.mode === 'studio' && !this.motion.has;
    nameView(this.renderer.domElement, `3D view of ${asset.name}, LOD ${lod}`, !scenic);
    renderBuild(this.ui, loaded.built, emitters.length, sets, (name) =>
      this.outline.show(this.model, name),
    );
    this.ui.status.textContent = `Showing ${asset.name} at LOD ${lod}.`;
    await (staged.settled ? dressed : this.shaders.warm(this.post?.target ?? null));
    if (ticket === this.token) this.onShown?.(asset);
  }

  private teardown(): void {
    this.outline.show(null, null);
    this.scenario?.dispose();
    this.scenario = null;
    this.motion.clear();
    this.mixer?.stopAllAction();
    this.mixer = null;
    if (this.model) this.particles.detach(this.model);
    if (this.display) disposeTree(this.display);
    this.stage.relight();
  }

  private async applyTextures(came?: Pick<Staged, 'sheet' | 'settled'>): Promise<void> {
    const model = this.model;
    const wanted = (): boolean => this.textured && this.model === model;
    await showSheet(model, this.sheetSize, this.renderer, wanted, this.ui, came);
    await this.shaders.warm(this.post?.target ?? null);
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.ui.viewport;
    // Hidden (the visitor went back to the gallery): a zero-sized target is a WebGL error a frame.
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w, h, this.renderer.getPixelRatio());
    this.stage.resize(w, h);
  }

  /** Too slow for the high tier: drop the post chain and render at a lower pixel ratio. */
  private degrade(): void {
    if (tierPinned()) return;
    this.post?.dispose();
    this.post = null;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    this.resize();
  }

  private tick(time: number): void {
    this.timer.update(time);
    const dt = Math.min(this.timer.getDelta(), 0.1);
    const step = this.playing ? dt : 0;
    if (this.scenario) {
      this.time = (this.time + step) % this.scenario.duration;
      this.scenario.update(this.time, step);
    } else {
      this.motion.advance(step);
      this.controls.update(dt);
    }
    // Paused means still: no smoke drifting over a product shot until Play.
    this.particles.update(step);
    this.outline.update();
    this.tools.update();
    this.stage.syncShadow(this.model);
    // Scenarios may clear the sky they painted; fall back to the look's backdrop.
    this.stage.scene.background ??= backdrop(this.look);
    if (!this.shaders.open) return;
    this.budget.tick(dt);
    if (this.post) this.post.render();
    else this.renderer.render(this.stage.scene, this.stage.camera);
  }
}

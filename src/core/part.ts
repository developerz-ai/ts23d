// The part vocabulary: LOD, motion, emitters, sockets, surfaces and the Part record itself —
// what a recipe can say about one named node.

import type { Mesh } from './mesh.ts';
import type { Motion } from './motion.ts';
import type { PartPhysics } from './physics.ts';
import type { TextureSet } from './texture-set.ts';
import type { Vec3 } from './vec.ts';

/** 0 = hero detail, 1 = mid, 2 = far. A recipe reads it and drops detail; it never decimates. */
export type Lod = 0 | 1 | 2;

/** A CAD part's evidence for one LOD (plan 101 CAD tier): the request's chord tolerance and the
 *  kernel's measured deviation, read by the `cad` QA gate. */
export interface CadEvidence {
  readonly lod: Lod;
  /** Declared chord tolerance at this LOD, metres. */
  readonly chord: number;
  /** Largest distance from this LOD's tessellation to the exact solid, metres (kernel-measured). */
  readonly deviation: number;
  /** The `cad` job key (cache entry), for messages. */
  readonly key?: string;
}

export type {
  Crank,
  Motion,
  Orbit,
  Piston,
  Slide,
  Spin,
  Sway,
  Tread,
} from './motion.ts';

/**
 * A particle source the engine spawns at runtime: exhaust smoke, loco steam, track dust, muzzle
 * flash, chimney smoke, fire. Exported as an empty named node carrying `extras.ts23d.emitter`,
 * so it moves with its parent (a turret, a stack) and any engine can bind its own system to it.
 */
export interface Emitter {
  readonly kind: 'smoke' | 'steam' | 'dust' | 'muzzle' | 'fire' | 'sparks';
  /** Emission direction in the parent's space; default up (+Z). */
  readonly dir?: Vec3;
  /** Particles per second at full intensity. */
  readonly rate: number;
  /** Seconds a particle lives. */
  readonly life: number;
  /** Start and end size in metres. */
  readonly size: readonly [number, number];
  /** Linear sRGB start colour; engines fade to transparent. */
  readonly color?: Vec3;
  /** Initial speed along `dir`, m/s. */
  readonly speed?: number;
  /** Cone the particles spread into round `dir`, degrees. */
  readonly spreadDeg?: number;
  /** 'always' (chimney), 'moving' (track dust), 'event' (muzzle — fired by game code). */
  readonly when?: 'always' | 'moving' | 'event';
}

/**
 * A named attachment point game code binds to: a seat, a weapon mount, a camera, a sound source,
 * a hardpoint, a spawn or interaction point. An empty node with `extras.ts23d.socket`.
 */
export interface Socket {
  readonly kind: 'seat' | 'mount' | 'camera' | 'audio' | 'attach' | 'spawn' | 'interact' | 'light';
  /** Facing direction in the parent's space; default +X (forward). */
  readonly dir?: Vec3;
  /** Free-form, engine-facing: `{ clip: 'engine_idle' }`, `{ caliber: 88 }`, `{ fov: 60 }`. */
  readonly data?: Readonly<Record<string, string | number | boolean>>;
}

export interface SocketOptions extends Socket {
  /** Position in the parent's space, metres; default its pivot. */
  readonly at?: Vec3;
  /** Part it rides on (already added); default the asset's root. */
  readonly parent?: string;
}

export interface ParticleEmitterOptions extends Emitter {
  /** Position in the parent's space, metres; default its pivot. */
  readonly at?: Vec3;
  /** Part it rides on (already added); default the asset's root. */
  readonly parent?: string;
}

/**
 * A rendered sound (the /audio module makes them: `sound.impact`, `sound.engine`, …). Plain data
 * so it survives structured clone; `name` becomes `<name>.wav` beside the GLB.
 */
export interface SoundClip {
  readonly name: string;
  readonly sampleRate: number;
  readonly channels: 1 | 2;
  /** Interleaved samples in −1..1. */
  readonly samples: Float32Array;
  /** Rendered to loop seamlessly (last sample flows into the first). */
  readonly loop: boolean;
}

/**
 * A positional sound source (KHR_audio_emitter): an engine idle on its block, a bell on its yoke.
 * Exported as an empty named node that moves with its parent.
 */
export interface SoundEmitter {
  readonly kind: 'sound';
  readonly clip: SoundClip;
  /** Default: the clip's own `loop`. */
  readonly loop?: boolean;
  /** Linear gain, default 1. */
  readonly gain?: number;
  /** 'always' (autoplay: engine idle), 'moving', 'event' (default: game code plays it). */
  readonly when?: 'always' | 'moving' | 'event';
  /** Distance up to which it plays at full volume, metres; default 1. */
  readonly refDistance?: number;
  /** Distance beyond which it is silent, metres; 0 = none. */
  readonly maxDistance?: number;
}

export interface SoundEmitterOptions extends SoundEmitter {
  /** Position in the parent's space, metres; default its pivot. */
  readonly at?: Vec3;
  /** Part it rides on (already added); default the asset's root. */
  readonly parent?: string;
}

/** `ctx.emitter` options: a particle source, or `kind: 'sound'` for a positional sound. */
export type EmitterOptions = ParticleEmitterOptions | SoundEmitterOptions;

/** A moving part's sound: plays while its motion clip plays (a door creak on its sway). */
export interface PartSound {
  readonly onMotion: SoundClip;
  readonly gain?: number;
}

/**
 * How a part's surface renders. Everything stays on ONE shared texture set (parts with their own
 * `textures` aside, ADR 016); the GLB carries one material per surface in use, so batching holds:
 *   opaque — the default trim-sheet material
 *   cutout — alpha-tested, double-sided: leaves, fences, grilles, ash
 *   glass — clear: transmission + IOR 1.5 + thin volume (windows, bottles, lamp lenses)
 *   translucent — tinted, partly see-through: plastic bottles, paper, smoke-stained glass
 *   ice — IOR 1.31, frosted, blue absorption · liquid — water: IOR 1.33, clear, faint cyan depth
 *   jelly — soft, IOR 1.35, rough-ish transmission (gummies, slime, gel)
 * See-through surfaces take `defineAsset({ optics })` overrides (ior, thickness, attenuation).
 * Tint comes from vertex colour, as everywhere else.
 */
export type Surface = 'opaque' | 'cutout' | 'glass' | 'translucent' | 'ice' | 'liquid' | 'jelly';

/**
 * How a part is meant to join what holds it — QA `connections` judges each kind differently:
 *   grown  — grows out of its parent (horn, claw, tooth, ear, wing root): root buried, seam blended
 *   welded — fused over a face (default): a real contact patch, not a point or an edge
 *   bolted — fastened over a face (as welded; read by people and engines)
 *   rest   — sits on it (wheel on rail, ball on floor): a point or line contact is fine
 *   hinge  — pinned along an axis: a line contact is fine
 *   socket — seated in a hollow (eyeball in its orbit, ball joint): mostly enclosed by `to`
 *   free   — meant to be loose (debris, a dropped tool): skipped; `why` required
 * Defaults: `grown` for appendage names (horn, spine, spike, claw, tooth or teeth, tusk, fang,
 * ear, wing, tail, finger — as a name segment) and `socket` for eye / eyeball on `character` and
 * `creature` kinds; `rest` for running gear (wheel, track, roller, axle…) and cutout cards;
 * `welded` everywhere else.
 */
export type ConnectAs = 'grown' | 'welded' | 'bolted' | 'rest' | 'hinge' | 'socket' | 'free';

export interface Connect {
  readonly as: ConnectAs;
  /** Part it joins (name; `ctx.use` prefixes it). Default: the part it touches most. */
  readonly to?: string;
  /** Why — required for `free`. */
  readonly why?: string;
}

/** Options of `ctx.part` and `ctx.group`; all optional. */
export interface PartOptions extends PartPhysics {
  /** Pivot in the parent's space, metres (default [0, 0, 0]); the mesh is modelled round it. */
  readonly at?: Vec3;
  /** Name of a part or group already added; default the asset's root. */
  readonly parent?: string;
  /** Rotation about local Z, radians. A part that also moves goes inside a yawed group. */
  readonly yaw?: number;
  /**
   * How it moves in the baked `run` clip, about its own pivot:
   * `{ kind: 'spin', axis: [0, 1, 0], rps: 2 }`, `{ kind: 'sway', axis, degrees: 80, hz: 0.5 }`.
   */
  readonly motion?: Motion;
  /**
   * Parts this moving part may legitimately pass through (an axle in its bearing), by whole name.
   * QA `clashes`.
   */
  readonly clearOf?: readonly string[];
  /** Default 'opaque'. See-through ones take `defineAsset({ optics })`. */
  readonly surface?: Surface;
  /**
   * Paint slot this part's colour belongs to (`paint: 'body'`): a slot declared in
   * `defineAsset({ paint })` that `variants` can repaint. Opaque parts only.
   */
  readonly paint?: string;
  /**
   * A named `defineAsset({ finishes })` entry: sheen, anisotropy, iridescence, clearcoat,
   * specular (KHR_materials_*). Opaque, unpainted parts only; one material per finish.
   */
  readonly finish?: string;
  /** How this part joins its neighbour (QA `connections`); default from kind and name. */
  readonly connect?: Connect;
  /** Sound played with this part's `motion` (KHR_audio_emitter on its node). */
  readonly sound?: PartSound;
  /**
   * The part's own texture set on every LOD (ADR 016), for model-built organic parts: its
   * `mesh.uvs` address the set (0..1, V down), vertex colour multiplies the albedo (white =
   * unchanged). Opaque or cutout only, no `paint` / `finish`; needs `budget.textureSets`.
   */
  readonly textures?: TextureSet;
  /** Set by `cadPart`: this LOD came from a CAD solid; the `cad` gate checks it. */
  readonly cad?: CadEvidence;
}

/**
 * How a joint is judged by QA `joints`:
 *   flush  — two segments meet end to end (forearm → wrist → hand, neck → head): the sections
 *            either side of the plane match in size and centre
 *   socket — `from` plugs into `to` (a peg in its hole, a blade in its scabbard): `from` fits
 *            inside `to`'s section and fills it to within tolerance
 *   grip   — `from` (a hand) closes around `to` (a handle): the handle's diameter matches the
 *            fist's opening
 */
export type JointKind = 'flush' | 'socket' | 'grip';

/**
 * A declared connection between two parts: where `from` meets `to`. `at` and `axis` are in the
 * asset's frame (the root's space); `axis` points from `from` towards `to` (for a grip: along the
 * handle). Part selectors are names or prefixes, as in `real.measures` ('hand' covers 'hand_palm').
 */
export interface Joint {
  readonly name: string;
  readonly from: string;
  readonly to: string;
  readonly at: Vec3;
  readonly axis: Vec3;
  /** Allowed relative size difference across the joint; default 0.2, at most 0.5. */
  readonly tolerance?: number;
  /** Required when `tolerance` is above the 0.2 default: why the fit may be that loose. */
  readonly why?: string;
  /** Default 'flush'. */
  readonly kind?: JointKind;
}

export type JointOptions = Omit<Joint, 'name'>;

export interface UseOptions {
  /** Prefix for every instanced part: `house_3` → `house_3_roof`, `house_3_door_0`. */
  readonly prefix: string;
  /** Where the child's origin goes in the parent's space, metres; default [0, 0, 0]. */
  readonly at?: Vec3;
  /** Rotation about Z, radians. There is no scale: give the child a size parameter. */
  readonly yaw?: number;
  /** Part of this asset it rides on (already added); default the asset's root. */
  readonly parent?: string;
  /** Per-instance seed, so ten copies of one recipe are ten variants. */
  readonly seed?: number;
}

export interface Part extends PartPhysics {
  readonly name: string;
  readonly mesh: Mesh | null;
  readonly at: Vec3;
  readonly parent: string | null;
  readonly yaw: number;
  readonly motion: Motion | null;
  readonly clearOf?: readonly string[];
  readonly emitter?: Emitter;
  /** A `ctx.emitter(…, { kind: 'sound' })` node. */
  readonly audio?: SoundEmitter;
  readonly sound?: PartSound;
  readonly socket?: Socket;
  readonly surface?: Surface;
  readonly paint?: string;
  readonly finish?: string;
  readonly connect?: Connect;
  /** Own texture set (ADR 016); absent = the shared trim sheet. */
  readonly textures?: TextureSet;
  /** CAD evidence for this LOD (the `cad` gate); absent = not built from a CAD solid. */
  readonly cad?: CadEvidence;
  /**
   * Set by the finish and the hero bake on the LOD0 parts they unwrap: `mesh.uvs` address that
   * layer's own atlas (export/finish-glb.ts), not the trim sheet, so nothing reads them as strips.
   */
  readonly atlas?: 'finish' | 'hero';
  /**
   * Credits of the image strips an `atlas` part sampled before it was unwrapped: the hero bake
   * paints their pixels into its albedo, so the export still credits them (D535).
   */
  readonly atlasCredits?: readonly string[];
}

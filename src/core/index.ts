// Public API of @ts23d/core: errors, RNG, vector math, the mesh IR and the asset DSL root.

export {
  type Asset,
  type AssetDefinition,
  BUDGETS,
  type Budget,
  type BuildContext,
  bareVertices,
  type CadEvidence,
  type Check,
  type CheckFinding,
  type CompiledAsset,
  type CompileOptions,
  type Connect,
  type ConnectAs,
  type Crank,
  checkFinishedParts,
  checkTolerance,
  compile,
  defineAsset,
  type Emitter,
  type EmitterOptions,
  type Finish,
  type Finishes,
  finishesOf,
  hueSat,
  type IntendedCrease,
  type IntendedGap,
  isAsset,
  isBare,
  type Joint,
  type JointKind,
  type JointOptions,
  type Lod,
  linearToHex,
  type Measure,
  type Motion,
  OPTICS,
  type Optics,
  type Orbit,
  opticsOf,
  type PaintColor,
  type PaintFinish,
  type PaintSet,
  type PaintSlots,
  type PaintVariants,
  type Part,
  type ParticleEmitterOptions,
  type PartOptions,
  type PartSound,
  type Piston,
  type RealDimensions,
  type ResolvedFinish,
  type ResolvedOptics,
  type ResolvedSurfaceOptics,
  ROOT_PART,
  resolveFinish,
  type Slide,
  type Socket,
  type SocketOptions,
  type SoundClip,
  type SoundEmitter,
  type SoundEmitterOptions,
  type Spin,
  type Surface,
  type SurfaceOptics,
  type Sway,
  settleWear,
  splitWear,
  srgbToLinear,
  TOLERANCE,
  TRANSMISSIVE,
  type TransmissiveSurface,
  type Tread,
  tone,
  type UseOptions,
  WEAR_HUE,
  WEAR_MIN_SATURATION,
  type WeatherCoverage,
} from './asset.ts';
export {
  type BackMap,
  type BackPart,
  type BackView,
  backMap,
  backViews,
  type Eye,
  SHEET_EYES,
} from './backs.ts';
export { BACKS_FIX, BACKS_LIMIT, type BackFault, backFaults } from './backs-fault.ts';
export * from './clip.ts';
export * from './define-part.ts';
export * as dmath from './dmath.ts';
export {
  type ErrorCode,
  type ErrorDetails,
  isTs23dError,
  notImplemented,
  Ts23dError,
} from './errors.ts';
export { defineFamily, type Family, type FamilyDefinition, type Variant } from './family.ts';
export { formatCount } from './format-count.ts';
export { HERO_RANGE, type HeroView, heroViewFault } from './hero-view.ts';
export { type JointFit, type JointIssue, jointFit } from './joint-fit.ts';
export {
  GLTF_ROUNDING,
  gltfText,
  MANIFEST_ROUNDING,
  type Rounding,
  roundJson,
  roundNumber,
} from './json-round.ts';
export * from './limb-pairs.ts';
export * from './limit-tolerance.ts';
export {
  type MappedMaterial,
  type MaterialUse,
  mappedOf,
  materialOnRow,
  materialsInUse,
  noteMaterial,
  trackMaterials,
  withMapped,
} from './material-use.ts';
export {
  type Bounds,
  boundsOf,
  checkMeshAttributes,
  type Mesh,
  MeshBuilder,
  type Morph,
  merge,
  SKIN_INFLUENCES,
  translate,
  triangleCount,
  type Vertex,
} from './mesh.ts';
export {
  type BakedMotion,
  cyclesOf,
  LOOP_SECONDS,
  motionPaths,
  motionPose,
  type Pose,
  rateOf,
} from './motion-pose.ts';
export {
  clearNeuralSources,
  type NeuralCtxAsk,
  type NeuralReader,
  type NeuralSource,
  neuralReader,
  neuralSourcesAt,
  provideNeuralSource,
} from './neural-ctx.ts';
export * from './neural-task.ts';
export type { AssetPhysics, BodyKind, ColliderKind, PartPhysics, RealMass } from './physics.ts';
export { encodePng } from './png.ts';
export { orient2d, orient3d } from './predicates.ts';
export { checkSeed, createRng, forkSeed, type Rng } from './rng.ts';
export {
  innerRadius,
  type Plane,
  picks,
  planeAxes,
  type Section,
  section,
  wrap,
} from './section.ts';
export * from './skeleton.ts';
export * from './style.ts';
export { closestName, didYouMean, nameList } from './suggest.ts';
export {
  checkTextureSet,
  type PngHeader,
  pngHeader,
  sameTextureSet,
  TEXTURE_DEFAULTS,
  TEXTURE_MAPS,
  TEXTURE_SIZES,
  type TextureBudget,
  type TextureMap,
  type TextureSet,
  type TextureSize,
  textureKey,
  textureSetsOf,
} from './texture-set.ts';
export { type Affine, affine, applyAffine, frame, type Placement, place } from './transform.ts';
export {
  checkTune,
  savedValues,
  type TunedValues,
  type TuneObjective,
  type TuneParam,
  type TuneSpec,
  type TuneView,
  tunedReader,
} from './tune.ts';
export {
  add,
  cross,
  dot,
  length,
  normalize,
  type Quat,
  quatFromAxisAngle,
  quatRotate,
  scale,
  sub,
  type Vec2,
  type Vec3,
} from './vec.ts';
export {
  rotateZ,
  toWorld,
  type WorldTransform,
  worldMesh,
  worldMeshes,
  worldTransforms,
} from './world.ts';

// The rules a definition declares about its parts and surroundings (glow, gaps, LOD coverage,
// physics, art, provenance), checked at defineAsset. The exporter and the gates read them much
// later, some only under a flag, so a misspelt key there would never be heard of.

import type { AssetDefinition, Glow } from './definition.ts';
import { Ts23dError } from './errors.ts';
import type { IntendedGap } from './intended.ts';
import type { AssetPhysics, BodyKind } from './physics.ts';
import { checkKeys, checkWord, type Keys } from './suggest.ts';
import { checkPoint, show } from './units-check.ts';

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });
};

const isNames = (v: unknown): v is readonly string[] =>
  Array.isArray(v) && v.length > 0 && v.every((n) => typeof n === 'string' && n !== '');

const GLOW: Keys<Glow> = { parts: true, color: true, strength: true };

function checkGlow(where: string, g: Glow): void {
  if (typeof g !== 'object' || g === null || !isNames(g.parts))
    invalid(
      `${where} is ${show(g)}, without a list of parts`,
      "write glow: [{ parts: ['headlamp_*'], color: hex('#ffd9a0'), strength: 4 }]",
    );
  checkKeys(where, g, GLOW, {
    colour: 'color',
    intensity: 'strength',
    emissive: 'strength',
    part: 'parts',
  });
  if (typeof g.color === 'string')
    invalid(`${where} color is '${g.color}', not linear RGB`, `write hex('${g.color}')`);
  if (g.color !== undefined) {
    const c = checkPoint(`${where} color`, g.color, "hex('#ffd9a0'), linear RGB 0..1");
    if (c.some((v) => v < 0 || v > 1))
      invalid(
        `${where} color is ${show(c)}, outside 0..1`,
        "use hex('#ffd9a0') for the hue and `strength` for the brightness",
      );
  }
  if (g.strength !== undefined && !(Number.isFinite(g.strength) && g.strength >= 0))
    invalid(
      `${where} strength is ${show(g.strength)}`,
      'give a brightness multiplier ≥ 0 (default 4)',
    );
}

const GAP: Keys<IntendedGap> = { parts: true, why: true };

function checkGap(where: string, g: IntendedGap): void {
  const eg = "gaps: [{ parts: ['door', 'door_frame'], why: 'running clearance' }]";
  if (typeof g !== 'object' || g === null || !isNames(g.parts) || g.parts.length > 2)
    invalid(`${where} is ${show(g)}, not one or two parts and a why`, `write ${eg}`);
  checkKeys(where, g, GAP, { reason: 'why', part: 'parts' });
  if (typeof g.why !== 'string' || !g.why.trim())
    invalid(`${where} has no why`, `say what the opening is for: ${eg}`);
}

const PHYSICS: Keys<AssetPhysics> = { body: true, mass: true, density: true, shell: true };
const BODIES: Readonly<Record<BodyKind, true>> = { static: true, dynamic: true, kinematic: true };

/** A mass (kg), density (kg/m³) or wall thickness (m), as every physics option takes it. */
export function checkPhysical(where: string, v: unknown): void {
  if (v !== undefined && !(typeof v === 'number' && Number.isFinite(v) && v > 0))
    throw new Ts23dError('T3D_PHYSICS_INVALID', {
      cause: `${where} is ${show(v)}`,
      fix: 'mass (kg), density (kg/m³) and shell (m) are numbers > 0; omit them for defaults',
    });
}

/** A wall thickness; a metre or more is a millimetre number (3 for 3 mm sheet). */
export function checkShell(where: string, v: number | undefined): void {
  checkPhysical(where, v);
  if (v !== undefined && v >= 1)
    throw new Ts23dError('T3D_PHYSICS_INVALID', {
      cause: `${where} is ${v}, a wall ${v} m thick`,
      fix: `shell is in metres: ${v} mm is ${v / 1000}; for walls really that thick, model their inner face and leave shell out`,
    });
}

function checkPhysicsIntent(where: string, p: AssetPhysics): void {
  checkKeys(where, p, PHYSICS, { weight: 'mass', thickness: 'shell', type: 'body', kind: 'body' });
  if (p.body !== undefined) checkWord(`${where}.body`, p.body, BODIES);
  checkPhysical(`${where}.mass`, p.mass);
  checkShell(`${where}.shell`, p.shell);
  if (p.density === undefined) return;
  if (typeof p.density !== 'object' || p.density === null)
    invalid(
      `${where}.density is ${show(p.density)}, not one per material`,
      "key it by trim-sheet strip: density: { plain: 7850 }; for one part use ctx.part's density",
    );
  for (const [strip, v] of Object.entries(p.density)) checkPhysical(`${where}.density.${strip}`, v);
}

type Art = NonNullable<AssetDefinition['art']>;
const ART: Keys<Art> = { focal: true, shape: true, grounded: true, restShare: true };
const SHAPES: Readonly<Record<NonNullable<Art['shape']>, true>> = {
  aggressive: true,
  friendly: true,
  stable: true,
};

/** Everything `def` declares beside its geometry. `defineAsset` has checked the lists are lists. */
export function checkDeclared(name: string, def: AssetDefinition): void {
  for (const k of ['description', 'license', 'copyright'] as const)
    if (def[k] !== undefined && typeof def[k] !== 'string')
      invalid(`'${name}' ${k} is ${show(def[k])}, not text`, `write ${k}: '…'`);
  for (const k of ['sources', 'tags', 'creators'] as const)
    if (def[k]?.length && !isNames(def[k]))
      invalid(`'${name}' ${k} has an entry that is not text`, `write ${k}: ['…', '…']`);
  def.glow?.forEach((g, i) => {
    checkGlow(`'${name}' glow[${i}]`, g);
  });
  def.gaps?.forEach((g, i) => {
    checkGap(`'${name}' gaps[${i}]`, g);
  });
  const c: unknown = def.lodCoverage;
  if (c !== undefined) {
    const [a, b, cull] = Array.isArray(c) ? c : [];
    if (!(Array.isArray(c) && c.length === 3 && a < 1 && a > b && b > cull && cull >= 0))
      invalid(
        `'${name}' lodCoverage ${show(c)} is not three falling fractions`,
        'give [LOD0→LOD1, LOD1→LOD2, cull] as fractions of the screen height, e.g. [0.5, 0.2, 0.01]; 0 = never cull',
      );
  }
  if (def.physics !== undefined) checkPhysicsIntent(`'${name}' physics`, def.physics);
  if (def.art !== undefined) {
    checkKeys(`'${name}' art`, def.art, ART, { focus: 'focal' });
    if (def.art.shape !== undefined) checkWord(`'${name}' art.shape`, def.art.shape, SHAPES);
  }
}

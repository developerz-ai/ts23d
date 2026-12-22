// Saltmarch wear: the dirt every faction asset shares, and `wearOf` / `teamWearOf`, which turn a short
// preset (unit, vehicle, masonry, team paint) into measured `weather()` effects.

import { hex, type Vec3, type WeatheringOptions } from '@developerz.ai/ts23d';

/** Dust of the salt flats: pale, a touch warm. Mud: grey-brown brine silt. Soot: near black. */
export const DUST: Vec3 = hex('#b9ae95');
export const MUD: Vec3 = hex('#4a3f31');
export const GRIME: Vec3 = hex('#3a3630');
export const MOSS: Vec3 = hex('#4c5a2a');

/** Soot from an exhaust or a fire, streaking down from the `fasteners` spots it starts at. */
export const SOOT_STAIN = {
  where: 'fasteners | below-fasteners',
  amount: 0.5,
  color: hex('#1d1b19'),
  strength: 0.8,
  streaks: true,
  streakLength: 0.6,
} as const;

/** Measured wear presets (weather(): exact % of the eligible area, gated by QA `weather`). */
export function wearOf(
  kind: 'unit' | 'cloth' | 'vehicle' | 'masonry',
  name: string,
  seed: number,
  /** Mud from the ground (off for parts riding high in their own space: a turret, a gun). */
  mud = true,
): WeatheringOptions {
  // Cloth, straps and handles do not chip: dust settles, mud climbs.
  if (kind === 'cloth')
    return {
      name,
      seed,
      age: 0.5,
      resolution: [0.16, 0, 0],
      groundBand: 0.45,
      effects: {
        dust: { where: 'up-facing', amount: 0.3, color: DUST, strength: 0.5 },
        mud: { where: 'ground-near', amount: 0.55, color: MUD, strength: 0.55 },
      },
    };
  if (kind === 'unit')
    return {
      name,
      seed,
      age: 0.5,
      resolution: [0.16, 0, 0],
      groundBand: 0.3,
      under: hex('#6b6458'),
      effects: {
        chips: { where: 'convex-edges', amount: 0.14, strength: 0.8 },
        dust: { where: 'up-facing', amount: 0.3, color: DUST, strength: 0.6 },
        mud: { where: 'ground-near', amount: 0.5, color: MUD, strength: 0.7 },
      },
    };
  if (kind === 'vehicle')
    return {
      name,
      seed,
      age: 0.6,
      resolution: [0.22, 0.6, 0],
      groundBand: 0.9,
      effects: {
        chips: { where: 'convex-edges', amount: 0.13, strength: 0.75 },
        dust: { where: 'up-facing', amount: 0.3, color: DUST, strength: 0.5 },
        ...(mud ? { mud: { where: 'ground-near', amount: 0.5, color: MUD, strength: 0.7 } } : {}),
      },
    };
  return {
    name,
    seed,
    age: 0.7,
    resolution: [0.5, 1.2, 0],
    groundBand: 1.1,
    under: hex('#8f8672'),
    effects: {
      chips: { where: 'convex-edges', amount: 0.1, strength: 0.5 },
      moss: { where: 'ground-near & !down-facing', amount: 0.35, color: MOSS, strength: 0.8 },
      dust: { where: 'up-facing', amount: 0.25, color: DUST, strength: 0.4 },
    },
  };
}

/** Bare steel (or the shell under a hat's paint) where team paint is chipped off. */
export const TEAM_UNDER: Vec3 = [0.2, 0.2, 0.21];
/** Salt dust lying on team paint: a value under `DUST`, so it reads on red and on white. */
export const TEAM_DUST: Vec3 = [0.42, 0.37, 0.28];

/**
 * The one wear vocabulary for team-painted parts across the faction (a `painted: true` group in
 * `Kit.commit`, asset on `TEAM_PAINT_WORN`): chips to dark bare steel on the convex edges, a
 * little salt dust on what faces up, optional fine scratches. Bare vertices keep their colour in
 * every livery; the chip's border is cut inside the triangles (core paint-wear), so `resolution`
 * sets how much of the mask is sampled, not a lattice the chips follow. `read: 'hero'` (default)
 * sizes the patches for a hero framing of a vehicle or building; a small part (a hat) takes
 * 'close' so its chips stay scuffs, not blotches. Pick team parts at LOD0/1 only: far, they stay
 * whole colour blocks (the RTS camera's team read).
 */
export function teamWearOf(
  name: string,
  seed: number,
  resolution: readonly [number, number, number],
  o: {
    readonly chips?: number;
    readonly dust?: number;
    readonly scratches?: number;
    readonly read?: 'hero' | 'close';
  } = {},
): WeatheringOptions {
  const dust = o.dust ?? 0.1;
  const scratches = o.scratches ?? 0;
  return {
    name,
    seed,
    age: 0.8,
    read: o.read ?? 'hero',
    resolution,
    tessellation: 'exact',
    under: TEAM_UNDER,
    effects: {
      chips: { where: 'convex-edges', amount: o.chips ?? 0.3, strength: 1 },
      ...(dust > 0
        ? { dust: { where: 'up-facing', amount: dust, color: TEAM_DUST, strength: 0.85 } }
        : {}),
      ...(scratches > 0
        ? { scratches: { where: 'up-facing | side-facing', amount: scratches, strength: 1 } }
        : {}),
    },
  };
}

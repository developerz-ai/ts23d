// Turned profiles of the hydrant, in inches as read off the maker's elevation: [radius, height or
// reach along the outlet, last LOD that keeps the ring]. Numbers only; hydrant.ts builds with them.
// Where two shells meet, the upper one starts a little under the lower one's skin: rings of different
// segment counts laid edge to edge let light through between their chords.

import type { Vec2 } from '@developerz.ai/ts23d';
import { IN, type Row } from './inches.ts';

/** Coupling ring: the bolted collar the barrel breaks at. */
export const RING: readonly Row[] = [
  [4.75, 0, 2],
  [5, 0.25, 0],
  [5.05, 1.7, 1],
  [4.9, 2.6, 0],
  [4.5, 3.15, 1],
  [3.9, 3.35, 2],
];
/** The collar far off: upright, then in to the barrel. */
export const FAR_RING: readonly Vec2[] = [
  [5, 0],
  [4.95, 2.6],
  [3.9, 3.35],
];
export const NECK: readonly Row[] = [
  [3.95, 19.3, 1],
  [4.3, 19.6, 0],
  [4.35, 20.9, 1],
  [4.9, 21, 1],
  [4.9, 21.5, 1],
];
/** Bonnet, brim to nut seat: brim, two stepped tiers, the ribbed dome, two small steps. */
export const BRIM: readonly Row[] = [
  [3.9, 21.2, 2],
  [4.9, 21.2, 0],
  [5.6, 21.25, 0],
  [5.95, 21.65, 2],
  [5.9, 22.35, 1],
  [5.55, 22.75, 1],
  [5.45, 23.35, 0],
  [5, 23.85, 1],
  [4.85, 24.4, 0],
  [4.52, 24.75, 2],
];
export const DOME: readonly Row[] = [
  [4.72, 24.5, 2],
  [4.45, 25.6, 0],
  [3.95, 26.7, 1],
  [3.1, 27.75, 0],
  [2.38, 28.3, 2],
];
export const CROWN: readonly Row[] = [
  [2.45, 28.1, 0],
  [2.38, 28.3, 2],
  [2.3, 28.6, 0],
  [1.65, 28.75, 1],
  [1.55, 29.1, 0],
  [0.7, 29.2, 2],
];
/** Cap of the 4½ in outlet, along its axis from the barrel's own axis. */
export const STEAMER_NECK: readonly Row[] = [
  [3.3, 2.2, 1],
  [3.15, 4.7, 1],
];
export const STEAMER_CAP: readonly Row[] = [
  [3.1, 4.55, 1],
  [3.62, 4.65, 2],
  [3.68, 5.35, 1],
  [3.2, 6.05, 0],
  [2.35, 6.35, 1],
  [1.3, 6.47, 1],
];
export const STEAMER_BOSS: readonly Row[] = [
  [1.47, 6.3, 1],
  [1.35, 6.85, 1],
  [0.6, 6.95, 2],
];
export const HOSE_NECK: readonly Row[] = [
  [2.05, 2.8, 1],
  [1.9, 5.15, 1],
];
export const HOSE_CAP: readonly Row[] = [
  [1.85, 5, 2],
  [2.2, 5.1, 1],
  [2.25, 5.75, 1],
  [1.85, 6.75, 0],
  [1.35, 7.1, 1],
  [1, 7.21, 1],
];
export const HOSE_BOSS: readonly Row[] = [
  [1.17, 7.05, 1],
  [1.05, 7.75, 1],
  [0.6, 7.85, 2],
];

/** Far outlets, each one closed run from the barrel to the nut's tip. */
export const FAR_STEAMER: readonly Vec2[] = [
  [3.3, 2.2],
  [3.65, 4.7],
  [3.5, 5.6],
  [1.3, 6.6],
  [0.75, 8],
  [0, 8.05],
];
export const FAR_HOSE: readonly Vec2[] = [
  [2.1, 2.8],
  [2.2, 5.6],
  [1.2, 7.2],
  [0.75, 9],
  [0, 9.05],
];
export const inches = (p: readonly Vec2[]): Vec2[] => p.map(([r, z]) => [r * IN, z * IN]);

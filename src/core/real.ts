// The real thing's size: overall dimensions and the spec-sheet measures QA holds a model to.

import type { RealMass } from './physics.ts';

/** Real-world overall dimensions (metres) the QA `proportions` gate holds the model to. */
export interface RealDimensions extends RealMass {
  /** Along X (front to back), metres, everything included (a gun barrel, a coupler). */
  readonly length: number;
  /** Along Y (side to side), metres. */
  readonly width: number;
  /** Along Z (ground to top), metres. */
  readonly height: number;
  /** Allowed relative error per axis; default 0.05, at most 0.5. */
  readonly tolerance?: number;
  /** Required when `tolerance` is above the 0.05 default: why the box may be that loose. */
  readonly why?: string;
  /** Named spec-sheet dimensions checked against the model (QA `measures`). */
  readonly measures?: readonly Measure[];
}

/**
 * One real-world dimension from a source, checked against the model at LOD0: the world-space
 * extent of `parts` (union of their bounds) along `axis`, or the distance between two parts'
 * centres. E.g. driver diameter = extent of `axle_driver_0` on Z; gauge = centre distance of the
 * two rail parts on Y; turret width = extent of `turret_body` on Y.
 */
export interface Measure {
  /** What the spec sheet calls it: 'driver diameter', 'gauge'. */
  readonly label: string;
  /** The spec value, metres. */
  readonly value: number;
  /** x = front to back, y = side to side, z = up. */
  readonly axis: 'x' | 'y' | 'z';
  /** Extent of these parts (prefix match: 'axle_driver_0' includes its wheels). */
  readonly parts?: readonly string[];
  /** Or: distance between the centres of exactly two parts along `axis`. */
  readonly between?: readonly [string, string];
  /** Allowed relative error; default 0.02, at most 0.5. */
  readonly tolerance?: number;
  /** Required when `tolerance` is above the 0.02 default: why this number may be that loose. */
  readonly why?: string;
  /** Where this number comes from (one of `sources`, or a page reference). */
  readonly source?: string;
}

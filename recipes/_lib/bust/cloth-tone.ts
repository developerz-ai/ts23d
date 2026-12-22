// A garment's mesh on its cloth strip at true scale. The mesher's UVs are planar along each vertex's dominant normal axis, so a triangle
// whose corners chose different axes (a band down every sleeve, round every shoulder) spans
// metres of strip across a centimetre of cloth. The renderer and any engine pick that triangle's
// mip by its footprint: the coarse level where the sheet's rows bleed into each other, a dark grey
// patch on the sleeve, and a staircase line along the axis switch (D578). Each triangle instead
// takes the level projection plane facing it, its corners split only where neighbours disagree
// (../face/skin-strip.ts `onFineStrip`), so the weave keeps its true scale and direction.

import { DEFAULT_SHEET, type Mesh, mappedOnto, type StripId } from '@developerz.ai/ts23d';
import { onFineStrip } from '../face/skin-strip.ts';

/** World metres one band of `strip` covers along V (its painted scale). */
const stripRow = (strip: StripId): number => DEFAULT_SHEET.strips[strip]?.scaleMetres ?? 1;

/** `m` on `strip` at true scale, one projection plane per triangle. */
export function onCloth(m: Mesh, strip: StripId): Mesh {
  return mappedOnto(onFineStrip(m, strip, stripRow(strip)), strip);
}

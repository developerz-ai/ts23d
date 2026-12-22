// Every drawing on the board, as inline SVG: what an artist (or an agent) can type. Paste any of them
// into a browser to see the input: a shape with holes is one path filled even-odd, or the browser would
// paint the holes solid. The plinth's front shows the same drawings as inlays under the solids they
// became.

import { dmath } from '@developerz.ai/ts23d';

/** 12 teeth (one tip flat at the bottom), hub hole, four lightening holes. 100 units = 0.5 m. */
const TEETH = 12;
const tooth = (i: number): string => {
  const a = Math.PI / 2 + (i / TEETH) * Math.PI * 2;
  const p = (r: number, da: number): string =>
    `${(r * dmath.cos(a + da)).toFixed(3)} ${(r * dmath.sin(a + da)).toFixed(3)}`;
  return `${i === 0 ? 'M' : 'L'}${p(40, -0.15)} L${p(48, -0.09)} L${p(48, 0.09)} L${p(40, 0.15)}`;
};
const holes = [0, 1, 2, 3]
  .map((i) => {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const [x, y] = [26 * dmath.cos(a) - 7, 26 * dmath.sin(a)];
    return `M${x.toFixed(3)} ${y.toFixed(3)} a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0 Z`;
  })
  .join(' ');
export const GEAR = `<svg viewBox="-50 -50 100 100">
  <path fill-rule="evenodd" d="${Array.from({ length: TEETH }, (_, i) => tooth(i)).join(' ')} Z
           M-4 -11.31 L-4 -16.5 L4 -16.5 L4 -11.31 A12 12 0 1 1 -4 -11.31 Z ${holes}"/>
</svg>`;
/** The bottom tooth's flat tip, below the gear's centre, in drawing units. */
export const GEAR_FOOT = 48 * dmath.cos(0.09);

/** Amphora half profile: axis on the left edge, foot at the bottom, open mouth with a lip. */
export const AMPHORA = `<svg viewBox="0 0 30 100">
  <path d="M0 100 H10 L12 98 L9 95 C24 86 28 64 25 50 C22 38 10 33 8 24 L8 9
           Q8 4 13 2 L13 0 H6 L6 12 L0 14 Z"/>
</svg>`;

/**
 * A wooden toy car in three views, 1 unit = 1 mm, standing on the paper's bottom edge. The side view
 * carries what only a drawing gives cheaply: wheel arches and windows cut clean through the block.
 */
export const CAR_SIDE = `<svg viewBox="-210 0 420 160">
  <path fill-rule="evenodd" d="M-196 138 L-196 92 C-196 74 -188 66 -172 64 L-130 60 C-114 32 -90 11 -50 10 L8 10
           C44 11 62 30 84 57 L156 65 C186 70 197 84 197 106 L197 138 L166 138
           A44 44 0 1 0 84 138 L-84 138 A44 44 0 1 0 -166 138 Z
           M-102 58 L-31 58 L-31 26 L-54 26 C-80 27 -92 40 -102 58 Z
           M-12 58 L58 58 C44 39 32 27 6 26 L-12 26 Z"/>
</svg>`;
export const CAR_FRONT = `<svg viewBox="-100 0 200 160">
  <path d="M-81 138 L-85 98 C-86 78 -80 68 -72 62 L-59 22 C-56 13 -51 10 -42 10 L42 10
           C51 10 56 13 59 22 L72 62 C80 68 86 78 85 98 L81 138 Z"/>
</svg>`;
export const CAR_TOP = `<svg viewBox="-210 -100 420 200">
  <path d="M-197 -58 C-197 -78 -188 -84 -170 -85 L116 -85 C164 -83 197 -62 197 -26 L197 26
           C197 62 164 83 116 85 L-170 85 C-188 84 -197 78 -197 58 Z"/>
</svg>`;
/** Half a wheel (the axle on the left edge, the hub's face at the top), 1 unit = 1 mm. */
export const WHEEL = `<svg viewBox="0 0 40 26">
  <path d="M0 26 H33 Q38 26 38 21 V5 Q38 0 33 0 H27 L25 4 H15 Q12 0 0 0 Z"/>
</svg>`;

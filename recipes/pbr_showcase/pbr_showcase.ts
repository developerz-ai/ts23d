// PBR showcase: one test board for every glTF material extension ts23d writes (exhibits.ts), staged
// so that nothing hides anything: the see-through exhibits stand on a low front step, each before a
// chequered card it can bend; the opaque ones stand on a step behind, higher than the front ones
// are tall. Every label is on the riser under its exhibit, square to the camera: what it looks
// like, then which extension does it. A 1 m ruler lies on the front edge. Build with `t3d build`
// and open <asset>.glb in a KHR-aware viewer.

import {
  box,
  defineAsset,
  hex,
  type Mesh,
  merge,
  text,
  tiled,
  translate,
} from '@developerz.ai/ts23d';
import { CLEAR, type Detail, type Exhibit, PAINTS, SOLID } from './exhibits.ts';

const STAND = hex('#34363b');
const PLATE = hex('#e9e5db');
const INK = hex('#17181a');
const DARK = hex('#1b1b1e');
/** A label from too far to read: its plate with the ink of the lettering, 18 % of it, stirred in. */
const FAR_LABEL = hex('#d6d2c9');

/** The base slab, then the tops of the two steps, m. */
const SLAB = 0.06;
export const LOW = 0.36;
export const HIGH = 0.96;
/** X of the two rows (front is +X), and of the risers' faces. */
const FRONT_X = 0.32;
const BACK_X = -0.24;
const LOW_FACE = 0.58;
const HIGH_FACE = 0.02;
const WIDE = 3.5;
/** The label band at the head of each riser. */
const BAND = 0.2;

/** Where exhibit `i` of `n` stands along the board, m. */
export const along = (i: number, n: number): number => ((i + 0.5) / n - 0.5) * (WIDE - 0.1);

export const pbr_showcase = defineAsset({
  name: 'pbr_showcase',
  kind: 'prop',
  description:
    'Test board for glTF PBR extensions, every exhibit labelled: clearcoat car paint, glass, ice, water, jelly, velvet sheen, brushed anisotropy, iridescent heat tint.',
  tags: ['material', 'test', 'pbr'],
  license: 'CC0-1.0',
  budget: { triangles: [40000, 12000, 3500] },
  hero: { azDeg: 9, elDeg: 9, fovDeg: 19 },
  paint: {
    red: { colour: PAINTS.red, clearcoat: 1, clearcoatRoughness: 0.03, metallicFlake: 0.5 },
    blue: { colour: PAINTS.blue, clearcoat: 1, clearcoatRoughness: 0.05, metallicFlake: 0.85 },
    white: { colour: PAINTS.white, clearcoat: 1, clearcoatRoughness: 0.02 },
  },
  finishes: {
    velvet: { roughness: 0.9, sheen: { colour: '#f0b8e0', roughness: 0.45 } },
    brushed: { metallic: 1, roughness: 0.24, anisotropy: { strength: 0.85, rotation: 0 } },
    heat_tint: {
      metallic: 1,
      roughness: 0.22,
      iridescence: { factor: 1, ior: 2.2, thickness: [80, 130] },
    },
  },
  optics: {
    glass: { thickness: 0.32, ior: 1.5 },
    ice: { thickness: 0.24 },
    liquid: { thickness: 0.06 },
    jelly: { thickness: 0.2, attenuationColour: '#ff8a9c', attenuationDistance: 0.5 },
  },
  build(ctx) {
    const seg = ctx.pick([44, 20, 12]);
    const detail: Detail = {
      seg,
      rings: Math.max(6, seg / 2),
      bevel: ctx.pick([0.014, 0.01, 0]),
    };
    const bevel = ctx.pick([0.01, 0.006, 0]);
    ctx.part(
      'plinth',
      merge([
        box({ size: [1.5, WIDE + 0.2, SLAB], at: [0.1, 0, 0], color: STAND, bevel }),
        box({
          size: [LOW_FACE - HIGH_FACE + 0.02, WIDE, LOW - SLAB + 0.01],
          at: [(LOW_FACE + HIGH_FACE) / 2 - 0.01, 0, SLAB - 0.01],
          color: STAND,
          bevel,
        }),
        box({
          size: [0.52, WIDE, HIGH - SLAB + 0.01],
          at: [HIGH_FACE - 0.26, 0, SLAB - 0.01],
          color: STAND,
          bevel,
        }),
      ]),
    );
    ctx.part(
      'ruler',
      merge(
        Array.from({ length: 10 }, (_, i) =>
          box({
            size: [0.05, 0.1, 0.004],
            at: [0.79, -WIDE / 2 + 0.05 + i * 0.1, SLAB],
            color: i % 2 === 0 ? PLATE : DARK,
          }),
        ),
      ),
    );

    const row = (list: readonly Exhibit[], x: number, face: number, top: number): void => {
      const pitch = (WIDE - 0.1) / list.length;
      list.forEach((e, i) => {
        const y = along(i, list.length);
        for (const p of e.parts(detail))
          ctx.part(p.name, translate(p.mesh, [x, y, top]), p.options ?? {});
        const w = Math.min(0.56, pitch - 0.05);
        if (ctx.lod === 2) {
          const plate = tiled({
            origin: [face + 0.003, y - w / 2, top - BAND + 0.02],
            u: [0, w, 0],
            v: [0, 0, BAND - 0.04],
            color: FAR_LABEL,
          });
          ctx.part(`label_${e.id}`, plate, {
            connect: { as: 'rest', to: 'plinth', why: 'the label is stuck to the riser' },
          });
          return;
        }
        const plate = box({
          size: [0.012, w, BAND - 0.04],
          at: [face + 0.006, y, top - BAND + 0.02],
          color: PLATE,
          omit: ['back'],
        });
        const line = (words: string, up: number, height: number): Mesh =>
          text(words, {
            origin: [face + 0.012, y, top - BAND + up],
            height,
            color: INK,
            font: 'sans',
            weight: height > 0.05 ? 0.16 : 0.13,
            align: 'centre',
            maxWidth: w - 0.04,
            segments: 1,
          });
        ctx.part(
          `label_${e.id}`,
          merge([plate, line(e.words[0], 0.098, 0.062), line(e.words[1], 0.042, 0.036)]),
        );
      });
    };
    row(CLEAR, FRONT_X, LOW_FACE, LOW);
    row(SOLID, BACK_X, HIGH_FACE, HIGH);

    // Chequered cards on the back riser, behind the see-through exhibits: 5 cm squares.
    const cell = 0.05;
    CLEAR.forEach((e, i) => {
      const y0 = along(i, CLEAR.length) - 5 * cell;
      const squares: Mesh[] = [];
      for (let r = 0; r < 7; r++)
        for (let c = 0; c < 10; c++)
          squares.push(
            tiled({
              origin: [HIGH_FACE + 0.003, y0 + c * cell, LOW + 0.005 + r * cell],
              u: [0, cell, 0],
              v: [0, 0, cell],
              color: (r + c) % 2 === 0 ? PLATE : DARK,
            }),
          );
      ctx.part(`card_${e.id}`, merge(squares), {
        connect: { as: 'rest', to: 'plinth', why: 'the card is stuck to the riser' },
      });
    });
  },
});

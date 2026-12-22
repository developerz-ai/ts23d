// Three weapons after dated, measured pieces (dossier: README.md): `arming_sword`, `bearded_axe`,
// `round_shield`. Separate assets, one material sheet, sockets where hands and belts hold them.

import {
  type BuildContext,
  bakeAo,
  defineAsset,
  type Mesh,
  merge,
  place,
  touches,
  translate,
} from '@developerz.ai/ts23d';
import { axeHead, HEAD } from './axe-head.ts';
import { BLADE, blade } from './blade.ts';
import { HAFT, haft } from './haft.ts';
import { grip, guard, HILT, pommel } from './hilt.ts';
import { SHIELD, shieldBody } from './shield-board.ts';
import { BOSS_HEIGHT, shieldFittings } from './shield-fittings.ts';

const SWORD = 'https://www.metmuseum.org/art/collection/search/27458';
const SWORD_PHOTO = 'https://images.metmuseum.org/CRDImages/aa/original/LC-14_25_1096-002.jpg';

interface Piece {
  readonly mesh: Mesh;
  /** kg/m³. */
  readonly density: number;
  /** Metres of material behind every surface; left out, the piece is solid. */
  readonly shell?: number;
}
type Named = Readonly<Record<string, Piece>>;

/** Adds the pieces, near LOD shaded by each other: dirt and shadow sit where they meet. */
function assemble(ctx: BuildContext, pieces: Named, radius: number): void {
  const all = merge(Object.values(pieces).map((p) => p.mesh));
  for (const [name, { mesh, ...stuff }] of Object.entries(pieces)) {
    const shaded =
      ctx.lod === 0
        ? bakeAo(mesh, { samples: 20, radius, strength: 0.5, ground: false }, all)
        : mesh;
    ctx.part(name, shaded, stuff);
  }
}

/** Blade shoulder in front of the hand: the asset's origin is the middle of the grip. */
const HAND = -(HILT.grip[0] + HILT.grip[1]) / 2;

export const arming_sword = defineAsset({
  name: 'arming_sword',
  description:
    'knightly one-handed sword of about 1450 with a wheel pommel and a corded leather grip',
  kind: 'prop',
  tags: ['weapon', 'sword', 'arming sword', 'medieval', 'steel', 'leather'],
  sources: [SWORD, SWORD_PHOTO],
  license: 'MIT',
  budget: { triangles: [14000, 1200, 150], draws: 4 },
  real: {
    length: 0.943,
    width: 0.14,
    height: 0.026,
    mass: 1.134,
    measures: [
      {
        label: 'overall length',
        axis: 'x',
        value: 0.943,
        parts: ['blade', 'pommel'],
        source: SWORD,
      },
      { label: 'width over the guard', axis: 'y', value: 0.14, parts: ['guard'], source: SWORD },
      {
        label: 'blade width',
        axis: 'y',
        value: 0.0453,
        parts: ['blade'],
        source: SWORD_PHOTO,
      },
      { label: 'pommel', axis: 'y', value: 0.059, parts: ['pommel'], source: SWORD_PHOTO },
    ],
  },
  checks: [
    touches('grip', 'pommel', 0.002),
    touches('guard', 'grip', 0.001),
    touches('blade', 'guard', 0.001),
  ],
  hero: { azDeg: -62, elDeg: 48, fovDeg: 22 },
  build(ctx) {
    const { lod, rng } = ctx;
    const put = (m: Mesh): Mesh => translate(m, [HAND, 0, 0]);
    const STEEL_KG = 7850;
    assemble(
      ctx,
      {
        blade: { mesh: put(blade(rng.fork('blade'), lod)), density: STEEL_KG },
        guard: { mesh: put(guard(rng.fork('guard'), lod)), density: STEEL_KG },
        // Beech core, cord and leather with the steel tang through it.
        grip: { mesh: put(grip(lod)), density: 1250 },
        pommel: { mesh: put(pommel(rng.fork('pommel'), lod)), density: STEEL_KG },
      },
      0.02,
    );
    ctx.socket('hand', { kind: 'attach', at: [0, 0, 0], dir: [1, 0, 0] });
    ctx.socket('sheath', { kind: 'attach', at: [HAND + 0.006, 0, 0], dir: [-1, 0, 0] });
    ctx.socket('edge', { kind: 'attach', at: [HAND + 0.45, 0.0175, 0], dir: [0, 1, 0] });
    ctx.socket('tip', { kind: 'attach', at: [HAND + BLADE.length, 0, 0], dir: [1, 0, 0] });
  },
});

const AXE = 'https://samlingar.shm.se/object/EF85D40C-3D32-4602-9FAE-095AE0113B0F';
const HAFT_LENGTH = 'https://hurstwic.org/history/articles/manufacturing/text/viking_axe.htm';

export const bearded_axe = defineAsset({
  name: 'bearded_axe',
  description:
    'Viking-age bearded axe: forged iron head with a welded steel edge on a riven ash haft',
  kind: 'prop',
  tags: ['weapon', 'axe', 'bearded axe', 'viking', 'medieval', 'iron', 'wood'],
  sources: [AXE, HAFT_LENGTH],
  license: 'MIT',
  budget: { triangles: [9000, 1200, 200], draws: 4 },
  real: {
    length: 0.8,
    width: 0.15,
    height: 0.032,
    measures: [
      { label: 'head, back to edge', axis: 'y', value: 0.15, parts: ['head'], source: AXE },
      { label: 'haft', axis: 'x', value: 0.8, parts: ['haft'], source: HAFT_LENGTH },
    ],
  },
  checks: [touches('head', 'haft', 0.002)],
  hero: { azDeg: -62, elDeg: 48, fovDeg: 22 },
  build(ctx) {
    const { lod, rng } = ctx;
    // Turned over about the haft: the edge looks to −Y.
    const head = place(axeHead(rng.fork('head'), lod), { roll: Math.PI, at: [HAFT.eye, 0, 0] });
    assemble(
      ctx,
      {
        haft: { mesh: haft(lod), density: 690 },
        head: { mesh: head, density: 7800 },
      },
      0.03,
    );
    ctx.socket('hand', { kind: 'attach', at: [0, 0, 0], dir: [1, 0, 0] });
    ctx.socket('hand_off', { kind: 'attach', at: [0.38, 0, 0], dir: [1, 0, 0] });
    ctx.socket('sheath', { kind: 'attach', at: [HAFT.eye - 0.05, 0, 0], dir: [-1, 0, 0] });
    ctx.socket('edge', {
      kind: 'attach',
      at: [HAFT.eye + (HEAD.heel + HEAD.toe) / 2, -HEAD.edge, 0],
      dir: [0, -1, 0],
    });
  },
});

const SHIELD_BUILT =
  'https://combatarchaeology.org/wp-content/uploads/2014/10/CA-article-Experimental-archaeology-1.pdf';
const SHIELD_FIND =
  'https://en.natmus.dk/historical-knowledge/denmark/prehistoric-period-until-1050-ad/the-viking-age/weapons/shields/';

export const round_shield = defineAsset({
  name: 'round_shield',
  description:
    'Viking round shield: painted hide over pine planks, iron boss, stitched rawhide rim, bare back with one handle',
  kind: 'prop',
  tags: ['weapon', 'shield', 'round shield', 'viking', 'medieval', 'wood', 'iron'],
  sources: [SHIELD_BUILT, SHIELD_FIND],
  license: 'MIT',
  budget: { triangles: [14500, 2200, 330], draws: 4 },
  real: {
    length: 0.095,
    width: 0.89,
    height: 0.89,
    mass: 3.9,
    measures: [
      { label: 'diameter', axis: 'y', value: 0.89, parts: ['rim'], source: SHIELD_BUILT },
      { label: 'diameter, upright', axis: 'z', value: 0.89, parts: ['rim'], source: SHIELD_BUILT },
      { label: 'handle', axis: 'y', value: 0.808, parts: ['handle'], source: SHIELD_BUILT },
    ],
  },
  checks: [
    touches('board', 'rim', 0.002),
    touches('boss', 'board', 0.002),
    touches('handle', 'board', 0.002),
  ],
  hero: { azDeg: -34, elDeg: 14, fovDeg: 26 },
  build(ctx) {
    const { lod, rng } = ctx;
    const { rim, boss, handle } = shieldFittings(rng.fork('fittings'), lod);
    assemble(
      ctx,
      {
        // Softwood at 520 kg/m³ with 0.6 kg of hide on it; front and back each stand for half.
        board: { mesh: shieldBody(rng.fork('body'), lod), density: 650, shell: 0.0037 },
        rim: { mesh: rim, density: 1100, shell: 0.0013 },
        boss: { mesh: boss, density: 7800, shell: 0.0013 },
        handle: { mesh: handle, density: 720 },
      },
      0.05,
    );
    // Fist in the boss, thumb up: the shield faces +X.
    ctx.socket('hand', { kind: 'attach', at: [-0.012, 0, 0], dir: [1, 0, 0] });
    ctx.socket('sling', { kind: 'attach', at: [-0.03, 0, SHIELD.radius * 0.6], dir: [-1, 0, 0] });
    ctx.socket('boss_tip', { kind: 'attach', at: [BOSS_HEIGHT, 0, 0], dir: [1, 0, 0] });
  },
});

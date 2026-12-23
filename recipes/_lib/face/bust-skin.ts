// The skin of a face bust: the warped base mesh with its strokes and marks, sawn off at the chest and
// the arms, painted (zones, sun, freckles, stubble, scars, grime), cut back to what the clothes
// leave bare, and laid on the pore strip with its oily, wet, matte and stubbled zones.

import type { BuildContext, Mesh, Vec3 } from '@developerz.ai/ts23d';
import type { Form } from '../bust/drape/form.ts';
import type { Outfit } from '../bust/drape/tailor.ts';
import { baseLod } from './base-lod.ts';
import { clipCap } from './clip.ts';
import { compact } from './compact.ts';
import { type HairStyle, scalpTone } from './hair.ts';
import { beardlineOf, hairlineOf } from './hairline.ts';
import { CUT_Z, type FaceHead } from './head.ts';
import { LEFT, MIDLINE } from './landmarks.ts';
import { paintSkin, type SkinWear } from './paint.ts';
import { quadToMesh, stripUv, subdivide } from './quad.ts';
import { characterStrokes, molesOf, relieve, wartsOf } from './relief.ts';
import { eyeZone, lipZone, onSkin, scalpZone, tZone } from './skin-strip.ts';
import { complexionZones } from './skin-zones.ts';
import type { Character } from './spec.ts';

/** The character's wear in bust space: scars pushed through the warp, stubble on the beardline. */
function wearOf(head: FaceHead, c: Character, hair: HairStyle): SkinWear | undefined {
  const w = c.wear ?? (hair.beard === 'full' ? { sun: 0, freckles: 0, grime: 0 } : undefined);
  if (!w) return undefined;
  const s = head.scale;
  const scars = (w.scars ?? []).flatMap((line) =>
    line.slice(1).map((q, i) => ({
      a: head.map(line[i] ?? q),
      b: head.map(q),
      width: 0.0032 * s,
    })),
  );
  return {
    sun: w.sun,
    freckles: w.freckles,
    grime: w.grime,
    ...(w.wind ? { wind: w.wind } : {}),
    scars,
    // Under a full beard the skin is hair-dark from the cheek line down (a soft, gritty edge):
    // the cards grow out of it, with no slab of sculpted mass between them.
    ...(hair.beard === 'full'
      ? { stubble: { region: beardlineOf(head), colour: hair.root, amount: 0.82 } }
      : w.stubble
        ? {
            stubble: {
              region: beardlineOf(head),
              colour: w.stubble.colour,
              amount: w.stubble.amount,
              // The hairs are the stubble strip's dots: a faint shade under them, feathered
              // over 2 cm (D523).
              wash: 0.22,
              feather: 0.02,
            },
          }
        : {}),
  };
}

/** The brows' colour: the hair's own, near its roots, with a little of the skin's crevices. (At half
 *  its value, a third of it skin, brows were dark stickers, and brown ones on a blond head.) */
export function browTone(c: Character, hair: HairStyle): Vec3 {
  return mid(mid(hair.root, hair.tip, 0.12), c.tone.cavity, 0.1);
}

const mid = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** The skin, cut and capped, in bust space (chest cut at z = CUT_Z). */
export function skinOf(ctx: BuildContext, head: FaceHead, c: Character, hair: HairStyle): Mesh {
  // Folds, brow shelf, warts: every stroke at LOD0, those the base's own quads can hold below.
  const strokes = characterStrokes(head, c, ctx.rng.fork('warts'));
  const s = head.scale;
  const qm =
    ctx.lod === 0 ? relieve(subdivide(head.mesh), strokes) : relieve(head.mesh, strokes, 0.008 * s);
  const wear = wearOf(head, c, hair);
  const marks = [
    ...molesOf(head, 3 + Math.round(2 * (c.wear?.freckles ?? 0)), ctx.rng.fork('moles')).map(
      (m) => ({ ...m, tone: 0.5 }),
    ),
    ...wartsOf(head, c.warts ?? 0, ctx.rng.fork('warts')).map((m) => ({ ...m, tone: 0.74 })),
  ];
  const paint = paintSkin(qm, head, {
    tone: c.tone,
    // A hairless head has no dark brows: the ridge keeps a shadow of the skin's own crevice tone.
    brows:
      hair.cut === 'none'
        ? [
            (c.tone.base[0] + c.tone.cavity[0]) / 2,
            (c.tone.base[1] + c.tone.cavity[1]) / 2,
            (c.tone.base[2] + c.tone.cavity[2]) / 2,
          ]
        : // (A shade of the hair, not its colour: golden hair painted golden brows, two mustard
          // smears on a fair face.)
          mid(browTone(c, hair), c.tone.base, ctx.lod === 2 ? 0 : 0.55),
    hair: scalpTone(hair, ctx.lod),
    age: c.age,
    ...(c.hide ? { hide: c.hide } : {}),
    ...(wear ? { wear } : {}),
    ...(hair.cut === 'none' ? {} : { hairline: hairlineOf(head, hair) }),
    ...(ctx.lod < 2 ? { marks } : { far: true }),
    rng: ctx.rng.fork('paint'),
  });
  const raw = quadToMesh(qm, paint, stripUv('plain'));
  const y = 0.168 * head.scale * c.race.body.shoulders;
  return clipCap(
    raw,
    [
      { at: [0, 0, CUT_Z], normal: [0, 0, -1] },
      { at: [0, y, 0], normal: [0, 1, -0.12] },
      { at: [0, -y, 0], normal: [0, -1, -0.12] },
    ],
    c.tone.cavity,
  );
}

const TURN = 2 * Math.PI;
/** Angles a triangle is looked at: across the largest far one (4 cm), a millimetre apart. */
const LOOKS = 40;

/** The skin without what the outfit hides (a finger's width under its edge stays). */
export function bared(
  skin: Mesh,
  form: Pick<Form, 'locate' | 'length'>,
  o: Pick<Outfit, 'shows'>,
): Mesh {
  const P = skin.positions;
  /** Each vertex on the garment's chart: its angle and its way down. */
  const chart = Array.from({ length: P.length / 3 }, (_, v) =>
    form.locate([P[v * 3] ?? 0, P[v * 3 + 1] ?? 0, P[v * 3 + 2] ?? 0]),
  );
  const shown = Uint8Array.from(chart, (q) =>
    q.t * form.length(q.a) < o.shows(q.a) * form.length(q.a) + 0.014 ? 1 : 0,
  );
  // (A slit narrower than a triangle runs down between its corners: bare skin all the same. So the
  // neckline is followed over the angles the triangle spans, against the triangle's top at each.)
  const slit = (t: readonly [number, number, number]): boolean => {
    const first = chart[t[0]]?.a ?? 0;
    const corners = t.map((v): [number, number] => {
      const q = chart[v] ?? { a: 0, t: 0 };
      return [q.a - TURN * Math.round((q.a - first) / TURN), q.t];
    });
    const from = Math.min(...corners.map((q) => q[0]));
    const over = Math.max(...corners.map((q) => q[0])) - from;
    for (let k = 0; k <= LOOKS; k++) {
      const a = from + (over * k) / LOOKS;
      let top = Number.POSITIVE_INFINITY;
      corners.forEach((p, i) => {
        const q = corners[(i + 1) % 3] ?? p;
        const [l, r] = p[0] < q[0] ? [p, q] : [q, p];
        if (a < l[0] || a > r[0]) return;
        const at = r[0] > l[0] ? (a - l[0]) / (r[0] - l[0]) : 0;
        top = Math.min(top, l[1] + (r[1] - l[1]) * at);
      });
      if (o.shows(a - TURN * Math.round(a / TURN)) > top) return true;
    }
    return false;
  };
  const T = skin.indices;
  const kept: number[] = [];
  for (let f = 0; f < T.length; f += 3) {
    const t = [T[f] ?? 0, T[f + 1] ?? 0, T[f + 2] ?? 0] as const;
    if (t.some((v) => shown[v]) || slit(t)) kept.push(...t);
  }
  return compact(skin, kept);
}

/** A beard (region ≤ 0 inside, amount) as the stubble strip's mask: `amount` from 6 mm inside its
 *  line to 0 at 6 mm outside it, or a hard line at `far` (1 inside its line × `amount`). */
const stubbleMask =
  (beard: { region: (p: Vec3) => number; amount: number }, s: number, far: boolean) =>
  (p: Vec3): number => {
    const d = beard.region(p);
    return (
      beard.amount *
      (far ? (d < 0 ? 1 : 0) : Math.min(1, Math.max(0, (0.006 * s - d) / (0.012 * s))))
    );
  };

/** The painted, shaded skin at its LOD's triangle count, on the pore strip. */
export function onPores(
  ctx: BuildContext,
  skin: Mesh,
  head: FaceHead,
  c: Character,
  hair: HairStyle,
): Mesh {
  const s = head.scale;
  // Roughness zones on the one skin draw: the oily T-zone, the wet lips.
  // The T-zone's forehead band stops halfway up the forehead; the scalp above is matte (the
  // band up to the forehead's top lit a bald dome with a wet hot spot).
  const fh = head.map(MIDLINE.forehead);
  const gl = head.map(MIDLINE.glabella);
  const brow: Vec3 = [(fh[0] + gl[0]) / 2, 0, (fh[2] + gl[2]) / 2];
  const oil = tZone(
    {
      forehead: brow,
      glabella: gl,
      noseTip: head.map(MIDLINE.pronasale),
      chin: head.map(MIDLINE.pogonion),
    },
    Math.abs(head.map(LEFT.alare)[1]),
  );
  const moist = lipZone({
    sup: head.map(MIDLINE.labraleSup),
    inf: head.map(MIDLINE.labraleInf),
    corner: head.map(LEFT.cheilion),
  });
  const beard = wearOf(head, c, hair)?.stubble;
  // Freckles gathered over the bridge and cheekbones, clear skin off the nose and cheeks (D520).
  const complexion = complexionZones(
    {
      nasion: head.map(MIDLINE.nasion),
      pronasale: head.map(MIDLINE.pronasale),
      cheek: head.map(LEFT.cheek),
      zygion: head.map(LEFT.zygion),
      eye: head.map(LEFT.eye),
      tragion: head.map(LEFT.tragion),
    },
    s,
    c.complexion,
  );
  return onSkin(baseLod(skin, ctx.lod), {
    ...(c.hide ? {} : { oil }),
    // (LOD1's centimetre triangles would cut the wet light into white teeth along the lip.)
    ...(ctx.lod === 0 ? { moist } : {}),
    // The scalp matte (a bald or shaven dome caught wet hot spots on the face's strip).
    matte: scalpZone({ forehead: brow, tragion: head.map(LEFT.tragion) }),
    // The thin skin round the eyes (fine pores and lines) and a shaven beard's cut hairs
    // as the strips' own detail (D511, D514).
    fine: eyeZone({ eye: head.map(LEFT.eye), r: 0.0128 * head.sizeAt(LEFT.eye) }),
    // (Soft near: full 6 mm inside the beard line, none 6 mm outside, dithered; the hard
    // line drew a top edge across the cheek, D523. The far LOD's 2 cm triangles keep it.
    // The dots' density is the stubble's amount: 0 draws none, D531.)
    ...(beard ? { stubble: stubbleMask(beard, s, ctx.lod === 2) } : {}),
    ...(ctx.lod < 2 ? complexion : {}),
  });
}

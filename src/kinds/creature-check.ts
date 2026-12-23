// Refuses an impossible creature spec with T3D_RECIPE_INVALID, naming the field and the fix, before any
// sculpting happens. The build knobs and the face's numbers check their own ranges (creature-build.ts).

import { Ts23dError } from '../core/index.ts';
import { checkBuild, checkFace } from './creature-build.ts';
import { FAMILY_NAMES } from './creature-family.ts';
import {
  type CreatureSpec,
  EARS,
  HEAD_PRESETS,
  PATTERNS,
  PUPILS,
  SKELETONS,
  type Stance,
  SURFACES,
  stanceOf,
  TAILS,
} from './creature-spec.ts';

const bad = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause: `creature: ${cause}`, fix });
};

const positive = (v: number | undefined, name: string, fix: string): void => {
  if (v !== undefined && !(Number.isFinite(v) && v > 0)) bad(`${name} is ${v}`, fix);
};

const ratio = (v: number | undefined, lo: number, hi: number, name: string): void => {
  if (v !== undefined && !(v >= lo && v <= hi))
    bad(`${name} is ${v}, outside ${lo}..${hi}`, `give ${name} a ratio between ${lo} and ${hi}`);
};

/** A name left out takes its default; one nobody knows built that default in silence. */
const oneOf = (v: string | undefined, name: string, known: readonly string[]): void => {
  if (v !== undefined && !known.includes(v))
    bad(`unknown ${name} '${String(v)}'`, `use one of ${known.join(', ')}, or drop it`);
};

const STANCES: readonly Stance[] = ['digitigrade', 'plantigrade', 'unguligrade'];

/** Validates a spec; throws T3D_RECIPE_INVALID naming the field and the fix. */
export function checkCreature(s: CreatureSpec): CreatureSpec {
  if (!SKELETONS.includes(s.skeleton))
    bad(`unknown skeleton '${String(s.skeleton)}'`, `use one of ${SKELETONS.join(', ')}`);
  positive(s.mass, 'mass', 'give the live mass in kg, > 0 (a grey wolf: 30–60)');
  positive(s.length, 'length', 'give head + body length in metres, > 0');
  positive(s.height, 'height', 'give shoulder height (legged) or body depth in metres, > 0');
  if (s.mass === undefined || s.length === undefined || s.height === undefined)
    bad('mass, length and height are required', 'declare all three from a sourced dossier');
  positive(s.head, 'head', 'head length in metres, > 0');
  for (const k of ['neck', 'tail'] as const)
    if (s[k] !== undefined && !(Number.isFinite(s[k]) && (s[k] ?? 0) >= 0))
      bad(`${k} is ${s[k]}`, `${k} length in metres, ≥ 0`);
  if (s.stance && !STANCES.includes(s.stance))
    bad(`unknown stance '${String(s.stance)}'`, `use one of ${STANCES.join(', ')}`);
  if (s.stance && (s.skeleton === 'fish' || s.skeleton === 'serpent'))
    bad(`a ${s.skeleton} has no legs, so no stance`, 'drop `stance`');
  if (s.height > s.length * 1.6 && s.skeleton !== 'biped' && s.skeleton !== 'bird')
    bad(
      `height ${s.height} m is over 1.6× length ${s.length} m`,
      'height is the shoulder height (legged) or body depth, length is nose → tail root',
    );
  oneOf(s.surface, 'surface', SURFACES);
  oneOf(s.face?.ears, 'face.ears', EARS);
  oneOf(s.face?.pupil, 'face.pupil', PUPILS);
  oneOf(s.pose?.tail, 'pose.tail', TAILS);
  checkFace(s.face);
  if (s.family !== undefined && !FAMILY_NAMES.includes(s.family))
    bad(`unknown family '${String(s.family)}'`, `use one of ${FAMILY_NAMES.join(', ')}`);
  for (const leg of ['fore', 'hind'] as const) {
    const n = s.digits?.[leg];
    if (n !== undefined && !(Number.isInteger(n) && n >= 1 && n <= 5))
      bad(`digits.${leg} is ${n}`, `give whole digits per paw, 1..5 (dog 5 fore / 4 hind, bear 5)`);
  }
  if (s.hoof !== undefined && s.hoof !== 'single' && s.hoof !== 'cloven')
    bad(`unknown hoof '${String(s.hoof)}'`, "use 'single' (horse) or 'cloven' (cattle, deer, pig)");
  if (s.hoof !== undefined && stanceOf(s) !== 'unguligrade')
    bad('a hoof needs an unguligrade stance', "set stance: 'unguligrade', or drop `hoof`");
  if (s.foreShare && !(s.foreShare[0] > 0 && s.foreShare[0] < s.foreShare[1] && s.foreShare[1] < 1))
    bad(
      `foreShare is [${s.foreShare.join(', ')}]`,
      'give [low, high] with 0 < low < high < 1 (quadruped mammals ≈ [0.55, 0.66])',
    );
  checkBuild(s.build);
  if (s.face?.preset && !Object.hasOwn(HEAD_PRESETS, s.face.preset))
    bad(
      `unknown face.preset '${String(s.face.preset)}'`,
      `use one of ${Object.keys(HEAD_PRESETS).join(', ')}`,
    );
  ratio(s.pose?.head, -30, 70, 'pose.head');
  ratio(s.pose?.neck, -10, 85, 'pose.neck');
  positive(s.coat, 'coat', 'coat thickness in metres (0.01–0.05 for fur)');
  positive(s.fur?.density, 'fur.density', 'undercoat cards per m² at LOD0, > 0 (default 1740)');
  positive(s.fur?.guard, 'fur.guard', 'guard hairs per m² at LOD0, > 0 (default 520)');
  positive(s.wingspan, 'wingspan', 'wingspan in metres, > 0');
  if (s.wingspan !== undefined && s.skeleton !== 'winged' && s.skeleton !== 'bird')
    bad(`a ${s.skeleton} has no wings`, "use skeleton 'winged' or 'bird', or drop `wingspan`");
  if (s.pattern) {
    if (!PATTERNS.includes(s.pattern.kind))
      bad(`unknown pattern.kind '${String(s.pattern.kind)}'`, `use one of ${PATTERNS.join(', ')}`);
    if (s.pattern.scale === undefined)
      bad('pattern.scale is missing', 'give the mark spacing in metres, > 0');
    positive(s.pattern.scale, 'pattern.scale', 'mark spacing in metres, > 0');
    ratio(s.pattern.coverage, 0, 1, 'pattern.coverage');
  }
  for (const k of ['coat', 'nose', 'iris', 'keratin'] as const)
    if (!s.colours?.[k]) bad(`colours.${k} is missing`, `give colours.${k} as linear RGB 0..1`);
  for (const [k, c] of Object.entries(s.colours) as [string, unknown][]) {
    const three =
      Array.isArray(c) && c.length === 3 && [0, 1, 2].every((i) => Number.isFinite(c[i]));
    if (c !== undefined && !three)
      bad(
        `colours.${k} is ${Array.isArray(c) ? `[${c.join(', ')}]` : `'${String(c)}'`}, not three numbers`,
        `give colours.${k} as linear RGB 0..1: [0.4, 0.35, 0.3], or hex('#…') of an sRGB one`,
      );
  }
  return s;
}

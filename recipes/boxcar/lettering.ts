// Lettering on an outside-braced car, set as the car shops set it (NARA photo of 8024: CLIN, post,
// CH, brace, F, post, IE …): every letter whole on the boards, the word opening up wherever a post
// or a brace stands in its way. Painted across the frame instead, a word breaks at every member.

import {
  type Mesh,
  measureText,
  merge,
  type TextFont,
  Ts23dError,
  text,
  type Vec3,
} from '@developerz.ai/ts23d';

/** A stretch [from, to] along the reading direction no letter may stand on (m). */
export type Span = readonly [number, number];

export interface Face {
  readonly font: TextFont;
  readonly weight: number;
}

export interface Line {
  readonly str: string;
  /** Cap height, m. */
  readonly height: number;
  /** The free width it may use, and what stands in it. */
  readonly field: Span;
  readonly blocked: readonly Span[];
  /** Where the middle of the line would like to be. */
  readonly centre: number;
}

/** Clear board each side of a letter at the least, and what it gets where there is room: a 7 cm
 *  post hides that much of the boards behind it from a lens 45° off the side. */
const MARGIN = 0.03;
const EASY = 0.08;
/** Gap between letters, share of the cap height. */
const GAP = 0.14;

export interface Placed {
  /** A letter, with the full stop after it if there is one. */
  readonly ch: string;
  /** Left ink edge and ink width along the reading direction. */
  readonly at: number;
  readonly width: number;
}

/** Letters walked from `start`, each pushed on past whatever it would stand on. */
function walk(o: Line, face: Face, start: number): Placed[] {
  const out: Placed[] = [];
  let pen = start;
  // A full stop stays with its letter.
  for (const ch of o.str.match(/.\.?/g) ?? []) {
    if (ch === ' ') {
      pen += o.height * 0.35;
      continue;
    }
    const width = measureText(ch, { height: o.height, ...face });
    for (let moved = true; moved; ) {
      moved = false;
      for (const [from, to] of o.blocked)
        if (pen < to + MARGIN - 1e-9 && pen + width > from - MARGIN) {
          pen = to + MARGIN;
          moved = true;
        }
    }
    out.push({ ch, at: pen, width });
    pen += width + o.height * GAP;
  }
  return out;
}

/** The line set on clear board: of every start, the one that spreads least about its centre. */
export function setLine(o: Line, face: Face): Placed[] {
  let best: Placed[] = [];
  let cost = Infinity;
  const steps = Math.ceil((o.field[1] - o.field[0]) / 0.02);
  for (let i = 0; i < steps; i++) {
    const line = walk(o, face, o.field[0] + i * 0.02);
    const [first, last] = [line[0], line[line.length - 1]];
    if (!first || !last || last.at + last.width > o.field[1]) continue;
    const [from, to] = [first.at, last.at + last.width];
    const c = to - from + 1.5 * Math.abs((from + to) / 2 - o.centre);
    if (c < cost - 1e-9) {
      cost = c;
      best = line;
    }
  }
  if (best.length === 0)
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `lettering: '${o.str}' at ${o.height} m does not fit between ${o.field[0].toFixed(2)} and ${o.field[1].toFixed(2)} m with the frame in its way`,
      fix: 'give the line a smaller cap height or a wider field',
    });
  return ease(best, o);
}

/** Letters that share a bay move together, off the post or brace they stand against. */
function ease(line: readonly Placed[], o: Line): Placed[] {
  const bays = [o.field[0], ...o.blocked.flat(), o.field[1]].sort((a, b) => a - b);
  const bayOf = (q: Placed): number => bays.findLastIndex((x) => x <= q.at);
  return line.map((q) => {
    const bay = bayOf(q);
    const mates = line.filter((r) => bayOf(r) === bay);
    const [first = q, last = q] = [mates[0], mates[mates.length - 1]];
    const left = first.at - (bays[bay] ?? first.at);
    const right = (bays[bay + 1] ?? last.at) - last.at - last.width;
    // Room on one side makes up what the other lacks, down to an even split.
    const want = Math.min(EASY, (left + right) / 2);
    const move = left < want ? want - left : right < want ? right - want : 0;
    return { ...q, at: q.at + move };
  });
}

export interface OnSide {
  /** World point of reading coordinate 0 at the letters' foot, on the painted face. */
  readonly origin: Vec3;
  /** +1: the line reads toward +X; −1: toward −X. */
  readonly dir: number;
  readonly height: number;
  readonly color: Vec3;
  readonly segments: number;
}

/** The set letters as one flat decal. */
export function paintLine(line: readonly Placed[], face: Face, o: OnSide): Mesh {
  return merge(
    line.map(({ ch, at, width }) =>
      text(ch, {
        origin: [o.origin[0] + o.dir * (at + width / 2), o.origin[1], o.origin[2]],
        along: [o.dir, 0, 0],
        height: o.height,
        align: 'centre',
        color: o.color,
        segments: o.segments,
        ...face,
      }),
    ),
  );
}

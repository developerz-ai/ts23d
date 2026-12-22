// "Did you mean" for every name an author types: part names, option keys, kinds, paint slots. The
// reader is usually an agent that will paste the suggestion, so a far-off guess is worse than none.

import { Ts23dError } from './errors.ts';

/** Edit distance counting a swap of two neighbours ('trun' → 'turn') as one slip. */
function slips(a: string, b: string): number {
  let two: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let d = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (same ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d = Math.min(d, (two[j - 2] ?? 0) + 1);
      next.push(d);
    }
    two = row;
    row = next;
  }
  return row[b.length] ?? 0;
}

const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The name `word` was probably meant to be: the same letters in another case or with other
 * separators ('clearof', 'wheelLeft'), else at most one slip per three letters. Ties go to the
 * first listed. Undefined when nothing is that close.
 */
export function closestName(word: string, names: Iterable<string>): string | undefined {
  const w = plain(word);
  let best: string | undefined;
  let least = Math.max(1, Math.floor(w.length / 3)) + 1;
  for (const name of names) {
    const n = plain(name);
    if (n === w) return name;
    if (Math.abs(n.length - w.length) >= least) continue;
    const d = slips(w, n);
    if (d < least && d < Math.max(w.length, n.length)) {
      best = name;
      least = d;
    }
  }
  return best;
}

/** ` (did you mean 'turret'?)`, or '' when no name is close: append it to an error's cause. */
export function didYouMean(word: string, names: Iterable<string>): string {
  const near = closestName(word, names);
  return near === undefined ? '' : ` (did you mean '${near}'?)`;
}

/** 'hull, turret, gun' cut at `max` names, so an error over a 600-part scene stays readable. */
export function nameList(names: Iterable<string>, max = 12): string {
  const all = [...names];
  const more = all.length - max;
  return more > 0 ? `${all.slice(0, max).join(', ')}, … (${more} more)` : all.join(', ');
}

/** Every key of an options type, spelled once: tsc fails when the type gains or loses one. */
export type Keys<T> = Readonly<Record<keyof T, true>>;

/**
 * Throws T3D_RECIPE_INVALID for a key `known` does not have: `t3d build` runs without tsc, so a
 * misspelt option would otherwise do nothing, silently. `meant` maps words other tools use to our
 * key (`{ position: 'at' }`) or to advice in words; a key set to undefined is as good as absent.
 */
export function checkKeys(
  where: string,
  given: object,
  known: Readonly<Record<string, true>>,
  meant: Readonly<Record<string, string>> = {},
): void {
  if (typeof given !== 'object' || given === null || Array.isArray(given))
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `${where} takes an object of options, got ${JSON.stringify(given) ?? String(given)}`,
      fix: `write { ${Object.keys(known).slice(0, 2).join(': …, ')}: … }`,
    });
  for (const [key, value] of Object.entries(given)) {
    if (value === undefined || Object.hasOwn(known, key)) continue;
    // `__ts23d` is the brand of an asset, not an option.
    const names = Object.keys(known).filter((n) => !n.startsWith('__'));
    const alias = Object.hasOwn(meant, key) ? meant[key] : undefined;
    // An alias for an option this call does not have (`deg` on a spin) is no help.
    const use = alias && (alias.includes(' ') || Object.hasOwn(known, alias)) ? alias : undefined;
    const own = use ?? closestName(key, names);
    const ours = own !== undefined && Object.hasOwn(known, own);
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `${where} has no option '${key}'${ours ? ` (did you mean '${own}'?)` : ''}`,
      fix: `${ours ? `rename it to '${own}'` : (own ?? `drop '${key}'`)}; the options are: ${names.join(', ')}`,
    });
  }
}

/** Throws T3D_RECIPE_INVALID unless `value` is one of the words `known` lists. */
export function checkWord(
  where: string,
  value: unknown,
  known: Readonly<Record<string, true>>,
): void {
  if (typeof value === 'string' && Object.hasOwn(known, value)) return;
  const words = Object.keys(known);
  const near = typeof value === 'string' ? didYouMean(value, words) : '';
  throw new Ts23dError('T3D_RECIPE_INVALID', {
    cause:
      value === undefined
        ? `${where} is missing`
        : `${where} is ${typeof value === 'string' ? `'${value}'` : JSON.stringify(value)}, which is not a known one${near}`,
    fix: `use one of: ${words.map((w) => `'${w}'`).join(', ')}`,
  });
}

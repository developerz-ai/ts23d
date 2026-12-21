// The pure half of `bun run fingerprint`: compare two sets of per-asset hashes and stage times.

export interface Print {
  /** Hash of the GLB bytes. */
  readonly glb: string;
  /** Hash of the QA findings, as JSON. */
  readonly qa: string;
  readonly ms: { readonly compile: number; readonly glb: number; readonly qa: number };
}

/** `<asset>/lod<n>` → its print. */
export type Prints = Readonly<Record<string, Print>>;

export interface Diff {
  /** Keys whose GLB bytes or QA findings differ, with what moved. */
  readonly moved: { readonly key: string; readonly what: ('glb' | 'qa')[] }[];
  /** Keys only this tree has (a new asset is not a moved one). */
  readonly added: string[];
  readonly same: number;
  /** Seconds per stage over the keys both trees have. */
  readonly seconds: Readonly<Record<keyof Print['ms'], { before: number; now: number }>>;
}

const STAGES = ['compile', 'glb', 'qa'] as const;

export function comparePrints(before: Prints, now: Prints): Diff {
  const moved: Diff['moved'] = [];
  const added: string[] = [];
  const seconds = {
    compile: { before: 0, now: 0 },
    glb: { before: 0, now: 0 },
    qa: { before: 0, now: 0 },
  };
  let same = 0;
  for (const key of Object.keys(now).sort()) {
    const a = before[key];
    const b = now[key];
    if (!b) continue;
    if (!a) {
      added.push(key);
      continue;
    }
    for (const s of STAGES) {
      seconds[s].before += a.ms[s] / 1000;
      seconds[s].now += b.ms[s] / 1000;
    }
    const what = (['glb', 'qa'] as const).filter((k) => a[k] !== b[k]);
    if (what.length > 0) moved.push({ key, what });
    else same++;
  }
  return { moved, added, same, seconds };
}

export function printLines(d: Diff): string[] {
  const speed = STAGES.map((s) => {
    const { before, now } = d.seconds[s];
    return `${s} ${before.toFixed(1)}s → ${now.toFixed(1)}s (${(before / Math.max(now, 1e-9)).toFixed(2)}×)`;
  }).join(' · ');
  return [
    ...d.moved.map((m) => `✗ ${m.key}: ${m.what.join(' and ')} changed`),
    ...(d.added.length > 0 ? [`+ ${d.added.length} new: ${d.added.join(', ')}`] : []),
    d.moved.length === 0
      ? `✔ fingerprint: ${d.same} identical`
      : `✗ fingerprint: ${d.moved.length} moved, ${d.same} identical. fix: a refactor must keep the bytes; a wanted change needs \`bun run shots\` and its reason in the PR`,
    `  ${speed}`,
  ];
}

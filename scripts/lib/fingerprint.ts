// The pure half of `bun run fingerprint`: compare two sets of per-asset hashes and stage times.

export interface Print {
  /** Hash of the GLB bytes. */
  readonly glb: string;
  /** Hash of the QA findings, as JSON. */
  readonly qa: string;
  readonly ms: { readonly compile: number; readonly glb: number; readonly qa: number };
}

/** `<folder>/<asset>/lod<n>` → its print; `<folder>/<asset>/lods` holds the cross-LOD findings. */
export type Prints = Readonly<Record<string, Print>>;

export interface Diff {
  /** Keys whose GLB bytes or QA findings differ, or that are gone, with what moved. */
  readonly moved: { readonly key: string; readonly what: ('glb' | 'qa' | 'asset')[] }[];
  /** Keys with nothing saved to compare with. */
  readonly added: string[];
  readonly same: number;
  /** Seconds per stage over the keys both trees have. */
  readonly seconds: Readonly<Record<keyof Print['ms'], { before: number; now: number }>>;
}

const STAGES = ['compile', 'glb', 'qa'] as const;

/** `all`: every folder was printed, so a folder missing from `now` is a difference too. */
export function comparePrints(before: Prints, now: Prints, all = false): Diff {
  const moved: Diff['moved'] = [];
  const added: string[] = [];
  const seconds = {
    compile: { before: 0, now: 0 },
    glb: { before: 0, now: 0 },
    qa: { before: 0, now: 0 },
  };
  let same = 0;
  const folders = new Set(Object.keys(now).map((k) => k.split('/')[0]));
  for (const key of Object.keys(before))
    if ((all || folders.has(key.split('/')[0])) && !now[key]) moved.push({ key, what: ['asset'] });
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

/** 0 all identical · 1 something moved · 2 something had no saved print, so nothing was proven for it. */
export const exitCode = (d: Diff): number => (d.moved.length > 0 ? 1 : d.added.length > 0 ? 2 : 0);

export function printLines(d: Diff): string[] {
  const speed = STAGES.map((s) => {
    const { before, now } = d.seconds[s];
    return `${s} ${before.toFixed(1)}s → ${now.toFixed(1)}s (${(before / Math.max(now, 1e-9)).toFixed(2)}×)`;
  }).join(' · ');
  return [
    ...d.moved.map((m) => `✗ ${m.key}: ${m.what.join(' and ')} changed`),
    ...(d.added.length > 0
      ? [
          `? not compared, nothing saved: ${d.added.join(', ')}. fix: on the tree before your change, bun run fingerprint --save <name>`,
        ]
      : []),
    d.moved.length === 0
      ? `✔ fingerprint: ${d.same} identical`
      : `✗ fingerprint: ${d.moved.length} moved, ${d.same} identical. fix: a refactor must keep the bytes; a wanted change needs \`bun run shots\` and its reason in the PR`,
    `  ${speed}`,
  ];
}

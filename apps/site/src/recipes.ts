// The TypeScript of every recipe file (multi-file recipes: siblings and nested folders) as raw text,
// each its own small chunk fetched on demand. Loaded with the source panel, never on the first page.

const ROOT = '../../../recipes/';
const sources = import.meta.glob<string>(
  ['../../../recipes/*/**/*.ts', '!../../../recipes/**/*.test.ts', '!../../../recipes/_*/**'],
  { query: '?raw', import: 'default' },
);
const FILES = Object.keys(sources)
  .map((p) => p.slice(ROOT.length))
  .sort();

/** The files of the recipe whose entry is `file` (`t34/t34.ts`), entry first. */
export function filesOf(file: string): string[] {
  const folder = `${file.split('/')[0]}/`;
  return [file, ...FILES.filter((f) => f !== file && f.startsWith(folder))];
}

export function sourceOf(file: string): Promise<string> {
  const load = sources[`${ROOT}${file}`];
  return load ? load() : Promise.reject(new Error(`recipes/${file} is not published`));
}

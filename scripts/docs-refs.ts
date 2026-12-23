// Docs are instructions that agents follow, so every reference in them must resolve: links and their
// #anchors, repository paths, `bun run` scripts, `t3d` commands with their flags and the one form to
// type them in, T3D_* codes, names imported from the package. Pure rules over (page, facts);
// lib/docs-facts.ts reads the facts from the code, lib/docs-markdown.ts the pages.
//   bun run scripts/docs-refs.ts [--json]

import { command } from './lib/command.ts';
import { type DocFacts, docFacts, docPages } from './lib/docs-facts.ts';
import { codeOf, type DocPage, linksOf } from './lib/docs-markdown.ts';
import { report, type Violation } from './lib/files.ts';

type Rule = (page: DocPage, facts: DocFacts) => Violation[];

/** Quotes commands and names that were wrong on purpose: only its links and codes are checked. */
const RECORD = 'docs/architecture/defect-catalogue.md';
/** Pages that tell an agent which name to type; research and engine pages quote other software. */
const INSTRUCTS =
  /^(README\.md|llms\.txt|recipes\/README\.md|\.claude\/skills\/|docs\/(README|idea\/|guides\/|playbooks\/|architecture\/(README|adding-|materials)))/;
/** Pages whose commands an agent copies: the same, plus the brain, the agents and the slash commands. */
const COPIED = /^(CLAUDE\.md|\.claude\/)/;
/** A sentence that says the thing does not exist may name it. */
const ABSENT = /\bplanned\b|\bnot built\b|\bdoes not exist\b|\bno such\b/i;

/** A name in a link as the file has it: `hero%20shot.png` is `hero shot.png`. */
function named(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg; // a lone `%` is no escape
  }
}

/** `docs/idea/x.md` + `../y.md` → `docs/y.md`. */
export function resolve(from: string, target: string): string {
  const out: string[] = [];
  const way = [...from.split('/').slice(0, -1), ...target.split('/').map(named)];
  for (const seg of way) {
    if (seg === '..') out.pop();
    else if (seg !== '.' && seg !== '') out.push(seg);
  }
  return out.join('/');
}

const wordsOf = (s: string): string[] =>
  s
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1);

/** The three candidates sharing the most words with `name`, shorter ones first. */
export function closest(name: string, candidates: Iterable<string>): string {
  const want = new Set(wordsOf(name));
  return [...candidates]
    .map((c) => ({ c, hits: wordsOf(c).filter((w) => want.has(w)).length }))
    .sort((a, b) => b.hits - a.hits || a.c.length - b.c.length)
    .slice(0, 3)
    .map(({ c }) => c)
    .join(', ');
}

/** This repository's main branch on GitHub: those links are checked like relative ones. */
const REPO =
  /^https:\/\/(?:raw\.githubusercontent\.com\/developerz-ai\/ts23d|github\.com\/developerz-ai\/ts23d\/(?:blob|tree|raw))\/main\/([^#?]*)/;

export const links: Rule = ({ file, text }, facts) =>
  linksOf(text).flatMap(({ target, line }) => {
    const repo = REPO.exec(target)?.[1];
    if (repo === undefined && /^[a-z][a-z+.-]*:/i.test(target)) return [];
    const [path = '', anchor] = target.split('#');
    const to = repo?.replace(/\/$/, '') ?? (path === '' ? file : resolve(file, path));
    if (!facts.exists(to)) {
      const fix = facts.near(to) ?? 'point it at the page that covers this now, or drop the link';
      return [{ file, line, message: `link to ${target}: ${to} does not exist`, fix }];
    }
    if (!anchor || !to.endsWith('.md')) return [];
    const slugs = facts.headings(to);
    const fix = `link one of its headings: ${closest(anchor, slugs)}`;
    return slugs.has(anchor)
      ? []
      : [{ file, line, message: `${to} has no heading #${anchor}`, fix }];
  });

const PATH =
  /(?<![\w./@>-])((?:src|scripts|recipes|apps|docs|examples|\.claude|\.github|\.dz)\/[\w@.,{}*/-]*[\w}*/])/g;
/** Not a reference: a template (`recipes/<name>/…`, `src/x.ts`) or output that git ignores. */
const TEMPLATE =
  /(^|\/)(x|y|foo|name|my_\w+)(\/|\.|$)|\.\.\.|(^|\/)(node_modules|dist|raw|local-\*)(\/|$)/;

export const paths: Rule = ({ file, text }, facts) =>
  codeOf(text).flatMap(({ code, line }) =>
    [...code.matchAll(PATH)].flatMap((m) => {
      const path = (m[1] ?? '').replace(/\/$/, '');
      const cut = /^[<…]/.test(code.slice(m.index + (m[1] ?? '').length));
      if (cut || TEMPLATE.test(path) || facts.exists(path)) return [];
      const fix = facts.near(path) ?? 'name the file that does this job now, or drop the sentence';
      return [{ file, line, message: `${path} does not exist`, fix }];
    }),
  );

export const scripts: Rule = ({ file, text }, facts) =>
  codeOf(text).flatMap(({ code, line }) => {
    const run = [...code.matchAll(/\bbun run (?:--[\w-]+ )*([\w./-]+(?::\w+)*)/g)]
      .map((m) => m[1] ?? '')
      .filter((name) => !/\/|\.ts$/.test(name) && !facts.scripts.has(name))
      .map((name) => ({
        file,
        line,
        message: `\`bun run ${name}\`: package.json has no script "${name}"`,
        fix: `use one of: ${closest(name, facts.scripts)}`,
      }));
    const only = [...code.matchAll(/verify --only ([a-z][\w,-]*)/g)]
      .flatMap((m) => (m[1] ?? '').split(','))
      .filter((step) => !facts.steps.has(step))
      .map((step) => ({
        file,
        line,
        message: `\`verify --only ${step}\`: not a gate step`,
        fix: `pick from ${[...facts.steps].join(', ')}`,
      }));
    return [...run, ...only];
  });

/** A command continued on the next row is one command, as the shell reads it. */
const joined = (code: string): string => code.replace(/\\\n/g, '');

const CLI = /(?:^|[\s(`$|&;])t3d ([a-z][\w-]*)([^\n|&;)`·#]*)/g;

export const cli: Rule = ({ file, text }, facts) =>
  codeOf(text).flatMap(({ code, line }) =>
    [...joined(code).matchAll(CLI)].flatMap(([, cmd = '', rest = '']) => {
      const flags = facts.commands.get(cmd);
      if (!flags) {
        const fix = `use one of: ${[...facts.commands.keys()].join(', ')}`;
        return [{ file, line, message: `\`t3d ${cmd}\`: no such command`, fix }];
      }
      const own = rest.split(' -- ')[0] ?? '';
      return [...own.matchAll(/(?<=[\s[])--[a-z][\w-]*/g)]
        .map(([flag]) => flag)
        .filter((flag) => !flags.has(flag))
        .map((flag) => ({
          file,
          line,
          message: `\`t3d ${cmd} ${flag}\`: ${cmd} takes no ${flag}`,
          fix: `use one of: ${closest(flag, flags)} (t3d ${cmd} --help)`,
        }));
    }),
  );

/**
 * One command form: `bun run t3d …` finds the CLI in a clone and in a project that installed the
 * package, and fails elsewhere; `bunx -p @developerz.ai/ts23d t3d …` is for a machine without either.
 */
const BARE = /(?<!\bbun run |@developerz\.ai\/ts23d |[\w@/.-])t3d ([a-z][\w-]*)\b(?!:)/g;

export const form: Rule = ({ file, text }, facts) =>
  INSTRUCTS.test(file) || COPIED.test(file)
    ? codeOf(text).flatMap(({ code, line: first }) =>
        [...code.matchAll(BARE)]
          .filter(([, cmd = '']) => facts.commands.has(cmd))
          .map((m) => ({
            file,
            line: first + code.slice(0, m.index).split('\n').length - 1,
            message: `\`${m[0]}\` is not on the PATH of whoever copies it`,
            fix: `write \`bun run ${m[0]}\``,
          })),
      )
    : [];

/** `T3D_X_*`, `T3D_X_…` and `T3D_X_<GATE>` stand for a family: at least one code starts so. */
const CODE = /(T3D_[A-Z0-9]+(?:_[A-Z0-9]+)*_?)([*…<])?/g;

export const codes: Rule = ({ file, text }, facts) =>
  [...text.matchAll(CODE)].flatMap((m) => {
    const [, named = '', family] = m;
    if (family ? [...facts.codes].some((c) => c.startsWith(named)) : facts.codes.has(named))
      return [];
    const line = text.slice(0, m.index).split('\n').length;
    const fix = `use one of: ${closest(named, facts.codes)} (docs/architecture/errors.md)`;
    return [{ file, line, message: `${m[0]} is not a code ts23d raises`, fix }];
  });

/** A default binding, a braced list and the entry point below the package. */
const IMPORT =
  /import\s+(?:type\s+)?(?:(\w+)\s*,?\s*)?(?:\*\s+as\s+\w+\s*|\{([^}]*)\}\s*)?(?:from\s*)?['"]@developerz\.ai\/ts23d(?:\/([^'"]+))?['"]/g;

export const imports: Rule = ({ file, text }, facts) =>
  codeOf(text).flatMap(({ code, line: first }) =>
    [...code.matchAll(IMPORT)].flatMap((m) => {
      const entry = m[3] ?? '';
      const from = `@developerz.ai/ts23d${entry && `/${entry}`}`;
      const line = first + code.slice(0, m.index).split('\n').length - 1;
      const exported = facts.exports.get(entry);
      if (!exported) {
        const fix = `use one of: ${[...facts.exports.keys()].filter(Boolean).join(', ')}`;
        return [{ file, line, message: `${from} is not an entry point`, fix }];
      }
      const whole =
        m[1] && !exported.has('default')
          ? [
              {
                file,
                line,
                message: `${from} has no default export`,
                fix: `name what you use: import { ${closest(m[1], exported).split(', ')[0]} } from '${from}'`,
              },
            ]
          : [];
      const named = (m[2] ?? '')
        .replace(/\/\/.*$/gm, '')
        .split(',')
        .map((n) => /^\s*(?:type\s+)?(\w+)/.exec(n)?.[1] ?? '')
        .filter((n) => n !== '' && !exported.has(n))
        .map((n) => {
          const at = [...facts.exports].find(([e, names]) => e !== '' && names.has(n))?.[0];
          const fix = at
            ? `import it from ${from.split('/', 2).join('/')}/${at}`
            : `use one of: ${closest(n, exported)}`;
          return { file, line, message: `${from} does not export ${n}`, fix };
        });
      return [...whole, ...named];
    }),
  );

/** `name(…)` and `camelCase` in a code span name something in the code. */
const CALL = /^(?:[a-z]\w*\.)?([A-Za-z_]\w{2,})\(/;
const CAMEL = /^([a-z]+[A-Z]\w*|[A-Z][a-z]+[A-Z]\w*)$/;

export const symbols: Rule = ({ file, text }, facts) => {
  if (!INSTRUCTS.test(file)) return [];
  const rows = text.split('\n');
  return codeOf(text).flatMap(({ code, line, inline }) => {
    const name = inline ? (CALL.exec(code) ?? CAMEL.exec(code))?.[1] : undefined;
    if (!name || facts.knows(name) || ABSENT.test(rows[line - 1] ?? '')) return [];
    const fix = `use one of: ${closest(name, facts.exports.get('') ?? [])}; if it is not built, say so`;
    return [{ file, line, message: `\`${name}\` is nowhere in the code`, fix }];
  });
};

const ON_RECORDS: readonly Rule[] = [links, codes];
export const RULES: readonly Rule[] = [...ON_RECORDS, paths, scripts, cli, form, imports, symbols];

export const check = (page: DocPage, facts: DocFacts): Violation[] =>
  (page.file === RECORD ? ON_RECORDS : RULES).flatMap((rule) => rule(page, facts));

if (import.meta.main) {
  await command(import.meta, ['--json']);
  const facts = docFacts();
  const found = docPages().flatMap((page) => check(page, facts));
  process.exitCode = report('docs-refs', found, process.argv.includes('--json'));
}

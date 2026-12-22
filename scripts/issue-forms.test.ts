// The GitHub issue forms parse and use only keys GitHub accepts. A form it rejects is silently not
// offered, and with blank issues off nobody could report anything (D634).

import { expect, it } from 'bun:test';

/** https://docs.github.com/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-githubs-form-schema */
const ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  markdown: ['value'],
  input: ['label', 'description', 'placeholder', 'value'],
  textarea: ['label', 'description', 'placeholder', 'value', 'render'],
  dropdown: ['label', 'description', 'multiple', 'options', 'default'],
  checkboxes: ['label', 'description', 'options'],
};
const TOP = ['name', 'description', 'title', 'labels', 'projects', 'assignees', 'type', 'body'];

interface Field {
  readonly type: string;
  readonly id?: string;
  readonly attributes: Readonly<Record<string, unknown>>;
}

/** What GitHub would reject in one form. */
function problems(text: string): string[] {
  let form: Record<string, unknown>;
  try {
    form = Bun.YAML.parse(text) as Record<string, unknown>;
  } catch (e) {
    return [`does not parse: ${e instanceof Error ? e.message : String(e)}`];
  }
  const body = (form['body'] ?? []) as Field[];
  const ids = body.flatMap((f) => (f.id ? [f.id] : []));
  return [
    ...Object.keys(form).filter((k) => !TOP.includes(k)),
    ...['name', 'description', 'body'].filter((k) => !form[k]).map((k) => `no ${k}`),
    ...ids.filter((id, i) => ids.indexOf(id) !== i).map((id) => `two fields '${id}'`),
    ...body.flatMap((f) =>
      Object.keys(f.attributes)
        .filter((k) => !ATTRIBUTES[f.type]?.includes(k))
        .map((k) => `${f.type}.${k}`),
    ),
  ];
}

it('catches a form that does not parse, a stray key and a repeated id', () => {
  expect(problems('name: x\nbody: [a: b: c')[0]).toContain('does not parse');
  const field = '  - type: input\n    id: a\n    attributes: { label: A, hint: no }\n';
  expect(problems(`name: x\ndescription: y\nbody:\n${field}${field}`)).toEqual([
    "two fields 'a'",
    'input.hint',
    'input.hint',
  ]);
});

it('every issue form is one GitHub accepts', async () => {
  let forms = 0;
  for await (const f of new Bun.Glob('.github/ISSUE_TEMPLATE/*.yml').scan({ dot: true })) {
    if (f.endsWith('/config.yml')) continue;
    forms++;
    expect({ f, problems: problems(await Bun.file(f).text()) }).toEqual({ f, problems: [] });
  }
  expect(forms).toBeGreaterThan(1);
});

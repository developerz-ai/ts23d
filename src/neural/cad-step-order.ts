// The ordering a CAD step program must keep (cad-steps.ts), checked on the normalised steps: it
// starts with an op that makes a solid, every id is new, every reference (`of`, `a`, `b`) names a
// solid made by an earlier step, and a boolean takes two different solids. Every refusal is
// T3D_CAD_PROGRAM naming the step.

import { cadInvalid } from './cad-step-fields.ts';

type Step = Readonly<Record<string, unknown>>;

/** Ops that make a solid from nothing: the program must start with one. */
export const CAD_MAKERS: readonly string[] = [
  'box',
  'cylinder',
  'cone',
  'sphere',
  'torus',
  'revolve',
  'extrude',
  'loft',
  'sweep',
  'import',
];
/** Fields that name an earlier solid. */
const REFS: readonly string[] = ['of', 'a', 'b'];

/** Refuse a program whose steps are out of order or reference what is not made yet. */
export function checkCadOrder(steps: readonly Step[]): void {
  const ops = steps.map((s) => String(s['op']));
  const first = ops[0];
  if (first === undefined)
    cadInvalid('program', 'has no steps', "start with a solid: { op: 'box', id, size }");
  if (!CAD_MAKERS.includes(first))
    cadInvalid(
      `step 0 (${first})`,
      `starts with '${first}', which needs a solid before it`,
      `start with one of: ${CAD_MAKERS.join(', ')}`,
    );
  const made = new Map<string, number>();
  steps.forEach((s, i) => {
    const at = `step ${i} (${ops[i]})`;
    for (const k of REFS) {
      const ref = s[k];
      if (typeof ref === 'string' && !made.has(ref))
        cadInvalid(
          `${at}.${k}`,
          `'${ref}' is not made by an earlier step`,
          `make '${ref}' before step ${i}, or use one of: ${[...made.keys()].join(', ') || 'none yet'}`,
        );
    }
    if (s['a'] !== undefined && s['a'] === s['b'])
      cadInvalid(at, `takes '${String(s['a'])}' twice`, 'give two different solids in a and b');
    const id = s['id'];
    if (typeof id !== 'string') return;
    const was = made.get(id);
    if (was !== undefined)
      cadInvalid(`${at}.id`, `'${id}' is already made by step ${was}`, 'give every step a new id');
    made.set(id, i);
  });
}

/** Ops that, dropped at a LOD by `upTo`, pass their first solid (`of`, `a`) on under their id. */
export const CAD_PASS_THROUGH: readonly string[] = [
  'fillet',
  'chamfer',
  'shell',
  'union',
  'subtract',
  'intersect',
];
const LOD_COUNT = 3;

/** Refuse a program whose `upTo` gates leave a step, or the output, using a solid that is not
 *  built at some LOD (a dropped maker, pattern or place; a pass-through of one), or a boolean
 *  whose two solids become one at some LOD (a dropped fillet of `a` passed on as `b`). */
export function checkCadLods(steps: readonly Step[], output: string): void {
  for (let lod = 0; lod < LOD_COUNT; lod++) {
    // id → the step that made it at this LOD, or the step that dropped it (gone).
    const built = new Map<string, boolean>();
    const droppedBy = new Map<string, number>();
    // id → the id of the solid it is at this LOD (a dropped pass-through is its first solid).
    const solid = new Map<string, string>();
    steps.forEach((s, i) => {
      const op = String(s['op']);
      const upTo = s['upTo'];
      const id = s['id'];
      if (typeof upTo !== 'number' || lod <= upTo) {
        for (const k of REFS) {
          const ref = s[k];
          if (typeof ref === 'string' && built.get(ref) !== true)
            cadInvalid(
              `step ${i} (${op}).${k}`,
              `uses '${ref}', which is not built at LOD${lod} (step ${droppedBy.get(ref)} has upTo below ${lod})`,
              `give step ${i} upTo: ${lod - 1}, or raise the upTo that drops '${ref}'`,
            );
        }
        const a = solid.get(String(s['a']));
        if (a !== undefined && a === solid.get(String(s['b'])))
          cadInvalid(
            `step ${i} (${op})`,
            `takes '${a}' twice at LOD${lod}: '${String(s['a'])}' and '${String(s['b'])}' are both '${a}' there (a dropped step passes its first solid on)`,
            `give step ${i} upTo: ${lod - 1}, or gate the step between them no lower than step ${i}`,
          );
        if (typeof id === 'string') {
          built.set(id, true);
          solid.set(id, id);
        }
        return;
      }
      if (typeof id !== 'string') return;
      const first = String(s['of'] ?? s['a']);
      const passes = CAD_PASS_THROUGH.includes(op);
      // Order checks ran first, so `first` was made earlier: it is built here or was dropped.
      built.set(id, passes && built.get(first) === true);
      const passed = solid.get(first);
      if (passes && passed !== undefined) solid.set(id, passed);
      if (built.get(id) !== true) droppedBy.set(id, passes ? (droppedBy.get(first) ?? i) : i);
    });
    if (built.get(output) !== true)
      cadInvalid(
        'output',
        `'${output}' is not built at LOD${lod} (step ${droppedBy.get(output)} has upTo below ${lod})`,
        `gate only fillets, chamfers, shells and booleans on the way to '${output}' (they pass their first solid on), or raise that upTo`,
      );
  }
}

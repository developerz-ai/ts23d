// Where proven units are kept: `.ts23d/units/<kind>/<name>.json`, one record per unit, its last run. A
// pass keeps its key; a failure keeps only what the unit cost, so it revokes an earlier pass of the
// same key (here, and in CI when the records of a run are laid over the older ones). Never committed.
// CI carries the folder between runs in its own cache (a pull request reads main's records and
// cannot write them) and publishes main's as `units.json` with the gallery, so `bun run setup` starts
// a fresh clone with what main already proved.
// A record also holds what the unit cost, which is how CI balances its jobs: no calibration.
//   T3D_FRESH=1 (or `bun run verify --fresh`)   ignore every record; passes are still saved

import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Unit, UnitResult } from './units.ts';

export const STORE = '.ts23d/units';

export interface UnitRecord {
  /** The key it passed with (unit-key.ts); '' when it failed, which no key equals. */
  readonly key: string;
  /** CPU seconds of its processes, every thread. */
  readonly cpu: number;
  /** Seconds from start to end beside the units it shared the machine with. */
  readonly wall?: number;
  /** Peak resident bytes. */
  readonly rss: number;
  readonly result: UnitResult;
}

export const fresh = (env: Readonly<Record<string, string | undefined>> = process.env): boolean =>
  env['T3D_FRESH'] === '1';

const pathOf = (id: string, dir: string): string => `${dir}/${id.replace(':', '/')}.json`;

function isRecord(v: unknown): v is UnitRecord {
  const r = v as Partial<UnitRecord> | null;
  return (
    typeof r?.key === 'string' &&
    Number.isFinite(r.cpu) &&
    Number.isFinite(r.rss) &&
    (r.wall === undefined || Number.isFinite(r.wall)) &&
    Array.isArray(r.result?.violations) &&
    Array.isArray(r.result?.warnings) &&
    Array.isArray(r.result?.rows)
  );
}

/** The unit's last run; undefined when there is none or it cannot be read (it just runs again). */
export async function readUnit(id: string, dir = STORE): Promise<UnitRecord | undefined> {
  const v: unknown = await Bun.file(pathOf(id, dir))
    .json()
    .catch(() => undefined);
  return isRecord(v) ? v : undefined;
}

const NOTHING: UnitResult = { violations: [], warnings: [], rows: [] };

/** Only a pass is a proof: a failure is stored without its key, so it runs, and prints, again. */
export async function saveUnit(id: string, r: UnitRecord, dir = STORE): Promise<void> {
  const failed = r.result.violations.length > 0;
  const path = pathOf(id, dir);
  await mkdir(dirname(path), { recursive: true });
  await Bun.write(path, `${JSON.stringify(failed ? { ...r, key: '', result: NOTHING } : r)}\n`);
}

/** Every pass as one object (CI publishes main's). */
export async function exportUnits(
  units: readonly Unit[],
  dir = STORE,
): Promise<Record<string, UnitRecord>> {
  const out: Record<string, UnitRecord> = {};
  for (const u of units) {
    const r = await readUnit(u.id, dir);
    if (r && r.key !== '') out[u.id] = r;
  }
  return out;
}

/** Take in published records for units that have none here; returns how many were added. */
export async function importUnits(
  published: unknown,
  units: readonly Unit[],
  dir = STORE,
): Promise<number> {
  const records = (published ?? {}) as Readonly<Record<string, unknown>>;
  let added = 0;
  // Only ids of real folders become paths: the file is downloaded.
  for (const { id } of units) {
    const r = records[id];
    if (!isRecord(r) || r.key === '' || r.result.violations.length > 0) continue;
    if (await readUnit(id, dir)) continue;
    await saveUnit(id, r, dir);
    added++;
  }
  return added;
}

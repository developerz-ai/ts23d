// A cast turret on a rolled hull. Failure first: both wore one smooth film, and the turret had no trace
// of the mould it came out of.
import { describe, expect, it } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { ARMOUR_PAINT } from '../_lib/finish/field.ts';
import { coveredShare } from '../_lib/hull/stretch.ts';
import { CAST_PAINT, flash } from './casting.ts';
import { green } from './plan.ts';
import { t34, t34_1941 } from './t34.ts';
import { castShell, turretShell } from './turret.ts';

describe('the T-34 turret', () => {
  for (const asset of [t34, t34_1941])
    it(`${asset.name}: is cast, and the hull is rolled`, () => {
      const { parts } = compiled(asset, 0);
      const mesh = (name: string) => {
        const m = parts.find((p) => p.name === name)?.mesh;
        if (!m) throw new Error(`no ${name}`);
        return m;
      };
      expect(coveredShare(mesh('turret_body'), [CAST_PAINT])).toBeGreaterThan(0.5);
      expect(coveredShare(mesh('hull'), [CAST_PAINT])).toBe(0);
      expect(coveredShare(mesh('hull'), [ARMOUR_PAINT])).toBeGreaterThan(0.9);
    });

  for (const kind of ['hex1943', 'cast1941'] as const)
    it(`${kind}: the mould's flash runs level round the whole casting, on its wall`, () => {
      const shell = turretShell(kind);
      const ridge = flash(castShell(shell, 0, green), shell.belt, 0.21, green);
      const bearings = new Set<number>();
      const wall = (i: number): number =>
        dmath.hypot(shell.belt[i]?.[0] ?? 0, shell.belt[i]?.[1] ?? 0);
      const widest = Math.max(...shell.belt.map((_, i) => wall(i)));
      for (let i = 0; i < ridge.positions.length; i += 3) {
        const [x = 0, y = 0, z = 0] = ridge.positions.slice(i, i + 3);
        expect(Math.abs(z - 0.21)).toBeLessThan(0.012);
        // A ray that slipped past the wall would have landed far inside, or not at all.
        expect(dmath.hypot(x, y)).toBeGreaterThan(0.55);
        expect(dmath.hypot(x, y)).toBeLessThan(widest + 0.01);
        bearings.add(Math.floor(((dmath.atan2(y, x) + Math.PI) / (2 * Math.PI)) * 24));
      }
      expect(bearings.size).toBeGreaterThanOrEqual(24);
    });
});

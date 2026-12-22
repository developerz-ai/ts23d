// The CI planner: every unit runs exactly once, no work means no job, long units bound the split.

import { describe, expect, it } from 'bun:test';
import { type Job, jobSeconds, MAX_JOBS, planJobs, type Todo } from './ci-plan.ts';

const todo = (...cpu: (number | undefined)[]): Todo[] =>
  cpu.map((c, i) => ({ id: `renders:r${String(i).padStart(2, '0')}`, cpu: c }));
const ids = (jobs: readonly Job[]): string[] => jobs.flatMap((j) => j.units.split(' ')).sort();

describe('planJobs', () => {
  it('starts no job when nothing changed', () => {
    expect(planJobs([])).toEqual([]);
  });

  it('gives every unit to exactly one job, and never an empty job', () => {
    const units = todo(...Array.from({ length: 110 }, (_, i) => 5 + ((i * 37) % 90)));
    const jobs = planJobs(units);
    expect(ids(jobs)).toEqual(units.map((u) => u.id).sort());
    expect(jobs.every((j) => j.units.length > 0)).toBe(true);
    expect(jobs.length).toBeLessThanOrEqual(MAX_JOBS);
  });

  it('uses the fewest jobs that fit the target', () => {
    expect(planJobs(todo(80, 80, 80, 80), 90)).toHaveLength(1);
    expect(planJobs(todo(...new Array(12).fill(80)), 90)).toHaveLength(3);
  });

  it('a unit longer than the target sets the pace, it does not scatter the small ones', () => {
    const units = [{ id: 'gate:head', cpu: 120 }, ...todo(...new Array(15).fill(10))];
    // Fifteen 10 s units end on the other three cores well before the 120 s gate does.
    expect(planJobs(units, 90)).toHaveLength(1);
  });

  it('places by wall time, onto the core that frees up first', () => {
    const long = { id: 'gate:long', cpu: 5, wall: 90 };
    const jobs = planJobs([...todo(30, 30, 30, 30), long], 90);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.units.startsWith('gate:long ')).toBe(true);
    // 14 s fit only beside the 76 s unit.
    expect(planJobs(todo(90, 85, 80, 80, 79, 78, 77, 76, 14), 90)).toHaveLength(2);
  });

  it('stops at the job limit when the work does not fit', () => {
    expect(planJobs(todo(...new Array(50).fill(400)), 90, 6)).toHaveLength(6);
  });

  it('splits the same whatever order the units come in, and costs an unknown unit', () => {
    const units = todo(80, undefined, 10, 80, undefined, 200, 5);
    expect(planJobs([...units].reverse(), 30)).toEqual(planJobs(units, 30));
    expect(jobSeconds(todo(undefined))).toBeGreaterThan(0);
  });
});

it('a job lasts as long as its busiest core, not its CPU time over the cores', () => {
  expect(jobSeconds(todo(120))).toBe(120);
  expect(jobSeconds(todo(70, 70, 70, 70, 70))).toBe(140);
  // A render that used several cores: what it took on a runner counts.
  const render = { id: 'renders:rts_barracks', cpu: 569, wall: 300 };
  expect(jobSeconds([render])).toBe(300);
  // Four of them want 569 s from each of the four cores.
  expect(jobSeconds([render, render, render, render])).toBe(569);
});

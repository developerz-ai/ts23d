// A clock for tests of job deadlines (not exported). It stands still, and each request to a fake server
// takes a second of it: a job with a short deadline then ends after the same request on any machine. With
// real milliseconds a busy one ran out of time before the task was made that the test is about.

import { setSystemTime } from 'bun:test';
import type { WireFetch } from './wire.ts';

/** 2026-01-01, milliseconds. */
const START = 1_767_225_600_000;
/** What one request takes, milliseconds. */
const REQUEST = 1000;
let now = START;

/** Before each test. */
export const stopClock = (): void => {
  now = START;
  setSystemTime(now);
};
/** After the last: the time of day again. */
export const startClock = (): void => {
  setSystemTime();
};
/** `inner`, by the stopped clock. */
export const timed =
  (inner: WireFetch): WireFetch =>
  (url, init) => {
    now += REQUEST;
    setSystemTime(now);
    return inner(url, init);
  };
/** The job deadline that leaves room for `n` requests. */
export const roomFor = (n: number): number => n * REQUEST;

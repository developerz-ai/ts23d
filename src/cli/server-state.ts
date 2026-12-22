// $TS23D_HOME/neural/server.pid: which process `t3d server start` started, and whether that very
// process still runs.

import { readFileSync } from 'node:fs';
import { procAlive } from './queue/liveness.ts';
import type { TierPaths } from './tier-paths.ts';

export interface ServerState {
  readonly pid: number;
  /** Its kernel start time: server.pid outlives a reboot, and the pid may be anyone's by then. */
  readonly start?: string;
  readonly port: number;
  readonly profile: string;
  readonly cmd: readonly string[];
  readonly log: string;
  readonly startedAt: string;
}

function readState(p: TierPaths): ServerState | undefined {
  try {
    return JSON.parse(readFileSync(p.pidFile, 'utf8')) as ServerState;
  } catch {
    return undefined;
  }
}

/** The state file's server, when that very process still runs. */
export async function runningServer(p: TierPaths): Promise<ServerState | undefined> {
  const st = readState(p);
  return st && (await procAlive(st)) ? st : undefined;
}

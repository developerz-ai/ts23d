// More CPU tokens for a command that already runs and could use them: taken only when they are free
// at this moment and nobody waits, never waited for. So a build on an idle machine uses idle cores,
// and on a busy one it stays the single-threaded job it queued as. Free tokens are not enough:
// what does not queue (tests, a browser) shows in the load average and the available memory.

import { randomUUID } from 'node:crypto';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { type Env, loadConfig, machineCores } from './config.ts';
import { grantedCpu } from './held.ts';
import { type Alive, lineup, liveTicket } from './lineup.ts';
import { type Machine, type Proc, procAlive, procOf, thisMachine } from './liveness.ts';
import { memAvailableGb } from './status.ts';
import { claimTicket, listTickets, releaseTicket, type Ticket, tidy } from './tickets.ts';

/** Memory one more process with a compiled heavy asset may take, and what must stay free. */
const GB_EACH = 3;

export interface Spare {
  readonly weight: number;
  release(): Promise<void>;
}

/** What the queue reads from the world; tests pass their own. */
export interface SpareOptions {
  readonly env?: Env;
  readonly cores?: number;
  readonly load?: number;
  readonly memGb?: number | undefined;
  readonly alive?: Alive;
  readonly self?: Proc;
  readonly machine?: Machine;
  readonly cmd?: string;
}

/** Up to `want` more tokens, or undefined: none free, the machine is busy, or the queue is off. */
export async function spareCpu(want: number, o: SpareOptions = {}): Promise<Spare | undefined> {
  const env = o.env ?? process.env;
  const cores = o.cores ?? machineCores();
  const cfg = await loadConfig(env, cores);
  if (cfg.mode === 'off') return undefined;
  const mem = 'memGb' in o ? o.memGb : await memAvailableGb();
  const room = Math.min(
    want,
    Math.floor(cores - (o.load ?? loadavg()[0] ?? 0)),
    mem === undefined ? want : Math.floor(mem / GB_EACH) - 1,
  );
  // Under a bigger grant (`bun run shots` on 12 cores) this is one worker of a pool that already
  // fills what it was given.
  if (room < 1 || (grantedCpu(env) ?? 1) > 1) return undefined;
  const dir = join(cfg.dir, 'cpu');
  const machine = o.machine ?? (await thisMachine());
  const live = liveTicket(machine, o.alive ?? procAlive);
  try {
    const now = await lineup(dir, cfg.capacity.cpu, live);
    const weight = Math.min(room, cfg.capacity.cpu - now.inUse);
    if (weight < 1 || now.live.some((s) => s.state === 'waiting')) return undefined;
    const token = randomUUID().replaceAll('-', '');
    const ticket: Ticket = {
      v: 1,
      weight,
      token,
      host: machine.host,
      boot: machine.boot,
      procs: [o.self ?? (await procOf(process.pid))],
      cmd: `${o.cmd ?? `t3d ${process.argv.slice(2).join(' ')}`} (helpers)`.slice(0, 200),
      cwd: process.cwd(),
      since: new Date().toISOString(),
    };
    const seq = await claimTicket(dir, ticket, { sleep: (ms) => Bun.sleep(ms) });
    if (seq === undefined) return undefined;
    const release = async (): Promise<void> => {
      if (await releaseTicket(dir, seq, token)) await tidy(dir, await listTickets(dir), live);
    };
    // Someone may have come in between the look and the claim: then the cores are theirs.
    const mine = (await lineup(dir, cfg.capacity.cpu, live)).live.find((s) => s.seq === seq);
    if (mine?.state === 'running') return { weight, release };
    await release();
    return undefined;
  } catch {
    return undefined; // a queue that cannot be read grants nothing extra; acquire() said why
  }
}

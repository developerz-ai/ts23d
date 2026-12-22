// Tools die with t3d. nodeExec (tool-spawn.ts) starts every tool in its own process group, so a
// timeout can kill the tool's children too — which also means Ctrl-C on the terminal, or closing
// it, no longer reaches them. This file keeps the live tool pids and what to undo for them (a job's
// temp directory, `onReap`); on the first one it installs SIGINT, SIGTERM and SIGHUP handlers that
// SIGKILL each tool's process group, then re-raise the signal so t3d exits with the conventional
// status (130 / 143 / 129). When the host has its own handler for that signal, the signal is left
// to it and the reaper stays armed for every later signal. A plain exit (an error elsewhere, a
// host's process.exit) reaps too. Under `nohup` SIGHUP stays ignored. Long-lived processes started
// on purpose (a Blender session, a model server) are not tracked: they are meant to outlive t3d.
// `onToolChild` tells a listener about each tool as it starts.

const live = new Set<number>();
const listeners = new Set<(pid: number) => void>();
const undos = new Set<() => void>();
let installed = false;

/** Hear of every tool as it starts (the CLI's queue lists it on its ticket); returns the undo. */
export function onToolChild(listener: (pid: number) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Run `undo` if a signal or an exit ends the tools; the returned function takes it back. */
export function onReap(undo: () => void): () => void {
  install();
  undos.add(undo);
  return () => {
    undos.delete(undo);
  };
}

/** SIGKILL the process group of every tracked tool (the process alone on Windows), then undo. */
function reap(): void {
  for (const pid of live)
    try {
      process.kill(process.platform === 'win32' ? pid : -pid, 'SIGKILL');
    } catch {
      // Already gone between its exit and its untrack: nothing left to kill.
    }
  live.clear();
  for (const undo of undos)
    try {
      undo();
    } catch (e) {
      console.error(`t3d: cleaning up after a killed tool failed: ${String(e)}`);
    }
  undos.clear();
}

/** SIGHUP is ignored by this process (`nohup t3d …`): a handler would make it deadly again. */
function ignoresHangup(): boolean {
  try {
    const status = process.getBuiltinModule('node:fs').readFileSync('/proc/self/status', 'utf8');
    return (
      (Number.parseInt(/^SigIgn:\s*([0-9a-f]+)$/m.exec(status)?.[1]?.slice(-1) ?? '0', 16) & 1) ===
      1
    );
  } catch {
    return false; // no /proc: nothing says it is ignored
  }
}

/** On a signal: reap, then, when no host handler is left to decide, stop listening and re-raise
 *  it. A host that handles the signal keeps the reaper armed for the tools it starts later. */
function install(): void {
  if (installed) return;
  installed = true;
  process.on('exit', reap);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    if (signal === 'SIGHUP' && ignoresHangup()) continue;
    const onSignal = (): void => {
      reap();
      if (process.listenerCount(signal) > 1) return;
      process.removeListener(signal, onSignal);
      process.kill(process.pid, signal);
    };
    process.on(signal, onSignal);
  }
}

/** Track a running tool; call the returned function when it has exited. */
export function trackChild(pid: number): () => void {
  install();
  live.add(pid);
  for (const listener of listeners) listener(pid);
  return () => {
    live.delete(pid);
  };
}

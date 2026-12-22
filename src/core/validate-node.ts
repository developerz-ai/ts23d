// The options of `ctx.socket` and `ctx.emitter`, checked at the call: both become empty nodes that
// only an engine reads, so nothing after the build would notice a misspelt kind or a missing rate.

import { Ts23dError } from './errors.ts';
import type {
  Emitter,
  EmitterOptions,
  ParticleEmitterOptions,
  Socket,
  SocketOptions,
  SoundEmitterOptions,
} from './part.ts';
import { checkKeys, checkWord, type Keys } from './suggest.ts';
import { checkNumber, checkPoint, show } from './units-check.ts';
import { checkObject, MOVED } from './validate-part.ts';

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });
};

const SOCKET: Keys<SocketOptions> = { kind: true, dir: true, data: true, at: true, parent: true };
const SOCKETS: Readonly<Record<Socket['kind'], true>> = {
  seat: true,
  mount: true,
  camera: true,
  audio: true,
  attach: true,
  spawn: true,
  interact: true,
  light: true,
};
const DIR_MEANT = { ...MOVED, axis: 'dir', direction: 'dir', type: 'kind' };

export function checkSocket(asset: string, name: string, o: SocketOptions): void {
  const where = `socket '${name}' in '${asset}'`;
  checkObject(where, o, `ctx.socket('${name}', { kind: 'attach', at: [0, 0, 1] })`);
  checkKeys(where, o, SOCKET, { ...DIR_MEANT, extras: 'data' });
  checkWord(`${where} kind`, o.kind, SOCKETS);
  if (o.dir !== undefined) checkPoint(`${where} dir`, o.dir, 'dir: [1, 0, 0]');
}

const PARTICLES: Keys<ParticleEmitterOptions> = {
  kind: true,
  dir: true,
  rate: true,
  life: true,
  size: true,
  color: true,
  speed: true,
  spreadDeg: true,
  when: true,
  at: true,
  parent: true,
};
const SOUND: Keys<SoundEmitterOptions> = {
  kind: true,
  clip: true,
  loop: true,
  gain: true,
  when: true,
  refDistance: true,
  maxDistance: true,
  at: true,
  parent: true,
};
const EMITTERS: Readonly<Record<Emitter['kind'] | 'sound', true>> = {
  smoke: true,
  steam: true,
  dust: true,
  muzzle: true,
  fire: true,
  sparks: true,
  sound: true,
};
const WHEN: Readonly<Record<NonNullable<EmitterOptions['when']>, true>> = {
  always: true,
  moving: true,
  event: true,
};

export function checkEmitter(asset: string, name: string, o: EmitterOptions): void {
  const where = `emitter '${name}' in '${asset}'`;
  checkObject(where, o, "{ kind: 'smoke', rate: 20, life: 2, size: [0.1, 0.6] }");
  checkWord(`${where} kind`, o.kind, EMITTERS);
  if (o.when !== undefined) checkWord(`${where} when`, o.when, WHEN);
  if (o.kind === 'sound') {
    checkKeys(where, o, SOUND, { ...MOVED, sound: 'clip', volume: 'gain' });
    if (
      !((o.clip as unknown as { samples?: unknown } | undefined)?.samples instanceof Float32Array)
    )
      invalid(`${where} has no sound clip`, 'pass a rendered one: clip: sound.engine({ … })');
    return;
  }
  checkKeys(where, o, PARTICLES, { ...DIR_MEANT, colour: 'color', spread: 'spreadDeg' });
  checkNumber(`${where} rate`, o.rate, 'give particles per second, e.g. rate: 20', { above: 0 });
  checkNumber(`${where} life`, o.life, 'give seconds a particle lives, e.g. life: 2', { above: 0 });
  const size: unknown = o.size;
  if (
    !(
      Array.isArray(size) &&
      size.length === 2 &&
      [...size].every((v) => Number.isFinite(v) && v >= 0)
    )
  )
    invalid(
      `${where} size is ${show(size)}, not a start and an end size`,
      'give both in metres: size: [0.1, 0.6]',
    );
  if (o.dir !== undefined) checkPoint(`${where} dir`, o.dir, 'dir: [0, 0, 1]');
}

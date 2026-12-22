import { describe, expect, it } from 'bun:test';
import { magnitudeAt, rms, seamJump } from './analyze.ts';
import { SAMPLE_RATE } from './clip.ts';
import { mechanism } from './mechanism.ts';
import { ui } from './ui.ts';
import { encodeWav } from './wav.ts';

describe('sound.mechanism', () => {
  it('rejects unknown kinds, materials and out-of-range speed', () => {
    // @ts-expect-error — an unknown kind from untyped input
    expect(() => mechanism({ kind: 'groan', material: 'oak' })).toThrow('T3D_AUDIO_INVALID');
    expect(() => mechanism({ kind: 'creak', material: 'cheese' })).toThrow('T3D_AUDIO_MATERIAL');
    expect(() => mechanism({ kind: 'creak', material: 'oak', speed: 3 })).toThrow(
      'T3D_AUDIO_INVALID',
    );
  });

  it('renders every kind, audibly, deterministically', () => {
    for (const kind of ['creak', 'squeak', 'whine', 'rattle', 'hiss', 'clunk'] as const) {
      const a = mechanism({ kind, material: 'steel', seed: 5 });
      expect(rms(a)).toBeGreaterThan(0.02);
      expect(Bun.hash(encodeWav(a))).toBe(
        Bun.hash(encodeWav(mechanism({ kind, material: 'steel', seed: 5 }))),
      );
    }
  });

  it('a one-shot hiss shorter than its 0.25 s release still fades in and out', () => {
    // hold was duration − 0.25 < 0: the envelope went negative and the clip began at full level.
    for (const duration of [0.05, 0.1, 0.2]) {
      const x = mechanism({ kind: 'hiss', material: 'steel', duration, loop: false }).samples;
      const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      const edge = (from: number): number =>
        x.slice(from, from + 8).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak).toBeGreaterThan(0.5);
      expect(edge(0)).toBeLessThan(peak * 0.1);
      expect(edge(x.length - 8)).toBeLessThan(peak * 0.1);
    }
  });

  it('whine sits at teeth × shaft rate', () => {
    const w = mechanism({ kind: 'whine', material: 'steel', rpm: 1500, teeth: 30 });
    const mesh = (1500 / 60) * 30;
    expect(magnitudeAt(w, mesh)).toBeGreaterThan(magnitudeAt(w, mesh * 1.3) * 10);
  });

  it('looping kinds loop seamlessly; one-shots do not claim to', () => {
    // Measured seam jump (whine 1.102, hiss 0.266, rattle 0.0009) + 10 %.
    const bound = { whine: 1.21, hiss: 0.29, rattle: 0.001 } as const;
    for (const kind of ['whine', 'rattle', 'hiss'] as const) {
      const c = mechanism({ kind, material: 'steel' });
      expect(c.loop).toBe(true);
      expect(seamJump(c)).toBeLessThan(bound[kind]);
    }
    expect(mechanism({ kind: 'creak', material: 'oak' }).loop).toBe(false);
  });
});

/** Largest step between neighbouring samples inside the clip. */
const largestStep = (x: Float32Array): number =>
  x.reduce((m, v, i) => (i ? Math.max(m, Math.abs(v - (x[i - 1] ?? 0))) : 0), 0);

describe('sound.mechanism clicks', () => {
  it('closes a loop shorter than its crossfade', () => {
    // The 0.12 s crossfade ran past a 0.05 s loop, so its end never reached the head.
    for (const [kind, material] of [
      ['whine', 'steel'],
      ['squeak', 'steel'],
      ['creak', 'glass'],
    ] as const) {
      const c = mechanism({ kind, material, speed: 1, duration: 0.05, loop: true });
      const x = c.samples;
      expect(x.length).toBe(2400);
      const seam = Math.abs((x[0] ?? 0) - (x[x.length - 1] ?? 0));
      expect(seam).toBeLessThanOrEqual(largestStep(x));
    }
  });

  it('gives a loop the samples it asked for, wherever its seconds fall between two', () => {
    const { samples } = mechanism({ kind: 'hiss', material: 'steel', duration: 0.05001 });
    expect(samples.length).toBe(Math.round(0.05001 * SAMPLE_RATE));
  });

  it('ends every one-shot in silence, however it rings', () => {
    for (const kind of ['creak', 'squeak', 'whine', 'rattle', 'hiss', 'clunk'] as const)
      for (const duration of [0.3, 1.4]) {
        const x = mechanism({ kind, material: 'steel', duration, loop: false }).samples;
        expect(Math.max(...x.slice(-4).map(Math.abs))).toBeLessThan(0.01);
      }
  });
});

describe('sound.mechanism names', () => {
  it('default name is unique per parameter set; defaults keep the short name', () => {
    expect(mechanism({ kind: 'creak', material: 'oak', speed: 0.5, seed: 1 }).name).toBe(
      'creak_oak',
    );
    const w = { kind: 'whine', material: 'steel' } as const;
    const names = [
      mechanism(w),
      mechanism({ ...w, seed: 2 }),
      mechanism({ ...w, speed: 0.9 }),
      mechanism({ ...w, duration: 1 }),
      mechanism({ ...w, rpm: 1500 }),
      mechanism({ ...w, teeth: 30 }),
      mechanism({ ...w, loop: false }),
    ].map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('sound.ui', () => {
  it('rejects unknown kinds and fractional seeds', () => {
    // @ts-expect-error — an unknown kind from untyped input
    expect(() => ui({ kind: 'boing', seed: 1 })).toThrow('T3D_AUDIO_INVALID');
    expect(() => ui({ kind: 'blip', seed: 0.5 })).toThrow('T3D_AUDIO_INVALID');
  });

  it('seed varies the effect, and the same seed repeats it', () => {
    for (const kind of ['blip', 'pickup', 'laser', 'hit', 'powerup'] as const) {
      const a = encodeWav(ui({ kind, seed: 1 }));
      expect(Bun.hash(a)).toBe(Bun.hash(encodeWav(ui({ kind, seed: 1 }))));
      expect(Bun.hash(a)).not.toBe(Bun.hash(encodeWav(ui({ kind, seed: 2 }))));
    }
  });
});

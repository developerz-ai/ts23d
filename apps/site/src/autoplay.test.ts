import { describe, expect, test } from 'bun:test';
import { playingOnArrival } from './autoplay.ts';

const base = {
  fresh: true,
  mode: 'studio',
  playing: false,
  moves: false,
  reduced: false,
} as const;

// Failure first (D1438): only what lives in water played, so the ranger and the dragon stood in their rest
// pose and were reported as having no animations.
describe('playback when a subject arrives on screen', () => {
  test('switching the tier while a Scene plays keeps the scenario playing', () => {
    // ranger in Scene mode, playing; the tier toggle makes the arrival fresh but stays in Scene.
    expect(playingOnArrival({ ...base, mode: 'scene', playing: true })).toBe(true);
    expect(playingOnArrival({ ...base, mode: 'scene', playing: true, moves: true })).toBe(true);
    expect(playingOnArrival({ ...base, mode: 'scene', playing: false })).toBe(false);
  });

  test('a fresh Studio subject moves by itself when it has a clip and motion is allowed', () => {
    expect(playingOnArrival({ ...base, moves: true })).toBe(true);
    expect(playingOnArrival({ ...base, playing: true })).toBe(false);
    expect(playingOnArrival({ ...base, moves: true, reduced: true })).toBe(false);
  });

  test('the same subject again (another LOD, a mode switch) keeps what the visitor chose', () => {
    for (const mode of ['studio', 'scene'] as const)
      for (const playing of [true, false])
        expect(playingOnArrival({ ...base, fresh: false, mode, playing, moves: true })).toBe(
          playing,
        );
  });
});

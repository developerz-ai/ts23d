import { describe, expect, spyOn, test } from 'bun:test';
import type { StageState } from './showcase.ts';
import { stagePress } from './stage-button.ts';

/** A button on a browser where the WebGL probe says `webGl` and starting the stage does `start`. */
function button(webGl: boolean, start: () => Promise<{ toggle(): void }>) {
  const said: StageState[] = [];
  let started = 0;
  const press = stagePress({
    webGl: () => webGl,
    start: () => {
      started++;
      return start();
    },
    say: (state) => said.push(state),
  });
  return { said, press, started: () => started };
}

describe('stagePress', () => {
  test('a renderer that fails after the probe ends in the fallback, not on "Loading 3D…"', async () => {
    const log = spyOn(console, 'error').mockImplementation(() => undefined);
    const { said, press } = button(true, async () => {
      throw new Error('THREE.WebGLRenderer: Error creating WebGL context.');
    });
    await press();
    expect(said).toEqual(['loading', 'failed']);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  test('without WebGL nothing is loaded', async () => {
    const { said, press, started } = button(false, async () => ({ toggle: () => undefined }));
    await press();
    expect(said).toEqual(['failed']);
    expect(started()).toBe(0);
  });

  test('the first press starts the stage, the next ones pause and resume it', async () => {
    let toggled = 0;
    const { said, press, started } = button(true, async () => ({ toggle: () => void toggled++ }));
    await press();
    await press();
    await press();
    expect([started(), toggled, said]).toEqual([1, 2, ['loading']]);
  });
});

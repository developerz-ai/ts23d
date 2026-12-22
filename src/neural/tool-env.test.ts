import { afterEach, describe, expect, test } from 'bun:test';
import { toolEnv } from './tool-env.ts';
import { nodeExec } from './tool-spawn.ts';

const CREDENTIALS = [
  'MESHY_API_KEY',
  'KUBEEZ_API_KEY',
  'KEY_ROUTER_KEY',
  'KEY_ROUTER_URL',
  'HF_TOKEN',
  'GH_TOKEN',
  'OPENAI_APIKEY',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_ACCESS_KEY_ID',
  'npm_config__authToken',
  'DB_PASSWORD',
  'SENTRY_DSN',
  'SSH_AUTH_SOCK',
];
/** What Blender, Vulkan, Python and a display need: a filter that drops these breaks the tool. */
const NEEDED = [
  'PATH',
  'HOME',
  'DISPLAY',
  'WAYLAND_DISPLAY',
  'XAUTHORITY',
  'XDG_RUNTIME_DIR',
  'VK_DRIVER_FILES',
  'LD_LIBRARY_PATH',
  'BLENDER_USER_RESOURCES',
  'CUDA_VISIBLE_DEVICES',
  'TS23D_HOME',
  'T3D_NVIDIA_SMI',
  'TMPDIR',
  'LANG',
];

describe('toolEnv', () => {
  test('credentials are withheld by name, and URLs with a password by value', () => {
    const env = Object.fromEntries(CREDENTIALS.map((k) => [k, 'x']));
    expect(toolEnv({ ...env, DATABASE_URL: 'postgres://me:pw@db/x' })).toEqual({});
  });

  test('what a tool needs to run is passed on unchanged', () => {
    const env = Object.fromEntries(NEEDED.map((k) => [k, `/v/${k}`]));
    const url = { HTTPS_PROXY: 'http://proxy:3128', DOCS_URL: 'https://user@example.com/a:b' };
    expect(toolEnv({ ...env, ...url, GONE: undefined })).toEqual({ ...env, ...url });
  });
});

describe('nodeExec', () => {
  const NAME = 'T3D_TEST_API_KEY';
  afterEach(() => {
    delete process.env[NAME];
    delete process.env['T3D_TEST_PLAIN'];
  });

  // Asks for the two names only: a failing test must never print the real environment.
  const ASK = `echo "$\{${NAME}-withheld} $\{T3D_TEST_PLAIN-withheld}"`;

  test('a spawned tool sees no API key of this process, and still sees the rest', async () => {
    process.env[NAME] = 'leaked';
    process.env['T3D_TEST_PLAIN'] = 'passed';
    const p = await nodeExec('sh', ['-c', ASK], { timeoutMs: 10_000, maxBytes: 1024 });
    expect(p.stdout.trim()).toBe('withheld passed');
  });
});

// credentialUrlProblem: which URLs may carry a key.

import { describe, expect, test } from 'bun:test';
import { credentialUrlProblem, serverUrl } from './credential-url.ts';

describe('credentialUrlProblem', () => {
  test('refuses plain http to another host, userinfo and non-URLs, never echoing them', () => {
    expect(credentialUrlProblem('http://router.example.com')).toContain('not https');
    expect(credentialUrlProblem('http://10.0.0.5:8080')).toContain('not https');
    const p = credentialUrlProblem('https://admin:hunter2@router.example.com');
    expect(p).toContain('user name or password');
    expect(p).not.toContain('hunter2');
    expect(credentialUrlProblem('router.example.com')).toBe('is not a URL');
    expect(credentialUrlProblem(undefined)).toBe('is not a URL');
    expect(credentialUrlProblem('ftp://router.example.com')).toContain('not https');
  });
  test('accepts https anywhere and http to loopback', () => {
    for (const u of [
      'https://router.example.com',
      'http://localhost:4000',
      'http://127.0.0.1:8190',
      'http://[::1]:8080/',
    ])
      expect(credentialUrlProblem(u)).toBeUndefined();
  });
});

describe('serverUrl', () => {
  test('refuses a password, a user name or a query: the URL is the adapter id in record.json', () => {
    for (const u of [
      'https://admin:hunter2@gpu.example.com',
      'https://hunter2@gpu.example.com/',
      'https://gpu.example.com/?token=hunter2',
      'gpu://admin:hunter2@gpu.example.com',
      'gpu:8190/?token=hunter2',
    ]) {
      let said = '';
      try {
        serverUrl(u, "'http://127.0.0.1:8190'");
      } catch (e) {
        said = `${String(e)} ${(e as { fix: string }).fix}`;
      }
      expect(said).toContain('T3D_NEURAL_FAILED');
      expect(said).not.toContain('hunter2');
    }
  });
  test('keeps any other root as it was written, without trailing slashes (committed ids)', () => {
    expect(serverUrl('http://127.0.0.1:8190/', '')).toBe('http://127.0.0.1:8190');
    expect(serverUrl('http://GPU.local:8190/proxy//', '')).toBe('http://GPU.local:8190/proxy');
  });
});

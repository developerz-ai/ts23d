// credentialUrlProblem: which URLs may carry a key.

import { describe, expect, test } from 'bun:test';
import { comfyAdapter } from './comfy-adapter.ts';
import { credentialUrlProblem, serverUrl } from './credential-url.ts';
import { httpAdapter } from './http-adapter.ts';
import { openaiImageAdapter } from './openai-image-adapter.ts';
import { shown } from './wire-errors.ts';

describe('credentialUrlProblem', () => {
  test('refuses plain http to another host, userinfo and non-URLs, never echoing them', () => {
    expect(credentialUrlProblem('http://router.example.com')).toContain('not https');
    expect(credentialUrlProblem('http://10.0.0.5:8080')).toContain('not https');
    const p = credentialUrlProblem('https://admin:hunter2@router.example.com');
    expect(p).toContain('user name or password');
    expect(p).not.toContain('hunter2');
    expect(credentialUrlProblem('router.example.com')).toBe('is not a URL');
    expect(credentialUrlProblem(undefined)).toBe('is not a URL');
    const headers = { 'x-api-key': 'Tenant-77aa30' };
    expect(credentialUrlProblem('https://tenant-77aa30.h.example', headers)).toContain('host name');
    expect(credentialUrlProblem('https://h.example', headers)).toBeUndefined();
    // A call that sends no header is not judged by the key of another.
    expect(credentialUrlProblem('https://tenant-77aa30.h.example')).toBeUndefined();
    expect(() =>
      serverUrl('https://h.example/Root-55bb12', 'x', { 'x-api-key': 'Root-55bb12' }),
    ).toThrow('repeats a credential');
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
      'https://gpu.example.com/?',
      'https://gpu.example.com/#',
      'gpu://admin:hunter2@gpu.example.com',
      'gpu:8190/?token=hunter2',
      // Parsed as user:password without the slashes, or not parsed at all.
      'http:admin:hunter2@gpu.example.com',
      'http:/admin:hunter2@gpu.example.com',
      'http://admin:hunter2@gpu.example.com:port',
      'admin:hunter2@gpu.example.com',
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
  test('headers go to https or this machine only; a server without them may be plain http', () => {
    const headers = { authorization: 'Bearer hunter2' };
    const at = (url: string, h?: Record<string, string>) => () => serverUrl(url, '', h);
    expect(at('http://10.0.0.5:8190', headers)).toThrow('not https');
    for (const url of ['https://gpu.example.com', 'http://127.0.0.1:8190'])
      expect(at(url, headers)()).toBe(url);
    for (const h of [undefined, {}])
      expect(at('http://10.0.0.5:8190', h)()).toBe('http://10.0.0.5:8190');
  });
  test('the adapters that take headers pass them on to that check', () => {
    const o = { url: 'http://10.0.0.5:8190', headers: { 'x-api-key': 'hunter2' } };
    for (const make of [
      () => httpAdapter(o),
      () => comfyAdapter({ ...o, workflow: {}, outputs: ['9'] }),
      () => openaiImageAdapter({ ...o, model: 'm' }),
    ])
      expect(make).toThrow('not https');
  });
  test('keeps any other root as it was written, without trailing slashes (committed ids)', () => {
    expect(serverUrl('http://127.0.0.1:8190/', '')).toBe('http://127.0.0.1:8190');
    expect(serverUrl('http://GPU.local:8190/proxy//', '')).toBe('http://GPU.local:8190/proxy');
  });
});

test('shown: scheme, host and path; no user name, password or query, however it is written', () => {
  expect(shown('https://cdn.example.com/a/b.png?sig=hunter2#x')).toBe(
    'https://cdn.example.com/a/b.png?…',
  );
  expect(shown('http:me:hunter2@gpu:8190/refine')).toBe('http://gpu:8190/refine');
  for (const u of ['http://me:hunter2@gpu:port/x', 'me:hunter2@gpu', '//me:hunter2@gpu'])
    expect(shown(u)).not.toContain('hunter2');
});

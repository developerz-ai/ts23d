// The register of what this process sends as a credential, and the filter in front of every text.

import { describe, expect, test } from 'bun:test';
import {
  bytesHoldSecret,
  clean,
  cleanDeep,
  holdsSecret,
  keepHeaders,
  keepUrl,
  plainId,
  quote,
  said,
  saidAddress,
} from './secrets.ts';

describe('a registered credential', () => {
  test('is found in any case, URL-encoded, escaped in JSON, and without its scheme', () => {
    keepHeaders({ authorization: 'Bearer Tok/En+1"x9' });
    for (const s of ['Bearer Tok/En+1"x9', 'tok/en+1"X9', 'Tok%2FEn%2B1%22x9', 'Tok/En+1\\"x9'])
      expect(clean(`a ${s} b`)).toBe('a … b');
  });
  test('of a compound header is found by its parts', () => {
    keepHeaders({
      cookie: 'sid=cookie-part-1; theme=dark',
      'x-auth': 'Basic bWU6YmFzaWMtcGFzcy0x',
    });
    expect(clean('sid cookie-part-1, me:basic-pass-1 or basic-pass-1; theme dark')).toBe(
      'sid …, … or …; theme dark',
    );
  });
  test('of a URL: its password, its one user name, and what signs it, also when it does not parse', () => {
    keepUrl('https://me:url-pass-1@host.test/x?X-Amz-Signature=sig-value-1&size=large-image');
    keepUrl('http://token-as-name@host:port/x');
    expect(clean('url-pass-1 sig-value-1 token-as-name large-image me')).toBe(
      '… … … large-image me',
    );
  });
  test('is not a short word under a header that names no credential: it is a word of many texts', () => {
    keepHeaders({ 'x-title': 'image', 'x-mode': 'task' });
    expect(said('an image task')).toBe('an image task');
    expect(plainId('image')).toBe('image');
  });

  test('that is short is not blanked: where a server says it, all it says is withheld', () => {
    keepHeaders({ 'x-api-key': 'ic3', cookie: 'sid=s7' });
    for (const s of ['key ic3', 'job-IC3;', '"ic3"', 'sid=s7']) expect(said(s)).toBe(quote(s, 5)); // whole, however short the quote may be
    expect(said('key ic3')).toStartWith("(the server's message is withheld");
    expect(cleanDeep<unknown>({ a: ['ic3', 'nic3ly'] })).toEqual({ a: [said('ic3'), 'nic3ly'] });
    expect(saidAddress('https://cdn.test/a%20ic3.png', 'cdn')).toBe(said('ic3'));
    expect(saidAddress('https://cdn.test/a.png', 'cdn')).toBe('cdn');
    expect(clean('our own ic3')).toBe('our own ic3');
  });
  test('is cut from a quote before the quote is cut: no half of it stays', () => {
    keepHeaders({ 'x-api-key': 'cut-me-in-half-1' });
    expect(quote(`${'x'.repeat(10)} cut-me-in-half-1 \n more`, 20)).toBe('xxxxxxxxxx … more');
  });
});

test('every header a caller sets is a credential, but for those that never are', () => {
  keepHeaders({
    Accept: 'application/json',
    'user-agent': 'studio-client',
    'x-gateway': 'plainletters',
    'x-tenant': 'studio-42',
  });
  expect(clean('application/json studio-client plainletters studio-42')).toBe(
    'application/json studio-client … …',
  );
});

test('everything in a value is cleaned, field names too; a file is searched as bytes', () => {
  keepHeaders({ 'x-api-key': 'Deep-Key-77' });
  expect(
    cleanDeep<unknown>({ a: ['Deep-Key-77', 1, null], 'x Deep-Key-77': { b: 'is deep-key-77!' } }),
  ).toEqual({ a: ['…', 1, null], 'x …': { b: 'is …!' } });
  const file = new TextEncoder().encode('glTF\u0000{"generator":"DDeep-Key-77"}');
  expect([bytesHoldSecret(file), bytesHoldSecret(file.slice(0, 24))]).toEqual([true, false]);
  expect([holdsSecret('ok'), holdsSecret('Deep-Key-77')]).toEqual([false, true]);
});

test('what a terminal obeys is not printed', () => {
  expect(clean('ready\u001b[2J\u0007\r\u009b31m\n\tnext')).toBe('ready[2J31m\n\tnext');
});

test('an id is used only when it stays in its path and repeats nothing', () => {
  keepHeaders({ 'x-api-key': 'Id-Key-55' });
  keepHeaders({ 'x-api-key': 'dev7' }); // short: a part of an id says nothing, a whole one does
  for (const bad of [
    '..',
    '.',
    '',
    'a/b',
    'a?b',
    'a b',
    'Id-Key-55',
    'DEV7',
    'job-id-key-55',
    7,
    null,
    'x'.repeat(201),
  ])
    expect([bad, plainId(bad)]).toEqual([bad, undefined]);
  for (const id of ['flux-dev7', 'j1', 'a.b-c_d', '-x', '018f-aa']) expect(plainId(id)).toBe(id);
});

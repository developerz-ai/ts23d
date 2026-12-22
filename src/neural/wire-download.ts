// Downloading a finished file from the address a provider names, which is another host's (a CDN): no
// key is sent. The address may sign the request, so every hop of a redirect must be as safe as the
// first: followed here, one request at a time, since fetch would go on to plain http unasked.

import { credentialUrlProblem } from './credential-url.ts';
import { saidAddress } from './secrets.ts';
import { type WireFetch, type WireOptions, wireBytes } from './wire.ts';
import { failed, shown } from './wire-errors.ts';

const MAX_HOPS = 5;

const following =
  (send: WireFetch): WireFetch =>
  async (first, init) => {
    let url = first;
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      const r = await send(url, init);
      const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
      if (to === null) return r;
      url = URL.canParse(to, url) ? new URL(to, url).href : to;
      const problem = credentialUrlProblem(url);
      if (problem !== undefined)
        failed(
          `the download ${saidAddress(first, shown(first))} was redirected to an address that ${problem}`,
          'run again; if it stays so, report it to the provider',
        );
    }
    return failed(
      `the download ${saidAddress(first, shown(first))} was redirected more than ${MAX_HOPS} times`,
      'run again; if it stays so, report it to the provider',
    );
  };

/** The file at `url`; `types` are the accepted content-type prefixes. */
export function wireDownload(
  o: Omit<WireOptions, 'headers' | 'through'>,
  url: string,
  what: string,
  types: readonly string[],
): Promise<{ readonly bytes: Uint8Array; readonly type: string }> {
  return wireBytes({ ...o, theirs: true, through: following }, url, what, undefined, types);
}

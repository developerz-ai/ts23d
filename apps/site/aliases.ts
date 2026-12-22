// What the gallery's code finds under a package or node: name. The Vite build and the test that runs
// the compile worker without Node read one list, so the test meets the stand-ins a visitor gets.

import { fileURLToPath } from 'node:url';

const path = (from: string): string => fileURLToPath(new URL(from, import.meta.url));

export const ALIASES: readonly { readonly find: RegExp; readonly replacement: string }[] = [
  { find: /^@developerz\.ai\/ts23d$/, replacement: path('../../src/index.ts') },
  { find: /^node:zlib$/, replacement: path('./src/shims/zlib.ts') },
  { find: /^node:(fs|path|os)$/, replacement: path('./src/shims/node.ts') },
  { find: /^@developerz\.ai\/ts23d\/(.+)$/, replacement: `${path('../../src')}/$1/index.ts` },
];

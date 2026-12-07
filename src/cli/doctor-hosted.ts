// `t3d doctor`'s hosted checks, shown without a 24 GB GPU: kubeez.com for `image` (partner,
// disclosed in docs/idea/08), from KUBEEZ_API_KEY or keys leased from a multi-ai-router pool
// (KEY_ROUTER_URL + KEY_ROUTER_KEY, the URL checked as the adapter checks it), and meshy.ai for
// `mesh` (MESHY_API_KEY). Each source gets the t3d.config.ts snippet that uses it. Values of the
// keys are never read into the report, only whether they are set.

import { credentialUrlProblem } from '../neural/index.ts';
import { type Check, type Gpu, type Host, PROFILES } from './tier-probe.ts';

const KEY_SNIPPET =
  'neural: { image: kubeezAdapter({ apiKey: process.env.KUBEEZ_API_KEY }) } in t3d.config.ts';
const ROUTER_SNIPPET =
  'neural: { image: kubeezAdapter({ apiKey: undefined, keyRouter: { url: process.env.KEY_ROUTER_URL, key: process.env.KEY_ROUTER_KEY, pool: process.env.KEY_ROUTER_POOL } }) } in t3d.config.ts';

function kubeezCheck(host: Host, gpu?: Gpu): Check {
  const set = (k: string): boolean => host.env[k] !== undefined && host.env[k] !== '';
  const key = set('KUBEEZ_API_KEY');
  const urlProblem = set('KEY_ROUTER_URL')
    ? credentialUrlProblem(host.env['KEY_ROUTER_URL'])
    : undefined;
  const router = set('KEY_ROUTER_URL') && set('KEY_ROUTER_KEY') && urlProblem === undefined;
  const source = key
    ? 'KUBEEZ_API_KEY is set'
    : router
      ? 'keys leased from the key router (KEY_ROUTER_URL + KEY_ROUTER_KEY set)'
      : urlProblem !== undefined
        ? `KEY_ROUTER_URL ${urlProblem}`
        : 'neither KUBEEZ_API_KEY nor KEY_ROUTER_URL + KEY_ROUTER_KEY is set';
  return {
    id: 'kubeez',
    group: 'hosted',
    status: key || router ? 'ok' : 'info',
    detail: `${gpu ? 'no local image model under 24 GB' : 'no GPU'}: the image task can run on kubeez.com (ts23d partner, disclosed in docs/idea/08); ${source}`,
    fix: key
      ? KEY_SNIPPET
      : router
        ? ROUTER_SNIPPET
        : `get a key at https://kubeez.com, export KUBEEZ_API_KEY=…, then ${KEY_SNIPPET}; or lease one: export KEY_ROUTER_URL=https://… and KEY_ROUTER_KEY=…, then ${ROUTER_SNIPPET}`,
  };
}

export function hostedChecks(host: Host, gpu?: Gpu): Check[] {
  if (gpu && gpu.vramMb >= PROFILES['gpu-full'].minGb * 1000) return [];
  const mesh = host.env['MESHY_API_KEY'] !== undefined && host.env['MESHY_API_KEY'] !== '';
  return [
    kubeezCheck(host, gpu),
    {
      id: 'meshy',
      group: 'hosted',
      status: mesh ? 'ok' : 'info',
      detail: `the mesh task can also run on meshy.ai (hosted, paid credits); MESHY_API_KEY ${mesh ? 'is set' : 'not set'}`,
      fix: `${mesh ? '' : 'get a key at https://www.meshy.ai/api, export MESHY_API_KEY=…, then '}neural: { mesh: meshyAdapter({ apiKey: process.env.MESHY_API_KEY }) } in t3d.config.ts`,
    },
  ];
}

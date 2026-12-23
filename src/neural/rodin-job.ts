// Rodin v2: one create, a subscription for status and a task UUID for the file list.
// The private pending entry binds those identifiers to the original key without storing it.
import type { NeuralRequests } from '../core/index.ts';
import { readGlb } from './glb-read.ts';
import { scenePrimitives } from './glb-scene.ts';
import { keepSecret, plainId } from './secrets.ts';
import { sha256Hex } from './sha256.ts';
import {
  type Deadline,
  failed,
  httpStatus,
  pause,
  type RawBody,
  type WireOptions,
  wireBytes,
  wireJson,
} from './wire.ts';
import { unsent } from './wire-errors.ts';

const BASE = 'https://api.hyper3d.com/api/v2/';
const encode = (s: string) => new TextEncoder().encode(s);
const binding = (token: string, uuid: string) => sha256Hex(encode(`${uuid}:${token}`));

// Signed URLs and status tokens may recur on a retry. Check for the credentials of this job.
function contains(value: string, secret: string): boolean {
  const lower = value.toLowerCase();
  return [secret, encodeURIComponent(secret)].some((s) => lower.includes(s.toLowerCase()));
}

export function upload(png: Uint8Array, r: NeuralRequests['mesh']): RawBody {
  const { seed, maxTriangles: cap } = r;
  if (!Number.isInteger(seed) || seed < 0 || seed > 65535)
    failed('Rodin seed out of range', 'use an integer from 0 to 65535');
  if (cap !== undefined && (!Number.isSafeInteger(cap) || cap < 500))
    failed(
      'Rodin triangle cap too low or invalid',
      'set maxTriangles to an integer of at least 500',
    );
  const fields = {
    tier: 'Gen-2.5-Low',
    mesh_mode: 'Raw',
    geometry_file_format: 'glb',
    material: 'PBR',
    seed,
    ...(cap === undefined ? { quality: 'medium' } : { quality_override: Math.min(1_000_000, cap) }),
  };
  const b = `t3d${sha256Hex(png).slice(0, 24)}`;
  const part = (name: string) => `--${b}\r\nContent-Disposition: form-data; name="${name}"`;
  const head = encode(
    Object.entries(fields)
      .map(([k, v]) => `${part(k)}\r\n\r\n${v}\r\n`)
      .join('') +
      part('images') +
      '; filename="concept.png"\r\nContent-Type: image/png\r\n\r\n',
  );
  const tail = encode(`\r\n--${b}--\r\n`);
  const raw = new Uint8Array(head.length + png.length + tail.length);
  raw.set(head);
  raw.set(png, head.length);
  raw.set(tail, head.length + png.length);
  return { raw, type: `multipart/form-data; boundary=${b}` };
}

// A successful HTTP exchange can still be a refusal. Keep the claim on unknown errors.
const REFUSALS = [
  'API_NO_ACTIVE_SUBSCRIPTION',
  'API_SUBSCRIPTION_PLAN_TOO_LOW',
  'API_PARALLELISM_LIMIT_REACHED',
  'API_INSUFFICIENT_FUNDS',
  'API_OBJECT_NOT_FOUND_ON_IMAGE',
  'INVALID_REQUEST',
  'IMAGE_LABEL_LENGTH_TOO_LONG',
  'IMAGE_CONTENT_VIOLATION',
  'PERMISSION_DENIED',
];

export async function submit(api: WireOptions, body: RawBody, token: string): Promise<string> {
  // No deadline on create: wire reports even a 429 immediately instead of repeating the POST.
  const r = (await wireJson(api, `${BASE}rodin`, 'Rodin upload', body)) as {
    error?: unknown;
    uuid?: unknown;
    jobs?: { subscription_key?: unknown; uuids?: unknown };
  } | null;
  if (r?.error !== undefined) {
    if (
      typeof r.error === 'string' &&
      REFUSALS.includes(r.error) &&
      r.uuid == null &&
      r.jobs == null
    )
      unsent(
        `Rodin refused the upload (${r.error})`,
        'check the input, API access and available credits before retrying',
      );
    return failed('Rodin returned an ambiguous submission error', 'check the task before retrying');
  }
  const uuid = plainId(r?.uuid);
  const sub = r?.jobs?.subscription_key;
  const ids = r?.jobs?.uuids;
  if (
    !uuid ||
    !Array.isArray(ids) ||
    !ids.length ||
    ids.some((id) => !plainId(id) || contains(id, token)) ||
    new Set(ids).size !== ids.length ||
    typeof sub !== 'string' ||
    !sub.trim() ||
    contains(sub, token) ||
    uuid.includes(token)
  )
    return failed('Rodin returned no usable identifiers', 'check the task before retrying');
  return encodeURIComponent(JSON.stringify([uuid, sub, binding(token, uuid), ids]));
}

function resume(id: string, token: string) {
  const bad = (): never =>
    failed(
      'Rodin pending entry is invalid or belongs to another key',
      'use the original key and pending entry to resume',
    );
  let data: unknown;
  try {
    data = JSON.parse(decodeURIComponent(id));
  } catch {
    return bad();
  }
  if (!Array.isArray(data)) return bad();
  const [uuid, sub, hash, ids] = data as unknown[];
  if (
    typeof uuid !== 'string' ||
    typeof sub !== 'string' ||
    hash !== binding(token, uuid) ||
    !Array.isArray(ids) ||
    !ids.length ||
    new Set(ids).size !== ids.length
  )
    return bad();
  keepSecret(sub);
  return { uuid, sub, ids };
}

/** Only hand the checked, canonical address to fetch. Leave the signature query intact. */
function glbUrls(list: unknown, token: string, sub: string) {
  const pbr = new Set<string>();
  const regular = new Set<string>();
  if (!Array.isArray(list)) return { pbr, regular };
  for (const file of list as { name?: unknown; url?: unknown }[]) {
    if (typeof file?.name !== 'string' || !/\.glb$/i.test(file.name)) continue;
    const raw = file.url;
    if (typeof raw !== 'string' || !URL.canParse(raw)) continue;
    const u = new URL(raw);
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      !/^(?:[a-z0-9-]+\.)+hyper3d\.com$/.test(u.hostname)
    )
      continue;
    u.hash = ''; // fragments never reach the server
    if (contains(u.href, token) || contains(u.href, sub)) continue;
    if (/_pbr\.glb$/i.test(file.name)) pbr.add(u.href);
    else regular.add(u.href);
  }
  return { pbr, regular };
}

export async function collect(
  wire: WireOptions & { deadline: Deadline },
  headers: Readonly<Record<string, string>>,
  token: string,
  id: string,
  release: () => void,
): Promise<Uint8Array> {
  const { uuid, sub, ids } = resume(id, token);
  const api = { ...wire, headers };
  const again = 'run again with the original key to resume the pending task';
  for (let wait = 5000; ; wait = Math.min(30000, wait + 5000)) {
    if (wire.deadline.left() <= wait) failed('Rodin status timed out', again);
    await (wire.pause ?? pause)(wait);
    const status = (await wireJson(api, `${BASE}status`, 'Rodin status', {
      subscription_key: sub,
    })) as { jobs?: { uuid?: unknown; status?: unknown }[] } | null;
    const jobs = status?.jobs;
    if (
      !Array.isArray(jobs) ||
      jobs.length !== ids.length ||
      jobs.some((j) => typeof j?.status !== 'string' || !j.status.trim())
    )
      return failed('Rodin returned no usable job status', again);
    // A partial list can contain only Done jobs while another stage is unaccounted for.
    const seen = new Set(jobs.map((j) => j.uuid));
    if (ids.some((id) => !seen.has(id)))
      return failed('Rodin status did not cover every submitted job', again);
    if (jobs.some((j) => j.status === 'Failed')) {
      // Stop on the first failure. Keep the receipt if a status snapshot is still in transition.
      if (!jobs.every((j) => j.status === 'Done' || j.status === 'Failed'))
        return failed('Rodin generation failed with unfinished stages', again);
      release();
      failed('Rodin generation failed', 'check the image before starting a new task');
    }
    if (jobs.every((j) => j.status === 'Done')) break;
  }
  const r = (await wireJson(api, `${BASE}download`, 'Rodin files', { task_uuid: uuid })) as {
    list?: { name?: unknown; url?: unknown }[];
  } | null;
  const { pbr, regular } = glbUrls(r?.list, token, sub);
  const urls = new Set([...pbr, ...regular]);
  if (!urls.size)
    return failed('Rodin returned no usable HTTPS GLB on a hyper3d.com subdomain', again);

  // Try a different signed file of this task only on a file refusal. Same deadline, no API headers.
  const statusFix = { 401: again, 403: again, 404: again, 410: again };
  let last: unknown;
  let geometryOnly = false;
  for (const url of urls) {
    let bytes: Uint8Array;
    try {
      ({ bytes } = await wireBytes(
        { ...wire, theirs: true, maxBytes: 256 * 1024 * 1024, statusFix },
        url,
        'Rodin GLB',
        undefined,
        ['model/gltf-binary', 'application/octet-stream'],
      ));
    } catch (e) {
      const status = httpStatus(e);
      if (status === undefined || !Object.hasOwn(statusFix, status)) throw e;
      last = e;
      continue;
    }
    // A generic GLB may be an earlier geometry export. Do not settle a refused PBR job with it.
    if (pbr.size && !pbr.has(url) && !scenePrimitives(readGlb(bytes)).some((p) => p.image)) {
      geometryOnly = true;
      continue;
    }
    return bytes;
  }
  if (!geometryOnly && last) throw last;
  return failed('Rodin returned no textured alternative', again);
}

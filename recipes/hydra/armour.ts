// The armour: dorsal spines from the shoulders to the tail tip with rows of low osteoderms beside
// them; each piece is built once and stamped.

import {
  type BodyPlanDefinition,
  type BuildContext,
  dmath,
  lathe,
  type Mesh,
  merge,
  type SurfacePoint,
  type Vec3,
} from '@developerz.ai/ts23d';
import { biteWound } from './bite.ts';
import { pinKeratin } from './material.ts';
import { NECK_IDS, neckTop } from './necks.ts';
import { C, lerp, noise3 } from './skin.ts';
import { stamp } from './stamp.ts';

type Kit = Parameters<NonNullable<BodyPlanDefinition['detail']>>[2];

/** Widest radius of a spike or scute base, in its own size units. */
const BASE_RADIUS = 1.75;

const spikeUnit = (segments: number): Mesh =>
  keratinUnit(
    lathe({
      profile: [
        [1.3, -0.3],
        [1.75, 0.02],
        [1.5, 0.3],
        [1.1, 0.6],
        [0.7, 0.86],
        [0.42, 1.16],
        [0.13, 1.8],
        [0, 2.15],
      ],
      segments,
      color: C.spine,
    }),
    2.15,
  );

/** A unit piece standing on +Z, keratin UVs from its root to its tip. */
const keratinUnit = (m: Mesh, height: number): Mesh => pinKeratin(m, [0, 0, 0], [0, 0, 1], height);

const scuteUnit = (segments: number): Mesh =>
  keratinUnit(
    lathe({
      profile: [
        [1.3, -0.4],
        [1.35, 0],
        [1.05, 0.3],
        [0.6, 0.5],
        [0, 0.62],
      ],
      segments,
      color: lerp(C.saddle, C.back, 0.5),
    }),
    1.6,
  );

/** How far the real skin drops below a seat at the rim of its base: a fillet is not a round tube. */
function sagUnderRim(kit: Kit, chain: string, q: SurfacePoint, rim: number): number {
  const length = q.s / Math.max(q.u, 1e-6);
  const [du, da] = [rim / length, rim / q.radius];
  let sag = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const u = Math.min(1, Math.max(0, q.u + du * dmath.cos(a)));
    const p = kit.surface(chain, u, q.angle + da * dmath.sin(a)).p;
    const drop = q.n[0] * (q.p[0] - p[0]) + q.n[1] * (q.p[1] - p[1]) + q.n[2] * (q.p[2] - p[2]);
    sag = Math.max(sag, drop);
  }
  return sag;
}

/** One row of pieces along a chain; `size` and spacing come from the chain's own radius. */
function rowOn(
  kit: Kit,
  chain: string,
  unit: Mesh,
  o: {
    readonly from: number;
    readonly to: number;
    readonly step: number;
    readonly angle: number | ((u: number) => number);
    readonly size: (r: number, u: number) => number;
    readonly sink: number;
  },
): Mesh | null {
  const out: Mesh[] = [];
  for (let u = o.from; u < o.to; u += o.step) {
    const angle = typeof o.angle === 'number' ? o.angle : o.angle(u);
    const q = kit.surface(chain, u, angle);
    // A flared base on a thin tube would stand off it: keep it narrower than the section.
    const wanted = o.size(q.radius, u) * (0.82 + 0.36 * noise3([u * 40, angle * 3, 1.5]));
    const s = Math.min(wanted, q.radius * 0.42);
    if (s > 1e-4) {
      // The skin falls away under the rim of the base: sink by that sag plus a real root.
      const rim = Math.min(q.radius * 0.98, s * BASE_RADIUS);
      const sag = q.radius - Math.sqrt(q.radius * q.radius - rim * rim);
      // On a fillet the skin is not a round tube. Capped: sunk further, the flare would pass under
      // the skin and leave a hard crease.
      const fallen = q.swept ? Math.min(sagUnderRim(kit, chain, q, rim), sag + s * 0.25) : 0;
      const sink = Math.max(sag, fallen) + s * o.sink;
      const at: Vec3 = [q.p[0] - q.n[0] * sink, q.p[1] - q.n[1] * sink, q.p[2] - q.n[2] * sink];
      out.push(stamp(unit, at, q.n, s, u * 90));
    }
  }
  return out.length > 0 ? kit.bindPieces(merge(out), [chain]) : null;
}

export function hydraArmour(ctx: BuildContext, kit: Kit): void {
  const lod = ctx.lod;
  const spike = spikeUnit([6, 5, 3][lod] ?? 3);
  const scute = scuteUnit([4, 4, 3][lod] ?? 3);
  const pieces: (Mesh | null)[] = [];
  // Big dorsal spines, spaced so each one reads on its own in SIDE.
  const spikeSize = (r: number, u: number): number => (0.08 + r * 0.27) * (1 - 0.35 * u);
  const dorsal = lod === 2 ? 0.26 : lod === 1 ? 0.1 : 0.07;
  pieces.push(
    rowOn(kit, 'body', spike, {
      from: 0.3,
      to: 0.88,
      step: dorsal,
      angle: 0,
      size: spikeSize,
      sink: 0.24,
    }),
  );
  pieces.push(
    rowOn(kit, 'tail', spike, {
      from: 0.2,
      to: 0.8,
      step: dorsal * 0.95,
      angle: 0,
      size: spikeSize,
      sink: 0.24,
    }),
  );
  NECK_IDS.forEach((id, k) => {
    pieces.push(
      rowOn(kit, id, spike, {
        from: 0.32,
        // Up to the collar the head lays over the neck (nape.ts).
        to: 0.87,
        step: dorsal * 1.45,
        angle: (u) => neckTop(k, u),
        size: (r, u) => (0.036 + r * 0.19) * (1 - 0.3 * u),
        sink: 0.24,
      }),
    );
  });
  if (lod === 0) {
    const scuteSize = (r: number, u: number): number => (0.03 + r * 0.065) * (1 - 0.3 * u);
    for (const angle of [0.42, 0.95]) {
      for (const a of [angle, Math.PI * 2 - angle]) {
        pieces.push(
          rowOn(kit, 'body', scute, {
            // Behind the neck roots: ahead of them it is chest, and chests carry no back scutes.
            from: 0.17,
            to: 0.97,
            step: 0.032,
            angle: a,
            size: scuteSize,
            sink: 0.26,
          }),
        );
        pieces.push(
          rowOn(kit, 'tail', scute, {
            from: 0.03,
            to: 0.72,
            step: 0.04,
            angle: a * 0.9,
            size: scuteSize,
            sink: 0.26,
          }),
        );
      }
    }
  }
  ctx.part('spines', merge(pieces.filter((p): p is Mesh => p !== null)));
  ctx.part('bite', biteWound(kit, lod));
}

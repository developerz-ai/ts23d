// What lies and grows under an old tree (LOD0, the limbs at LOD1 too): limbs it has shed, twigs, cones, and
// grass in tufts, thickest along the rim of the patch, which it breaks up.

import {
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  type Rng,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { barkTube } from './bark.ts';

/** Top of the patch all this lies on (`floorPatch`). */
const GROUND = 0.005;

const DEAD: Vec3 = [0.95, 0.88, 0.78];
/** Weathered wood as its strip comes out, on the plain one. */
const FAR_WOOD: Vec3 = [0.3, 0.25, 0.2];
const CONE: readonly [Vec3, Vec3] = [hex('#6d5138'), hex('#9a7a55')];

/** A dead stick on the ground from `from` towards `yaw` (radians): it bows sideways and rests on its belly. */
function stick(
  from: Vec3,
  yaw: number,
  metres: number,
  thick: number,
  sides: number,
  rng: Rng,
): Mesh {
  const steps = metres > 0.6 ? 6 : 2;
  const bow = rng.range(-0.22, 0.22);
  const path = Array.from({ length: steps + 1 }, (_, i): Vec3 => {
    const t = i / steps;
    const a = yaw + bow * dmath.sin(t * Math.PI) + (steps > 2 ? rng.range(-0.05, 0.05) : 0);
    const r = thick * (1 - 0.75 * t);
    return [
      from[0] + dmath.cos(a) * metres * t,
      from[1] + dmath.sin(a) * metres * t,
      from[2] + r * 0.8,
    ];
  });
  return barkTube({
    path,
    radii: path.map((_, i) => thick * (1 - 0.75 * (i / steps))),
    sides,
    strip: 'wood_weathered',
    color: () => DEAD,
    u: 'along',
    caps: 'both',
  });
}

/** A limb the tree has shed, with the stumps of its side twigs. */
function shed(at: Vec2, yaw: number, metres: number, lod: 0 | 1, rng: Rng): Mesh {
  const from: Vec3 = [at[0], at[1], GROUND];
  const parts = [stick(from, yaw, metres, 0.062, lod === 0 ? 7 : 3, rng.fork('limb'))];
  if (lod === 0)
    for (const [t, hand] of [
      [0.35, 1],
      [0.52, -1],
      [0.7, 1],
      [0.84, -1],
    ] as const) {
      const r = rng.fork(`twig_${t}`);
      const p: Vec3 = [
        from[0] + dmath.cos(yaw) * metres * t,
        from[1] + dmath.sin(yaw) * metres * t,
        from[2] + 0.012,
      ];
      parts.push(stick(p, yaw + hand * r.range(0.6, 1), r.range(0.4, 0.95), 0.021, 4, r));
    }
  return merge(parts);
}

/** An open cone, 5 to 7 cm, lying on its side: three rings of scales. */
function cone(at: Vec3, yaw: number, size: number, color: Vec3): Mesh {
  const b = new MeshBuilder();
  const uv = stripRect('bark_pine');
  const [c, s] = [dmath.cos(yaw), dmath.sin(yaw)];
  const sides = 6;
  const rows = (
    [
      [0, 0.3, 0.55],
      [0.3, 0.5, 1],
      [0.62, 0.4, 0.8],
    ] as const
  ).map(([along, r, light]) =>
    Array.from({ length: sides }, (_, k) => {
      const a = ((k + along) / sides) * 2 * Math.PI;
      const [y, z] = [dmath.cos(a), dmath.sin(a)];
      const x = (along - 0.4) * size;
      return b.vertex({
        p: [
          at[0] + c * x - s * y * r * size,
          at[1] + s * x + c * y * r * size,
          at[2] + (0.42 + z * r) * size,
        ],
        n: [-s * y, c * y, z],
        uv: [uv.u0 + (0.03 * k) / uv.metres, (uv.v0 + uv.v1) / 2 + 0.2 * along * (uv.v1 - uv.v0)],
        color: [color[0] * light, color[1] * light, color[2] * light],
      });
    }),
  );
  const tip = (x: number, way: number): number =>
    b.vertex({
      p: [at[0] + c * x * size, at[1] + s * x * size, at[2] + 0.42 * size],
      n: [c * way, s * way, 0],
      uv: [uv.u0, (uv.v0 + uv.v1) / 2],
      color,
    });
  const [foot, head] = [tip(-0.45, -1), tip(0.6, 1)];
  for (let k = 0; k < sides; k++) {
    const q = (k + 1) % sides;
    const [r0, r1, r2] = rows.map((r) => [r[k] ?? 0, r[q] ?? 0] as const);
    if (!r0 || !r1 || !r2) continue;
    b.tri(foot, r0[1], r0[0]);
    b.quad(r0[0], r0[1], r1[1], r1[0]);
    b.quad(r1[0], r1[1], r2[1], r2[0]);
    b.tri(r2[0], r2[1], head);
  }
  return mappedOnto(b.build(), 'bark_pine');
}

/** Dry grass: blades that lean out from one root, each a sliver with both its faces. */
function tuft(
  b: MeshBuilder,
  at: Vec3,
  tall: number,
  blades: number,
  blade: Litter['blade'],
  rng: Rng,
): void {
  const uv = stripRect('plain');
  for (let i = 0; i < blades; i++) {
    const yaw = (i / blades) * 2 * Math.PI + rng.range(-0.4, 0.4);
    const lean = rng.range(0.15, 0.75);
    const h = tall * rng.range(0.6, 1);
    const [c, s] = [dmath.cos(yaw), dmath.sin(yaw)];
    const wide = 0.008;
    const root: Vec3 = [at[0] + c * 0.015, at[1] + s * 0.015, at[2] - 0.004];
    const mid: Vec3 = [
      root[0] + c * lean * h * 0.35,
      root[1] + s * lean * h * 0.35,
      at[2] + h * 0.6,
    ];
    const end: Vec3 = [root[0] + c * lean * h, root[1] + s * lean * h, at[2] + h];
    const light = rng.range(0.75, 1);
    const ink = (k: 0 | 1): Vec3 => [blade[k][0] * light, blade[k][1] * light, blade[k][2] * light];
    for (const way of [1, -1]) {
      const v = (p: Vec3, side: number, color: Vec3): number =>
        b.vertex({
          p: [p[0] - s * side * wide, p[1] + c * side * wide, p[2]],
          // Lit mostly from above, whichever face one sees: a blade lets the light through.
          n: way > 0 ? [0.7 * c, 0.7 * s, 0.714] : [-0.3 * c, -0.3 * s, 0.954],
          uv: [uv.u0, (uv.v0 + uv.v1) / 2],
          color,
        });
      const [r0, r1, m0, m1] = [
        v(root, -1, ink(0)),
        v(root, 1, ink(0)),
        v(mid, -1, ink(1)),
        v(mid, 1, ink(1)),
      ];
      const top = v(end, 0, ink(1));
      if (way > 0) {
        b.quad(r0, r1, m1, m0);
        b.tri(m0, m1, top);
      } else {
        b.quad(r1, r0, m0, m1);
        b.tri(m1, m0, top);
      }
    }
  }
}

/** Metres from the middle of a patch to its rim, by angle: read off the patch, 24 ways round (it needs
 * corners in each of them: any patch cut fine enough for its mottling has). */
export function reachOf(patch: Mesh): (angle: number) => number {
  const n = 24;
  const far = new Array<number>(n).fill(0);
  const slot = (a: number): number => ((((a / (2 * Math.PI)) % 1) + 1) % 1) * n;
  for (let i = 0; i < patch.positions.length; i += 3) {
    const [x, y] = [patch.positions[i] ?? 0, patch.positions[i + 1] ?? 0];
    const k = Math.floor(slot(dmath.atan2(y, x))) % n;
    far[k] = Math.max(far[k] ?? 0, dmath.hypot(x, y));
  }
  // The nearer of the two ways next to it: a tuft may stand short of the rim, never beyond it.
  return (a) => {
    const at = slot(a) - 0.5 + n;
    return Math.min(far[Math.floor(at) % n] ?? 0, far[Math.ceil(at) % n] ?? 0);
  };
}

export interface Litter {
  /** Metres to the rim of the patch towards a compass angle in radians. */
  readonly reach: (angle: number) => number;
  readonly lod: 0 | 1;
  /** Metres from the middle to where the foot of the bole ends. */
  readonly clear: number;
  /** Limbs it has shed: where the thick end lies, which way it points (radians), metres long. */
  readonly shed: readonly (readonly [Vec2, number, number])[];
  readonly twigs: number;
  readonly cones: number;
  /** Colonies of grass: how many in all, and how many of them along the rim. */
  readonly grass: readonly [number, number];
  /** A blade of it at its foot and at its tip. */
  readonly blade: readonly [Vec3, Vec3];
}

/** The same limbs from afar: a sliver each, wider than life or it would be under a pixel, on the patch. */
export function farShed(limbs: Litter['shed']): Mesh {
  const b = new MeshBuilder();
  const uv = stripRect('plain');
  for (const [[x, y], yaw, metres] of limbs) {
    const [c, s] = [dmath.cos(yaw), dmath.sin(yaw)];
    const at = (along: number, side: number): number =>
      b.vertex({
        p: [x + c * along - s * side, y + s * along + c * side, GROUND + 0.02],
        n: [0, 0, 1],
        uv: [uv.u0, (uv.v0 + uv.v1) / 2],
        color: FAR_WOOD,
      });
    b.tri(at(0, -0.11), at(metres, 0), at(0, 0.11));
  }
  return mappedOnto(b.build(), 'plain');
}

export function litter({ reach, lod, clear, ...o }: Litter, rng: Rng): Mesh {
  const parts = o.shed.map(([at, yaw, metres], k) =>
    shed(at, yaw, metres, lod, rng.fork(`shed_${k}`)),
  );
  if (lod > 0) return merge(parts);
  /** A point on the patch: `out` 0 at the foot of the bole, 1 on the rim. */
  const spot = (r: Rng, low: number, high: number): Vec3 => {
    const a = r.range(0, 2 * Math.PI);
    const d = clear + (reach(a) - clear) * Math.sqrt(r.range(low * low, high * high));
    return [d * dmath.cos(a), d * dmath.sin(a), GROUND];
  };
  const twigs = rng.fork('twigs');
  for (let i = 0; i < o.twigs; i++) {
    const [from, yaw, long] = [spot(twigs, 0, 0.95), twigs.range(0, 6.28), twigs.range(0.16, 0.55)];
    const [x, y] = [from[0] + dmath.cos(yaw) * long, from[1] + dmath.sin(yaw) * long];
    const thick = twigs.range(0.007, 0.014);
    // Not over the rim, nor into the bole.
    const out = dmath.hypot(x, y);
    if (out < 0.96 * reach(dmath.atan2(y, x)) && out > clear + 0.05)
      parts.push(stick(from, yaw, long, thick, 3, twigs));
  }
  const cones = rng.fork('cones');
  for (let i = 0; i < o.cones; i++)
    parts.push(
      cone(spot(cones, 0, 0.92), cones.range(0, 6.28), cones.range(0.05, 0.075), cones.pick(CONE)),
    );
  const grass = rng.fork('grass');
  const b = new MeshBuilder();
  // In colonies, as grass spreads: a few tufts round each of these, the most of them along the rim.
  for (let i = 0; i < o.grass[0]; i++) {
    const rim = i < o.grass[1];
    const [x, y] = spot(grass, rim ? 0.84 : 0.35, rim ? 0.97 : 0.8);
    const tall = grass.range(0.2, rim ? 0.42 : 0.26);
    for (let k = grass.int(3, 7); k > 0; k--) {
      const at: Vec3 = [x + grass.range(-0.24, 0.24), y + grass.range(-0.24, 0.24), GROUND];
      const out = dmath.hypot(at[0], at[1]);
      if (out > 0.985 * reach(dmath.atan2(at[1], at[0])) || out < clear + 0.05) continue;
      tuft(b, at, tall * grass.range(0.6, 1), grass.int(8, 13), o.blade, grass);
    }
  }
  parts.push(mappedOnto(b.build(), 'plain'));
  return merge(parts);
}

// What the drake's maps get after the bake (_lib/creature/texture-paint.ts runs it as one
// `script` step, in the reposed rest): the generator's light taken out (and the pale dapple it
// left on the wing leather), the chalk-grey horns repainted as ringed keratin (dark root, pale
// tip), a roughness map that tells scales from belly plates, wing leather, horn and claw, and
// the wear of an animal that burns what it eats and fights its own kind.
// The story: soot over the muzzle, the jaw and down the throat to the chest; a rival's claws
// across the right flank, the right haunch and the neck, and three long slashes healed pale
// across the right wing's membrane (the side the hero shot shows; the torn notches are cut in
// steps.ts); pale dust caked on the feet and shanks, under the belly and along the dragging tail.

import type { Vec3 } from '@developerz.ai/ts23d';
import { dmath } from '@developerz.ai/ts23d';
import { sstep } from '../_lib/creature/hybrid/noise.ts';
import type { Cut } from '../_lib/creature/hybrid/rest.ts';
import { offset, py, rgb } from '../_lib/creature/texture-paint.ts';

export interface RestBone {
  readonly head: Vec3;
  readonly tail: Vec3;
}

/** Seeds of the noise fields: change one and that effect re-rolls. */
const SEED = { scales: 5, soot: 17, dust: 29, scar: 43, wing: 59 } as const;

const unit = (v: Vec3): Vec3 => {
  const l = dmath.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

const TRUNK = ['spine_0', 'spine_1', 'spine_2', 'neck_0', 'neck_1', 'head', 'tail_0', 'tail_1'];

/** 0..1: the wings, as the paint body finds them: what stands off the trunk, above the back. */
export function wingAt(bone: (name: string) => RestBone, h: number): (p: Vec3) => number {
  const axes = TRUNK.map(bone);
  return (p) => {
    if (p[2] <= 0.72 * h) return 0;
    let off = Number.POSITIVE_INFINITY;
    for (const { head: a, tail: b } of axes) {
      // Plain numbers, no vectors: the mend asks this of every texel of a side.
      const abx = b[0] - a[0];
      const aby = b[1] - a[1];
      const abz = b[2] - a[2];
      const apx = p[0] - a[0];
      const apy = p[1] - a[1];
      const apz = p[2] - a[2];
      const l2 = abx * abx + aby * aby + abz * abz;
      const t = Math.min(1, Math.max(0, (apx * abx + apy * aby + apz * abz) / l2));
      const dx = apx - t * abx;
      const dy = apy - t * aby;
      const dz = apz - t * abz;
      off = Math.min(off, dx * dx + dy * dy + dz * dz);
    }
    return sstep(0.3 * h, 0.4 * h, Math.sqrt(off));
  };
}

const flankAt = (bone: (name: string) => RestBone, h: number): Vec3[] =>
  [-1, 0, 1].map((k) =>
    offset(bone('spine_1').head, [(0.3 + k * 0.075) * h, -0.14 * h, (k * 0.02 - 0.1) * h]),
  );
const haunchAt = (bone: (name: string) => RestBone, h: number): Vec3 =>
  offset(bone('hind_r_0').head, [-0.08 * h, -0.1 * h, 0.12 * h]);

/** The neck's scar: where it lies, and the plane that cuts it. */
function neckScar(bone: (name: string) => RestBone, h: number): { at: Vec3; normal: Vec3 } {
  const [n0, n1] = [bone('neck_0'), bone('neck_1')];
  const along = unit([n1.tail[0] - n0.head[0], 0, n1.tail[2] - n0.head[2]]);
  return {
    at: [(n0.head[0] + n1.tail[0]) / 2, -0.1 * h, (n0.head[2] + n1.tail[2]) / 2],
    normal: unit([along[0] * 0.8 + 0.2, 0, along[2] * 0.8 - 0.55]),
  };
}

/** The slashes' plane. The right wing's span (root to tip) and the body's long axis: they run
 *  across the membrane on a diagonal; `slab` wants the normal of the plane that cuts them. */
function slashNormal(bone: (name: string) => RestBone): Vec3 {
  const [root, tip] = [bone('wing_r_0').head, bone('wing_r_2').tail];
  const span = unit([tip[0] - root[0], tip[1] - root[1], tip[2] - root[2]]);
  return unit([0.8 * span[0] + 0.6, 0.8 * span[1], 0.8 * span[2]]);
}

/** The scars the paint body cuts, for mend.ts to take back out. `sail`: the middle of the right
 *  wing's skin, which the slashes are laid out from. */
export function drakeCuts(
  bone: (name: string) => RestBone,
  h: number,
  sail: Vec3,
): { readonly hide: Cut[]; readonly wing: Cut[] } {
  const cut = (
    at: Vec3,
    normal: Vec3,
    half: number,
    reach: number,
    wobble: number,
    seed: number,
  ) => {
    const skin = { at, normal, half: half * h, reach: reach * h, wobble: wobble * h, seed };
    return { skin, lip: { ...skin, half: 2.3 * skin.half, reach: 1.05 * skin.reach } };
  };
  const [haunch, neck, n] = [haunchAt(bone, h), neckScar(bone, h), slashNormal(bone)];
  return {
    hide: [
      ...flankAt(bone, h).map((at, k) =>
        cut(at, [0.8, 0, 0.6], 0.014, 0.3 - 0.04 * k, 0.01, SEED.scar + k),
      ),
      ...[0, 1].map((k) =>
        cut(
          offset(haunch, [k * 0.08 * h, 0, k * 0.02 * h]),
          [0.75, 0, 0.66],
          0.013,
          0.26 - 0.04 * k,
          0.01,
          SEED.scar + 5 + k,
        ),
      ),
      cut(neck.at, neck.normal, 0.014, 0.2, 0.008, SEED.scar + 9),
    ],
    wing: [-1, 0, 1].map((k) =>
      cut(
        offset(sail, [k * 0.11 * h * n[0], k * 0.11 * h * n[1], k * 0.11 * h * n[2]]),
        n,
        0.013,
        0.52 - 0.07 * Math.abs(k),
        0.014,
        SEED.wing + k,
      ),
    ),
  };
}

/** The paint body (Python, after KIT and RELIEF). `bone` reads the asset's rest skeleton. */
export function drakePaint(bone: (name: string) => RestBone, height: number): string {
  const h = height;
  const head = bone('head');
  const scars = flankAt(bone, h);
  const haunch = haunchAt(bone, h);
  const n0 = bone('neck_0');
  const neck = neckScar(bone, h);
  const slash = slashNormal(bone);
  const trunk = TRUNK.map((n) => bone(n)).map((b) => `(${py(b.head)}, ${py(b.tail)})`);
  return `
h = ${h}
# 1. The generator's light: blotches 16 cm x h wide pulled to the hide's value over 55 cm x h.
print('delight', delight(0.16 * h, 0.55 * h, 0.8, 0.5))
detail(0.04 * h)
mx = RGB.max(axis=2); mn = RGB.min(axis=2)
grey = 1 - (mx - mn) / np.maximum(mx, 1e-4)
# The wings: what stands off the trunk, above the back (the membranes and their fingers).
off = np.full((S, S), 1e9)
for a, b in [${trunk.join(', ')}]:
    a, b = np.array(a), np.array(b); ab = b - a
    t = np.clip(((X - a[0]) * ab[0] + (Y - a[1]) * ab[1] + (Z - a[2]) * ab[2]) / float(ab @ ab), 0, 1)
    off = np.minimum(off, np.sqrt((X - a[0] - t * ab[0]) ** 2 + (Y - a[1] - t * ab[1]) ** 2 + (Z - a[2] - t * ab[2]) ** 2))
wing = sstep(0.3 * h, 0.4 * h, off) * (Z > 0.72 * h)
# The membranes kept a pale dapple (the concept's light through the leather): blotches up to
# 20 cm x h pulled to the wing's own value over 70 cm x h, on the wings only.
L = np.maximum(lum(), 1e-4)
ratio = np.maximum(lowpass(L, 0.7 * h), 1e-4) / np.maximum(lowpass(L, 0.1 * h), 1e-4)
shade(wing, np.clip(np.power(ratio, np.where(ratio < 1, 0.95, 0.6)), 0.5, 1.8))
# 2. Horns and face spikes: chalk grey out of the generator. Keratin: dark at the root, bone
# pale at the tip, growth rings 2.5 cm x h apart.
skull = ${py(offset(head.head, [0.02 * h, 0, 0.02 * h]))}
out = np.sqrt((X - skull[0]) ** 2 + (Y - skull[1]) ** 2 + (Z - skull[2]) ** 2)
horn = ball(skull, 0.42 * h, 0.05 * h) * sstep(0.72, 0.86, grey) * sstep(0.08, 0.2, lum())
reach = out[OK & (horn > 0.5)]
near, far = (float(np.quantile(reach, 0.05)), float(np.quantile(reach, 0.95))) if reach.size else (0.0, 1.0)
t = sstep(near, far, out)
ring = 0.86 + 0.14 * np.sin(out / (0.025 * h) * 2 * np.pi)
for k, (root, tip) in enumerate(zip(lin(${rgb('#2e221b')}), lin(${rgb('#dccca6')}))):
    c = (root + (tip - root) * t ** 1.6) * ring * (0.75 + 0.25 * DETAIL)
    RGB[..., k] = RGB[..., k] * (1 - horn) + c * horn
print('horn', float(horn[OK].mean()), 'root to tip', round(near, 3), round(far, 3))
# 3. Roughness: scales catch light on their crowns (paler = smoother), belly plates waxy, wing
# leather matt, horn and claws polished.
ROUGH[:] = np.clip(0.62 - 0.22 * (DETAIL - 1) + 0.08 * (fbm(0.1 * h, ${SEED.scales}) - 0.5), 0.38, 0.8)
plate = sstep(0.25, 0.45, lum()) * sstep(0.3, 0.5, grey) * (1 - wing) * (1 - horn)
rough(plate, 0.5)
rough(wing, 0.78)
rough(horn, 0.42 - 0.12 * t)
claw = (Z < 0.09 * h) * (1 - sstep(0.03, 0.08, lum()))
rough(claw, 0.3)
# 4. Soot: black over the muzzle and jaw, fading down the throat to the chest and up to the horn
# roots.
k = np.unravel_index(int(np.argmax(np.where(OK & (Z > ${head.head[2].toFixed(4)} - 0.3 * h) & (np.abs(Y) < 0.1 * h), X, -1e9))), X.shape)
muzzle = (float(X[k]) - 0.06 * h, 0.0, float(Z[k]))
soot = np.maximum(ball(muzzle, 0.12 * h, 0.2 * h), 0.8 * capsule(muzzle, ${py(offset(n0.head, [0.12 * h, 0, -0.3 * h]))}, 0.16 * h, 0.2 * h))
soot = soot * (1 - wing) * (0.45 + 0.55 * sstep(0.3, 0.65, fbm(0.07 * h, ${SEED.soot})))
shade(soot * (1 - horn), 0.24)
shade(soot * horn, 0.6)
desat(soot, 0.7)
rough(soot, 0.92)
plane(soot, 0.6)
print('soot', muzzle, float(soot[OK].mean()))
# 5. Dust: caked pale on the feet and shanks, under the belly and along the tail that drags.
edge = Z + 0.24 * h * (fbm(0.09 * h, ${SEED.dust}) - 0.5)
low = 1 - sstep(0.14 * h, 0.32 * h, edge)
drag = (X < ${bone('tail_1').tail[0].toFixed(4)}) * (1 - sstep(0.12 * h, 0.34 * h, edge))
speck = sstep(0.57, 0.64, fbm(0.035 * h, ${SEED.dust + 3}, 3)) * (1 - sstep(0.35 * h, 0.7 * h, Z))
dust = np.clip(np.maximum(np.maximum(low, drag), 0.85 * speck), 0, 1) * (1 - wing)
print('dust', paint(dust * 0.7 * (1 - 0.7 * claw), ${rgb('#a89878')}, keep=0.65, value=0.95))
emboss(0.004 * h * dust * fbm(0.015 * h, ${SEED.dust + 7}, 2))
# 6. Scars: pale, smooth skin in a groove, a dark lip each side.
def scar(at, n, half, reach, wobble, seed, where):
    lip = slab(at, n, 2.3 * half, 1.05 * reach, wobble, seed) * where
    cut = slab(at, n, half, reach, wobble, seed) * where
    shade(lip, 0.4)
    emboss(-0.006 * h * cut)
    plane(cut, 0.15)
    return paint(cut, ${rgb('#d4a390')}, keep=0.2, value=0.38)
hide = (Y < 0) * (1 - wing)
for k, at in enumerate(${`[${scars.map(py).join(', ')}]`}):
    print('rake', scar(at, (0.8, 0.0, 0.6), 0.014 * h, (0.3 - 0.04 * k) * h, 0.01 * h, ${SEED.scar} + k, hide))
for k in range(2):
    at = (${haunch[0].toFixed(4)} + k * 0.08 * h, ${haunch[1].toFixed(4)}, ${haunch[2].toFixed(4)} + k * 0.02 * h)
    print('haunch', scar(at, (0.75, 0.0, 0.66), 0.013 * h, (0.26 - 0.04 * k) * h, 0.01 * h, ${SEED.scar + 5} + k, hide))
print('neck', scar(${py(neck.at)}, ${py(neck.normal)}, 0.014 * h, 0.2 * h, 0.008 * h, ${SEED.scar + 9}, hide))
# 7. The right wing's membrane: three slashes healed pale, through the leather (both faces).
sail = wing * (Y < 0)
centre = tuple(float(np.sum(c * sail) / np.sum(sail)) for c in (X, Y, Z))
n = np.array(${py(slash)})
for k in (-1, 0, 1):
    at = tuple(np.array(centre) + k * 0.11 * h * n)
    print('slash', scar(at, tuple(n), 0.013 * h, (0.52 - 0.07 * abs(k)) * h, 0.014 * h, ${SEED.wing} + k, sail))
# Wing leather: darker and sooty toward the hems, where it drags and folds.
hem = sstep(0.45, 0.7, fbm(0.25 * h, ${SEED.wing + 5})) * wing
shade(hem, 0.72)
`;
}

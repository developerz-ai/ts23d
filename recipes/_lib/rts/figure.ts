// The Saltmarch figure: one low-poly body shared by the worker and the soldier, so the roster has one
// silhouette family. Seven heads tall, facing +X, soles on z = 0, dressed in real materials (canvas,
// leather, rubber, the torso's own). The joints come from the stance and from what each hand holds
// (skeleton.ts); body.ts, boots.ts, hands.ts and head.ts put the forms on them. Parts go into a `Kit` so
// the caller weathers them with its gear, and the returned points and stations let that gear follow
// the limbs it is worn on.

import {
  type AoOptions,
  type Lod,
  type Mesh,
  place,
  type StripId,
  scale,
  add as sum,
  type Vec3,
} from '@developerz.ai/ts23d';
import { COAT, type Cut, neck, seat, sleeve, torso, trouserLeg } from './body.ts';
import { boot } from './boots.ts';
import { type Kit, type Rule, restrip, role } from './finish.ts';
import { freeHand, heldHand } from './hands.ts';
import { HEAD, HEAD_R, head } from './head.ts';
import { creased, type Surface, type Valley } from './limb.ts';
import {
  type Arm,
  armOf,
  DEFAULT_POSE,
  type Hold,
  type Leg,
  legOf,
  type Pose,
  squared,
} from './skeleton.ts';
import { skirt } from './skirt.ts';
import { RUBBER } from './style.ts';

export interface FigureOptions {
  /** Trousers and sleeves. */
  readonly suit: Vec3;
  /** Trousers of another cloth than the sleeves. */
  readonly trousers?: Vec3;
  /** Torso garment: its cut, colour and material (ceramic `plastic` armour, `canvas` padding…). */
  readonly torso: { readonly cut: Cut; readonly color: Vec3; readonly strip: StripId };
  readonly boots: Vec3;
  /** Gloves. */
  readonly hands: Vec3;
  /** Padding of the sleeves: 1 close (default), 1.15 a quilted work coat. */
  readonly sleeves?: number;
  /** What each hand closes round; without one the arm hangs easy with an open hand. */
  readonly right?: Hold;
  readonly left?: Hold;
  /** Stance and head turn of this one figure (D597). Default `DEFAULT_POSE`. */
  readonly pose?: Pose;
}

/** The figure's surfaces: plates, straps and pads are laid on them (panel.ts). */
export interface Surfaces {
  readonly torso: Surface;
  readonly legs: { readonly l: Surface; readonly r: Surface };
  readonly arms: { readonly l: Surface; readonly r: Surface };
}

export interface FigurePoints {
  readonly arms: { readonly l: Arm; readonly r: Arm };
  readonly legs: { readonly l: Leg; readonly r: Leg };
  readonly on: Surfaces;
  /** Centre of the back at shoulder-blade height, for packs. */
  readonly back: Vec3;
  /** Skull centre (eye height) and radii, before the head's turn (`turnHead`). */
  readonly head: Vec3;
  readonly headR: Vec3;
  /** The pose this figure was built in (gear on the head turns with it). */
  readonly pose: Pose;
}

/** Contact shade for `Kit.commit`: armpits, crotch, under the helmet rim and the plates' edges. */
export const FIGURE_SHADE: AoOptions = { samples: 16, radius: 0.22, strength: 0.6 };

/** The neck pivot the head turns about. */
const NECK: Vec3 = [0.012, 0, 1.56];

/** `m` turned `yaw` about the neck (head and everything worn on it). */
export const turnHead = (m: Mesh, yaw: number): Mesh =>
  yaw === 0 ? m : place(place(m, { at: [-NECK[0], -NECK[1], -NECK[2]] }), { yaw, at: NECK });

export function figure(kit: Kit, lod: Lod, o: FigureOptions): FigurePoints {
  const rules: readonly Rule[] = [
    role(o.suit, 'canvas'),
    ...(o.trousers ? [role(o.trousers, 'canvas')] : []),
    role(o.torso.color, o.torso.strip),
    role(o.boots, 'leather'),
    role(o.hands, 'leather'),
    role(RUBBER, 'rubber'),
  ];
  const pose = o.pose ?? DEFAULT_POSE;
  const add = (name: string, m: Mesh, valleys: readonly Valley[] = []): void =>
    kit.add(
      name,
      restrip(m, rules),
      undefined,
      lod === 0 && valleys.length > 0 ? (worn) => creased(worn, valleys) : undefined,
    );

  const leg = (key: 'l' | 'r', side: 1 | -1): { leg: Leg; on: Surface } => {
    const joints = legOf(side, pose);
    const cloth = trouserLeg(lod, joints, side, o.trousers ?? o.suit);
    add(`boot_${key}`, boot(lod, joints.ankle, joints.toe, o.boots));
    add(`shin_${key}`, cloth.shin, cloth.valleys);
    add(`thigh_${key}`, cloth.thigh, cloth.valleys);
    return { leg: joints, on: cloth.on };
  };
  const [legL, legR] = [leg('l', 1), leg('r', -1)];

  if (o.torso.cut === 'cuirass') add('pelvis', seat(lod, o.trousers ?? o.suit));
  const chest = torso(lod, o.torso.cut, o.torso.color);
  add('torso', chest.mesh);
  if (o.torso.cut === 'coat' && lod < 2)
    add('coat_skirt', skirt({ lod, on: chest.on, ...COAT, color: o.torso.color }));
  add('neck', neck(lod));
  add('head', turnHead(head(lod), pose.headYaw));

  const arm = (key: 'l' | 'r', side: 1 | -1, hold: Hold | undefined): { arm: Arm; on: Surface } => {
    const joints = armOf(side, hold);
    // Far away the glove is its fingers alone: the sleeve runs on to them.
    const hidden =
      lod === 2 && hold ? sum(joints.wrist, scale(squared(hold).reach, 0.075)) : joints.wrist;
    const cloth = sleeve(lod, { ...joints, wrist: hidden }, side, o.suit, o.sleeves ?? 1);
    add(`arm_${key}_upper`, cloth.upper, cloth.valleys);
    add(`arm_${key}_fore`, cloth.fore, cloth.valleys);
    add(
      `hand_${key}`,
      hold
        ? heldHand(lod, squared(hold), side, o.hands)
        : freeHand(lod, joints.elbow, joints.wrist, side, o.hands),
    );
    return { arm: joints, on: cloth.on };
  };
  const [armL, armR] = [arm('l', 1, o.left), arm('r', -1, o.right)];

  return {
    arms: { l: armL.arm, r: armR.arm },
    legs: { l: legL.leg, r: legR.leg },
    on: {
      torso: chest.on,
      legs: { l: legL.on, r: legR.on },
      arms: { l: armL.on, r: armR.on },
    },
    back: [-0.13, 0, 1.3],
    head: HEAD,
    headR: HEAD_R,
    pose,
  };
}

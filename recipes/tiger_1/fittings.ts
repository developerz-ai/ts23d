// What is bolted, hinged and welded to the Tiger's larger plain plates (LOD0): the loader's hatch and
// periscope on the turret roof, the stowage bin's two lids with their hinges and hasps, the hinge and bolts of the turret's escape hatch, the split shutter
// of the driver's visor in its guides, and the pressings and hinged outer flap of the front mudguards.

import {
  beam,
  box,
  cylinder,
  dmath,
  lathe,
  type Mesh,
  merge,
  place,
  prism,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

export interface Look {
  readonly paint: Vec3;
  /** The same paint in a groove, and steel no brush reached. */
  readonly groove: Vec3;
  readonly steel: Vec3;
}

/** A conical bolt head, `r` wide, standing `h` proud along `axis`. */
const bolt = (axis: 'x' | 'z', r: number, h: number, color: Vec3): Mesh =>
  lathe({
    profile: [
      [r, -0.004],
      [r * 0.8, h],
      [0, h],
    ],
    segments: 6,
    axis,
    color,
  });

/** The bin behind the turret, by its section (x, z): foot and head of its lid, then its back. */
export interface Bin {
  readonly lid: readonly [fore: Vec2, aft: Vec2];
  readonly back: readonly [head: Vec2, bulge: Vec2, foot: Vec2];
  readonly half: number;
}

export function binFittings(b: Bin, look: Look): Mesh {
  const [[x0, z0], [x1, z1]] = b.lid;
  const long = dmath.hypot(x1 - x0, z1 - z0);
  const pitch = dmath.atan2(z1 - z0, x0 - x1);
  const out: Mesh[] = [];
  for (const s of [1, -1]) {
    const wide = b.half - 0.035;
    const y = s * (0.012 + wide / 2);
    // A lid: sheet with a turned-down edge, a finger's width in from the box all round.
    out.push(
      place(box({ size: [long - 0.05, wide, 0.022], color: look.paint, bevel: 0.006 }), {
        at: [(x0 + x1) / 2, y, (z0 + z1) / 2 - 0.004],
        pitch,
      }),
    );
    for (const dy of [-0.22, 0.22]) {
      out.push(
        // Hinge on the turret's side, hasp and its staple over the back edge.
        cylinder({
          radius: 0.013,
          length: 0.1,
          segments: 6,
          axis: 'y',
          at: [x0 - 0.022, y + dy, z0 + 0.014],
          color: look.groove,
        }),
        box({ size: [0.05, 0.045, 0.012], at: [x1 + 0.04, y + dy, z1 + 0.015], color: look.steel }),
        beam({
          from: [x1 - 0.004, y + dy, z1 + 0.021],
          to: [x1 - 0.031, y + dy, z1 - 0.07],
          width: 0.04,
          height: 0.012,
          color: look.steel,
        }),
      );
    }
  }
  // Pressed ribs down the back, and the weld round either end.
  const [head, bulge, foot] = b.back;
  const between = (p: Vec2, q: Vec2, t: number, y: number): Vec3 => [
    p[0] + (q[0] - p[0]) * t,
    y,
    p[1] + (q[1] - p[1]) * t,
  ];
  for (const y of [-0.5, 0, 0.5])
    for (const [from, to] of [
      [between(head, bulge, 0.42, y), between(head, bulge, 1, y)],
      [between(bulge, foot, 0, y), between(bulge, foot, 0.88, y)],
    ] as const)
      out.push(beam({ from, to, width: 0.05, height: 0.022, up: [-1, 0, 0], color: look.paint }));
  for (const s of [1, -1])
    for (const [[ax, az], [bx, bz]] of [[head, bulge], [bulge, foot], b.lid] as const)
      out.push(
        beam({
          from: [ax, s * b.half, az],
          to: [bx, s * b.half, bz],
          width: 0.014,
          color: look.groove,
        }),
      );
  return merge(out);
}

/** The escape hatch's hinge under it and the bolts round its rim (local: +X out of the wall, the disc
 *  0.25 m in radius standing `proud`). */
export function hatchFittings(proud: number, look: Look): Mesh {
  const out: Mesh[] = [
    // The pin the hatch drops on.
    cylinder({
      radius: 0.022,
      length: 0.34,
      segments: 8,
      axis: 'y',
      at: [proud - 0.018, 0, -0.292],
      color: look.groove,
    }),
  ];
  for (const y of [-0.1, 0.1])
    out.push(
      // Its arm, laid over the disc's rim, and the lug that carries the pin on the wall.
      box({ size: [0.024, 0.065, 0.13], at: [proud - 0.004, y, -0.312], color: look.paint }),
      box({ size: [0.075, 0.05, 0.06], at: [proud - 0.045, y * 1.55, -0.322], color: look.paint }),
    );
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * 2 * Math.PI;
    if (dmath.sin(a) < -0.8) continue;
    out.push(
      place(bolt('x', 0.016, 0.012, look.paint), {
        at: [proud, 0.165 * dmath.cos(a), 0.165 * dmath.sin(a)],
      }),
    );
  }
  return merge(out);
}

/** The visor block's guides and the joint between its two shutters; `x` its face, `y` its middle. */
export function visorFittings(
  o: { readonly x: number; readonly y: number; readonly foot: number; readonly head: number },
  look: Look,
): Mesh {
  const tall = o.head - o.foot;
  const out: Mesh[] = [
    // Where the upper shutter meets the lower one, under the slit.
    box({
      size: [0.008, 0.5, 0.012],
      at: [o.x + 0.002, o.y, o.foot + 0.035],
      color: look.groove,
    }),
  ];
  for (const s of [1, -1]) {
    const y = o.y + s * 0.255;
    out.push(
      box({
        size: [0.05, 0.065, tall + 0.05],
        at: [o.x + 0.005, y, o.foot - 0.025],
        color: look.paint,
        bevel: 0.01,
      }),
    );
    for (const z of [o.foot + 0.02, o.head - 0.02])
      out.push(place(bolt('x', 0.02, 0.016, look.paint), { at: [o.x + 0.03, y, z] }));
  }
  return merge(out);
}

/** Pressings down a front mudguard's brow, and the outer flap that folds up for the narrow rail tracks.
 *  `top` runs (x, z) over its upper face: hinge, brow, folded lip, foot. The glacis covers the inner part
 *  of the shelf, so the ribs lie ahead of the brow and the flap's joint outside the hull. */
export function guardFittings(
  top: readonly Vec2[],
  s: 1 | -1,
  edges: { readonly inner: number; readonly outer: number },
  look: Look,
): Mesh {
  const [hinge = [0, 0], brow = [0, 0], fold = [0, 0], foot = [0, 0]] = top;
  const at = (a: Vec2, b: Vec2, t: number, y: number, up: number): Vec3 => {
    const l = dmath.hypot(b[0] - a[0], b[1] - a[1]);
    // `up` stands off the sheet, whichever way it leans.
    const n: Vec2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    return [a[0] + (b[0] - a[0]) * t + n[0] * up, s * y, a[1] + (b[1] - a[1]) * t + n[1] * up];
  };
  const joint = edges.outer - 0.11;
  const out: Mesh[] = [];
  for (const [a, b, t0] of [
    [hinge, brow, 0.05],
    [brow, fold, 0],
    [fold, foot, 0],
  ] as const)
    out.push(
      beam({
        from: at(a, b, t0, joint, 0),
        to: at(a, b, 1, joint, 0),
        width: 0.012,
        height: 0.006,
        color: look.groove,
      }),
    );
  // The flap's two hinges lie across the joint, four rivets each.
  for (const t of [0.24, 0.8]) {
    out.push(
      beam({
        from: at(hinge, brow, t - 0.09, joint, 0.006),
        to: at(hinge, brow, t + 0.09, joint, 0.006),
        width: 0.022,
        segments: 6,
        color: look.paint,
      }),
    );
    for (const dy of [-0.04, 0.04])
      for (const dt of [-0.05, 0.05])
        out.push(
          place(bolt('z', 0.01, 0.006, look.steel), {
            at: at(hinge, brow, t + dt, joint + dy, 0),
          }),
        );
  }
  // Three pressed ribs over the brow keep the sheet from drumming.
  for (const k of [0.16, 0.4, 0.64])
    out.push(
      beam({
        from: at(brow, fold, 0.1, edges.inner + k * (joint - edges.inner) * 1.25, 0.002),
        to: at(brow, fold, 0.92, edges.inner + k * (joint - edges.inner) * 1.25, 0.002),
        width: 0.05,
        height: 0.02,
        color: look.paint,
      }),
    );
  return merge(out);
}

/** A flat plate of plan `profile` standing on `z`, `tall` high. */
const slab = (profile: readonly Vec2[], z: number, tall: number, color: Vec3): Mesh =>
  place(prism({ profile: [...profile], depth: tall, plane: 'xy', centred: false, color }), {
    at: [0, 0, z],
  });

/** A rectangle `x` × `y` (half sizes) about the origin with corners of radius `r`, `n` chords each. */
function rounded(x: number, y: number, r: number, n: number): Vec2[] {
  return [0, 1, 2, 3].flatMap((q) =>
    Array.from({ length: n + 1 }, (_, i): Vec2 => {
      const a = ((q + i / n) * Math.PI) / 2;
      const [cx, cy] = [q === 0 || q === 3 ? x - r : r - x, q < 2 ? y - r : r - y];
      return [cx + r * dmath.cos(a), cy + r * dmath.sin(a)];
    }),
  );
}

/** The loader's hatch, turret frame: its middle 650 mm right of and 100 mm behind the ring's centre. */
export const LOADER = { at: [-0.1, -0.65], half: [0.2, 0.275], corner: 0.115, lid: 0.034 } as const;

/** The lid alone, on a roof at `z`: what the middle and far tank keep of the loader's hatch. */
export const loaderLid = (z: number, chords: number, color: Vec3): Mesh =>
  place(
    slab(
      rounded(LOADER.half[0], LOADER.half[1], LOADER.corner, chords),
      -0.01,
      LOADER.lid + 0.01,
      color,
    ),
    { at: [LOADER.at[0], LOADER.at[1], z] },
  );

/** The loader's hatch of the 1943 turret: a lid with an eased rim and the latch disc in its middle, in a
 *  bolted frame, on two strap hinges at the front, its handle at the rear. */
export function loaderHatch(z: number, look: Look): Mesh {
  const flat = (x: number, y: number, r: number, foot: number, tall: number): Mesh =>
    slab(rounded(x, y, r, 5), foot, tall, look.paint);
  const [hx, hy] = LOADER.half;
  const top = LOADER.lid;
  const out: Mesh[] = [
    flat(0.255, 0.33, 0.17, -0.01, 0.022),
    flat(hx, hy, LOADER.corner, -0.01, top - 0.002),
    flat(hx - 0.02, hy - 0.02, LOADER.corner - 0.02, top - 0.014, 0.014),
    // The latch: a disc set in the lid, with the hole for the key.
    cylinder({
      radius: 0.062,
      length: 0.01,
      segments: 16,
      at: [-0.012, 0, top + 0.003],
      color: look.paint,
    }),
    cylinder({
      radius: 0.014,
      length: 0.006,
      segments: 8,
      at: [-0.012, 0, top + 0.007],
      color: look.groove,
    }),
    // The clip its arm locks in, at the rear edge.
    box({ size: [0.05, 0.05, 0.03], at: [-hx - 0.012, 0, 0.004], color: look.paint }),
  ];
  // Eleven bolts hold the frame, none where the hinges stand.
  const bolts = [-1, 1].flatMap((s): Vec2[] => [
    [0.222, s * 0.17],
    [0.13, s * 0.287],
    [-0.028, s * 0.298],
    [-0.186, s * 0.25],
    [-0.224, s * 0.1],
  ]);
  for (const [x, y] of [[0.222, 0] as const, ...bolts])
    out.push(place(bolt('z', 0.013, 0.009, look.groove), { at: [x, y, 0.012] }));
  for (const y of [-0.1, 0.1]) {
    out.push(
      // The knuckle on the frame, and the strap from it over the lid with two bolts 110 mm apart.
      box({ size: [0.06, 0.1, 0.034], at: [0.235, y, 0], color: look.paint, bevel: 0.006 }),
      cylinder({
        radius: 0.013,
        length: 0.112,
        segments: 8,
        axis: 'y',
        at: [0.235, y, 0.034],
        color: look.groove,
      }),
      box({
        size: [0.222, 0.048, 0.012],
        at: [0.116, y, top - 0.001],
        color: look.paint,
        bevel: 0.003,
      }),
      ...[0.026, 0.136].map((x) =>
        place(bolt('z', 0.014, 0.009, look.groove), { at: [x, y, top + 0.01] }),
      ),
    );
  }
  // The handle: 162 mm between its feet, of 18 mm bar.
  const grip: readonly Vec3[] = [
    [-0.136, -0.081, top - 0.004],
    [-0.136, -0.066, top + 0.045],
    [-0.136, 0.066, top + 0.045],
    [-0.136, 0.081, top - 0.004],
  ];
  for (let i = 0; i + 1 < grip.length; i++)
    out.push(
      beam({
        from: grip[i] ?? [0, 0, 0],
        to: grip[i + 1] ?? [0, 0, 0],
        width: 0.018,
        segments: 6,
        color: look.steel,
      }),
    );
  return place(merge(out), { at: [LOADER.at[0], LOADER.at[1], z] });
}

/** The loader's periscope, 400 mm ahead of the ring's centre: glass under a cover bent from 15 mm steel,
 *  190 mm wide at the front and narrower behind, open to the front. */
export function loaderPeriscope(z: number, look: Look, glass: Vec3): Mesh {
  const [front, rear, tall, t] = [0.095, 0.075, 0.075, 0.015];
  // A cheek runs from the front edge to the rear one, `t` thick; the left is the right one mirrored.
  const cheek: Vec2[] = [
    [0.06, front - t],
    [0.06, front],
    [-0.06, rear],
    [-0.06, rear - t],
  ];
  const lid: Vec2[] = [
    [0.06, -front],
    [0.06, front],
    [-0.06, rear],
    [-0.06, -rear],
  ];
  return place(
    merge([
      slab(lid, tall - t, t, look.paint),
      slab(cheek, -0.006, tall - t + 0.008, look.paint),
      slab(cheek.map(([x, y]): Vec2 => [x, -y]).reverse(), -0.006, tall - t + 0.008, look.paint),
      box({ size: [0.075, 0.135, tall - 0.008], at: [-0.012, 0, -0.004], color: glass }),
    ]),
    { at: [0.4, -0.64, z] },
  );
}

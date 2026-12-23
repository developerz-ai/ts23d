// Jupiter boiler: Russia-iron wagon-top barrel with brass bands, graphite smokebox (riveted, door
// with dogs and the blue "60" plate), the big funnel stack sooted at the lip, brass steam dome
// with whistle and safety valve, Caledonian-blue sand dome lettered "60", bell in its yoke.

import {
  type BuildContext,
  beam,
  dmath,
  grime,
  hex,
  type Mesh,
  merge,
  place,
  text,
} from '@developerz.ai/ts23d';
import {
  BOILER_R,
  BOILER_Z,
  bx,
  F,
  type Finish,
  facetDepth,
  facetRadius,
  jacketRadius,
  type Layout,
  LETTERS,
  lath,
  pipe,
  SMOKEBOX_R,
  STACK_H,
  TAPER,
  TAPER_LEN,
  WAGON_LEN,
} from './shared.ts';

const TOP = BOILER_Z + BOILER_R * 0.95;

/** Rivet heads in a ring round the X axis at station x on a `segs`-sided jacket of radius r: each
 *  head sits on the flat under it, 1.5 mm in (QA connections: heads between two vertices stood
 *  up to 4 mm off the chord). */
function rivetRing(x: number, r: number, n: number, segs: number, f = F.smokebox): Mesh[] {
  // Snap heads 40 mm across; the graphite is rubbed off their crowns, so they catch the light.
  const head = lath({
    profile: [
      [0.02, 0],
      [0.016, 0.011],
      [0, 0.015],
    ],
    segments: 5,
    ...f,
    color: [f.color[0] * 2.2, f.color[1] * 2.2, f.color[2] * 2.2],
  });
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    // Local +Z of the head turns to the radial direction (0, cos a, sin a).
    return place(head, {
      at: [
        x,
        dmath.cos(a) * (facetRadius(r, segs, a) - 0.0015),
        BOILER_Z + dmath.sin(a) * (facetRadius(r, segs, a) - 0.0015),
      ],
      roll: -(Math.PI / 2 - a),
    });
  });
}

/** The row of rivets that closes the stack's rim band onto its cone, on the lathe's flats. */
function stackRivets(x: number, z: number, r: number, segs: number): Mesh[] {
  const head = lath({
    profile: [
      [0.016, 0],
      [0.012, 0.009],
      [0, 0.012],
    ],
    segments: 5,
    ...F.smokebox,
  });
  const n = 2 * segs;
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    const d = facetRadius(r, segs, a) - 0.001;
    // Local +Z of the head turns to the radial direction.
    return place(head, {
      at: [x + dmath.cos(a) * d, dmath.sin(a) * d, z],
      pitch: Math.PI / 2,
      yaw: a,
    });
  });
}

export function buildBoiler(ctx: BuildContext, L: Layout, number: string): void {
  const { lod, segs, barrelFront, barrelRear, smokeFront, stackX, stackBase } = L;
  /** Far, what is round in the outline keeps more sides than the rest of the engine. */
  const round = lod === 2 ? 10 : segs;

  ctx.part(
    'boiler_barrel',
    lath({
      profile: [
        [BOILER_R, barrelRear],
        [BOILER_R, barrelRear + WAGON_LEN],
        [BOILER_R * TAPER, barrelRear + WAGON_LEN + TAPER_LEN],
        [BOILER_R * TAPER, barrelFront],
      ],
      segments: round,
      axis: 'x',
      at: [0, 0, BOILER_Z],
      // Far, its ends lie in the firebox and the smokebox.
      caps: lod < 2,
      ...F.russia,
    }),
    { parent: 'locomotive' },
  );
  ctx.part(
    'boiler_saddle',
    grime(bx(smokeFront - 1.0, smokeFront - 0.1, -0.55, 0.55, 1.04, BOILER_Z, F.black), {
      ground: 1.5,
      groundStrength: 0.3,
    }),
    { parent: 'locomotive' },
  );

  // Smokebox: graphite iron, a front ring, the door with hinge straps, dogs and number plate.
  const sm: Mesh[] = [
    lath({
      profile:
        lod < 2
          ? [
              [SMOKEBOX_R, barrelFront - 0.02],
              [SMOKEBOX_R, smokeFront - 0.06],
              [SMOKEBOX_R - 0.04, smokeFront],
              [0.5, smokeFront + 0.01],
              [0.48, smokeFront + 0.04],
              [0.36, smokeFront + 0.06],
              [0, smokeFront + 0.07],
            ]
          : [
              [SMOKEBOX_R, barrelFront - 0.02],
              [SMOKEBOX_R, smokeFront - 0.02],
              [0, smokeFront + 0.07],
            ],
      segments: round,
      axis: 'x',
      at: [0, 0, BOILER_Z],
      caps: true,
      ...F.smokebox,
    }),
  ];
  if (lod < 2) {
    const plateX = smokeFront + 0.07;
    sm.push(
      // Number plate: brass ring round a blue enamel disc, brass numerals. The ring's back edge
      // sinks into the dished door (QA connections: it stood 4 mm proud of the dish).
      lath({
        profile: [
          [0.16, plateX - 0.007],
          [0.16, plateX + 0.02],
          [0.13, plateX + 0.025],
          [0.13, plateX + 0.015],
        ],
        segments: 24,
        axis: 'x',
        at: [0, 0, BOILER_Z],
        ...F.brass,
      }),
      lath({
        profile: [
          [0.131, plateX + 0.015],
          [0, plateX + 0.015],
        ],
        segments: 24,
        axis: 'x',
        at: [0, 0, BOILER_Z],
        ...F.blue,
      }),
      // Hinge straps across the door, latch handle.
      bx(plateX - 0.03, plateX + 0.005, -0.42, -0.05, BOILER_Z + 0.2, BOILER_Z + 0.25, F.smokebox),
      bx(plateX - 0.03, plateX + 0.005, -0.42, -0.05, BOILER_Z - 0.25, BOILER_Z - 0.2, F.smokebox),
      bx(plateX - 0.04, plateX + 0.01, -0.46, -0.4, BOILER_Z - 0.28, BOILER_Z + 0.28, F.smokebox),
    );
    if (lod === 0) {
      sm.push(
        text(number, {
          // On the enamel disc: the decal's 2 mm lift is all the gap there is.
          origin: [plateX + 0.015, 0, BOILER_Z - 0.06],
          along: [0, 1, 0],
          height: 0.13,
          align: 'centre',
          ...LETTERS,
          ...F.brass,
        }),
        ...rivetRing(barrelFront + 0.04, SMOKEBOX_R, 40, segs),
        ...rivetRing(barrelFront + 0.11, SMOKEBOX_R, 40, segs),
        ...rivetRing(smokeFront - 0.1, SMOKEBOX_R, 40, segs),
        ...rivetRing(smokeFront - 0.17, SMOKEBOX_R, 40, segs),
      );
      // Door dogs round the rim.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        sm.push(
          bx(
            smokeFront,
            smokeFront + 0.05,
            dmath.cos(a) * 0.52 - 0.02,
            dmath.cos(a) * 0.52 + 0.02,
            BOILER_Z + dmath.sin(a) * 0.52 - 0.02,
            BOILER_Z + dmath.sin(a) * 0.52 + 0.02,
            F.smokebox,
          ),
        );
      }
    }
    // Brass boiler bands: jacket seams. Each follows the jacket under it (the one on the wagon-top
    // taper is a cone) with its edges 2 mm into the sheet (QA connections: a band at the full
    // radius over the taper stood 3 mm off it).
    const bands = lod === 0 ? 7 : 3;
    for (let i = 0; i <= bands; i++) {
      const x = barrelRear + 0.1 + ((barrelFront - barrelRear - 0.2) * i) / bands;
      const r = (dx: number): number => jacketRadius(L, x + dx);
      sm.push(
        lath({
          profile: [
            [r(-0.03) - 0.002, x - 0.03],
            [r(-0.025) + 0.008, x - 0.025],
            [r(0.025) + 0.008, x + 0.025],
            [r(0.03) - 0.002, x + 0.03],
          ],
          segments: segs,
          axis: 'x',
          at: [0, 0, BOILER_Z],
          ...F.brass,
        }),
      );
    }
  }
  if (lod === 2)
    // Far: three of the jacket's eight brass bands, bare rings, or the engine lost its gold lines.
    for (const k of [0.16, 0.5, 0.84]) {
      const x = barrelRear + (barrelFront - barrelRear) * k;
      const r = (at: number): number => jacketRadius(L, at) + 0.006;
      sm.push(
        lath({
          profile: [
            [r(x - 0.035), x - 0.035],
            [r(x + 0.035), x + 0.035],
          ],
          segments: round,
          axis: 'x',
          at: [0, 0, BOILER_Z],
          ...F.brass,
        }),
      );
    }
  ctx.part(
    'boiler_front',
    grime(merge(sm), { zones: [{ at: [stackX, 0, stackBase], radius: 0.9, strength: 0.35 }] }),
    { parent: 'locomotive' },
  );

  // Stack: the funnel-shaped spark-arrester stack of the wood burners. A straight column on the
  // smokebox, a cone out to a mouth wider than the smokebox itself, a riveted rim band and a
  // dished netting cap; sooted at the mouth.
  const mouth = 0.75;
  const stack: Mesh[] = [
    lath({
      profile:
        lod < 2
          ? [
              [0.38, 0],
              [0.37, 0.04],
              [0.3, 0.09],
              [0.28, 0.14],
              [0.28, 0.5],
              [0.3, 0.56],
              [mouth - 0.02, 1.42],
              [mouth, 1.47],
              [mouth + 0.015, STACK_H - 0.07],
              [mouth + 0.035, STACK_H - 0.05],
              [mouth + 0.035, STACK_H - 0.01],
              [mouth - 0.01, STACK_H - 0.01],
              [0.3, STACK_H - 0.03],
              [0, STACK_H],
            ]
          : [
              // The far smokebox is six-sided: its flat top lies 3 cm under the round one's.
              [0.3, -0.035],
              [0.28, 0.5],
              [mouth, 1.45],
              [mouth + 0.02, STACK_H - 0.02],
              [0, STACK_H],
            ],
      segments: segs,
      at: [stackX, 0, stackBase],
      caps: lod < 2,
      ...F.smokebox,
    }),
  ];
  if (lod === 0) stack.push(...stackRivets(stackX, stackBase + 1.49, mouth, segs));
  ctx.part(
    'stack',
    grime(merge(stack), {
      zones: [{ at: [stackX, 0, L.stackTop], radius: 0.8, strength: 0.4 }],
    }),
    { parent: 'locomotive' },
  );
  ctx.emitter('stack_smoke', {
    kind: 'smoke',
    parent: 'locomotive',
    at: [stackX, 0, L.stackTop + 0.02],
    rate: 18,
    life: 4,
    size: [0.5, 3],
    color: hex('#4a4a4a'),
    speed: 2.5,
    spreadDeg: 12,
    when: 'always',
  });

  // Domes: brass steam dome on a blue skirt (whistle + safety valve), blue sand dome, bell.
  const dome = (x: number, h: number, r: number, f: Finish): Mesh =>
    lath({
      profile:
        lod < 2
          ? [
              [r + 0.12, -0.08],
              [r + 0.02, 0.0],
              [r, 0.05],
              [r, h * 0.6],
              [r * 0.95, h * 0.72],
              [r * 0.7, h * 0.9],
              [r * 0.3, h],
              [0, h],
            ]
          : [
              [r + 0.02, -0.08],
              [r, h * 0.62],
              [r * 0.72, h * 0.9],
              [0, h],
            ],
      segments: lod === 2 ? 8 : segs,
      at: [x, 0, TOP - 0.06],
      ...f,
    });
  const steamX = barrelRear + 0.55;
  const sandX = barrelRear + 2.25;
  const bellX = (sandX + stackX) / 2 + 0.05;
  const d: Mesh[] = [dome(steamX, 0.78, 0.33, F.brass), dome(sandX, 0.62, 0.3, F.blue)];
  if (lod < 2) {
    // A band round a dome: a solid ring from just inside the dome wall (radius `wall`) out to r
    // (QA connections: open sheets at r hovered 4-7 mm off the wall).
    const ring = (x: number, wall: number, r: number, z0: number, z1: number, f: Finish): Mesh =>
      lath({
        profile: [
          [wall - 0.003, z0],
          [r, z0],
          [r, z1],
          [wall - 0.003, z1],
          [wall - 0.003, z0],
        ],
        segments: segs,
        at: [x, 0, TOP - 0.06],
        ...f,
      });
    d.push(
      // Steam-dome skirt in blue with a brass beading.
      ring(steamX, 0.33, 0.345, 0.0, 0.14, F.blue),
      ring(steamX, 0.33, 0.352, 0.13, 0.16, F.brass),
      // Sand dome: brass bands, crowned cap with a finial.
      ring(sandX, 0.3, 0.315, 0.02, 0.06, F.brass),
      ring(sandX, 0.3, 0.315, 0.34, 0.38, F.brass),
      lath({
        profile: [
          [0.32, 0],
          [0.3, 0.04],
          [0.2, 0.12],
          [0.06, 0.16],
          [0.05, 0.22],
          [0.07, 0.26],
          [0, 0.3],
        ],
        segments: segs,
        at: [sandX, 0, TOP - 0.06 + 0.5],
        caps: true,
        ...F.blue,
      }),
      // Whistle on the steam dome, safety-valve column beside it.
      lath({
        profile: [
          [0.035, 0],
          [0.035, 0.1],
          [0.065, 0.12],
          [0.065, 0.32],
          [0.03, 0.36],
          [0.01, 0.4],
        ],
        segments: 12,
        at: [steamX, 0, TOP + 0.7],
        caps: true,
        ...F.brass,
      }),
      lath({
        profile: [
          [0.05, 0],
          [0.05, 0.12],
          [0.07, 0.14],
          [0.04, 0.2],
        ],
        segments: 10,
        at: [steamX - 0.15, 0, TOP + 0.62],
        caps: true,
        ...F.brass,
      }),
    );
    if (lod === 0)
      for (const s of [1, -1])
        d.push(
          // Between the two bands (they hid the numerals' tops), on the dome's flats: the decal
          // lifts 2 mm off each facet (QA connections: a true-circle offset left 4 mm at chords).
          text(number, {
            origin: [sandX, s * 0.3, TOP + 0.06],
            along: [-s, 0, 0],
            height: 0.16,
            align: 'centre',
            ...LETTERS,
            ...F.brass,
            surface: (u) => facetDepth(0.3, segs, u) - 0.3,
          }),
        );
    // Bell in its yoke on a pedestal.
    const bellZ = TOP + 0.32;
    d.push(
      lath({
        profile: [
          [0.2, 0],
          [0.185, 0.03],
          [0.13, 0.18],
          [0.11, 0.3],
          [0.05, 0.34],
          [0.03, 0.4],
          // Crown stem up into the yoke's cross-bar (QA connections: the bell hung 3.5 cm under it).
          [0.03, 0.47],
        ],
        segments: segs,
        at: [bellX, 0, bellZ - 0.16],
        caps: true,
        ...F.brass,
      }),
      bx(bellX - 0.12, bellX + 0.12, -0.28, 0.28, TOP - 0.08, TOP + 0.0, F.brass),
      ...[0.25, -0.25].flatMap((y) =>
        pipe(
          [
            [bellX, y, TOP - 0.04],
            [bellX, y, bellZ + 0.12],
            [bellX, y * 0.6, bellZ + 0.3],
          ],
          0.045,
          F.brass,
          8,
        ),
      ),
      beam({
        from: [bellX, 0.17, bellZ + 0.3],
        to: [bellX, -0.17, bellZ + 0.3],
        width: 0.05,
        segments: 8,
        ...F.brass,
      }),
    );
  }
  ctx.part('boiler_domes', merge(d), { parent: 'locomotive' });
}

// Jupiter fittings: the big box headlamp (blue case, red side ovals, gold lining, crest, brass
// posts, glass lens over a chrome reflector) on its brackets ahead of the stack; running boards
// with brass edging; brass handrails on stanchions; pipework (check valves, feed and injector
// pipes, sand pipes). The pilot is in pilot.ts.

import {
  type BuildContext,
  beam,
  box,
  dmath,
  type Mesh,
  merge,
  planar,
  prism,
  translate,
  type Vec3,
} from '@developerz.ai/ts23d';
import {
  BOARD_Z,
  BOILER_R,
  BOILER_Z,
  BRASS,
  blended,
  bx,
  DECK_Z,
  F,
  type Finish,
  farPanel,
  jacketRadius,
  type Layout,
  lath,
  pipe,
  RAIL_TOP,
  ROD_Y,
  SMOKEBOX_R,
} from './shared.ts';

export function buildHeadlamp(ctx: BuildContext, L: Layout): void {
  const { lod, segs, smokeFront } = L;
  const lampZ = BOILER_Z + SMOKEBOX_R + 0.02;
  // Out in front of the smokebox: the stack's funnel reaches over the smokebox door at the height of
  // the lamp's roof (side photo), and the roof stands 3 cm clear of it.
  const cx = smokeFront + 0.38;
  // Far, the case has none of its gold lining and posts, and wears them in its blue.
  const paint = lod === 2 ? blended(F.blue, BRASS, 0.08) : F.blue;
  const m: Mesh[] = [
    // Platform on the smokebox top, the lamp case, its hipped roof.
    bx(cx - 0.42, cx + 0.36, -0.55, 0.55, lampZ - 0.14, lampZ - 0.06, F.blue),
    bx(cx - 0.3, cx + 0.25, -0.32, 0.32, lampZ - 0.06, lampZ + 0.64, paint),
    translate(
      prism({
        profile: [
          [-0.36, 0],
          [0.36, 0],
          [0.22, 0.14],
          [-0.22, 0.14],
        ],
        depth: 0.64,
        plane: 'yz',
        ...F.blue,
      }),
      [cx - 0.025, 0, lampZ + 0.64],
    ),
  ];
  if (lod === 2)
    for (const s of [1, -1])
      m.push(farPanel([cx - 0.17, cx + 0.12], [lampZ + 0.05, lampZ + 0.53], 0.324, s, F.red));
  else {
    const fz = lampZ + 0.29;
    m.push(
      // Lens bezel: red ring round a chrome reflector rim (glass is its own part).
      lath({
        profile: [
          [0.26, 0],
          [0.26, 0.025],
          [0.225, 0.03],
          [0.225, 0.0],
        ],
        segments: segs,
        axis: 'x',
        at: [cx + 0.25, 0, fz],
        ...F.red,
      }),
      lath({
        profile: [
          [0.226, 0.0],
          [0.14, -0.08],
          [0.03, -0.1],
          [0, -0.1],
        ],
        segments: segs,
        axis: 'x',
        at: [cx + 0.25, 0, fz],
        ...F.chrome,
      }),
      // Crest on the roof: a shaped blue board with a gold edge.
      translate(
        prism({
          profile: [
            [-0.1, 0],
            [0.1, 0],
            [0.08, 0.1],
            [0.11, 0.22],
            [0.06, 0.3],
            [-0.06, 0.3],
            [-0.11, 0.22],
            [-0.08, 0.1],
          ],
          depth: 0.04,
          plane: 'yz',
          ...F.blue,
        }),
        [cx + 0.08, 0, lampZ + 0.74],
      ),
      // Chimney.
      lath({
        profile: [
          [0.06, 0],
          [0.05, 0.1],
          [0.08, 0.13],
          [0.02, 0.17],
        ],
        segments: 10,
        at: [cx - 0.12, 0, lampZ + 0.78],
        caps: true,
        ...F.brass,
      }),
    );
    for (const s of [1, -1]) {
      // Red oval on each side of the case in a gold line.
      const oval = (y: number, a: number, b: number, f: Finish): Mesh => {
        const n = lod === 0 ? 20 : 12;
        const pts = Array.from({ length: n }, (_, i): Vec3 => {
          const t = (i / n) * Math.PI * 2;
          return [cx - 0.025 + dmath.cos(t) * a, y, lampZ + 0.29 + dmath.sin(t) * b];
        });
        return planar({ points: s > 0 ? pts.reverse() : pts, ...f });
      };
      m.push(oval(s * 0.322, 0.155, 0.255, F.brass), oval(s * 0.3235, 0.14, 0.24, F.red));
      // Gold lining: the case's corner posts and top/bottom rails in brass.
      for (const x of [cx - 0.3, cx + 0.25])
        m.push(bx(x - 0.012, x + 0.012, s * 0.31, s * 0.332, lampZ - 0.06, lampZ + 0.65, F.brass));
      m.push(
        bx(cx - 0.3, cx + 0.25, s * 0.31, s * 0.332, lampZ + 0.63, lampZ + 0.65, F.brass),
        // Brass posts flanking the lamp (flag-staff sockets), standing on the platform.
        lath({
          profile: [
            [0.025, 0],
            [0.02, 0.75],
            [0.035, 0.77],
            [0, 0.81],
          ],
          segments: 8,
          at: [cx + 0.27, s * 0.45, lampZ - 0.06],
          caps: true,
          ...F.brass,
        }),
      );
      // Bracket from the smokebox's shoulder out to the platform: a stay and a strut under it.
      m.push(
        ...pipe(
          [
            [cx - 0.25, s * 0.42, lampZ - 0.13],
            [smokeFront - 0.32, s * 0.44, BOILER_Z + 0.48],
          ],
          0.05,
          F.blue,
        ),
        ...pipe(
          [
            [cx + 0.22, s * 0.42, lampZ - 0.13],
            [smokeFront - 0.2, s * 0.57, BOILER_Z + 0.32],
          ],
          0.05,
          F.blue,
        ),
      );
    }
    ctx.part(
      'headlamp_lens',
      lath({
        profile: [
          [0.226, 0.0],
          [0.14, 0.014],
          [0, 0.016],
        ],
        segments: segs,
        axis: 'x',
        at: [cx + 0.25, 0, fz],
        ...F.glass,
      }),
      { parent: 'locomotive', surface: 'glass' },
    );
  }
  ctx.part('headlamp', merge(m), { parent: 'locomotive' });
}

/** Running boards, splasher-level brass edge, boiler handrails on stanchions. */
export function buildBoards(ctx: BuildContext, L: Layout): void {
  const { lod, barrelFront, cabFront, smokeFront, frontDriver } = L;
  const m: Mesh[] = [];
  for (const s of [1, -1]) {
    m.push(
      lod < 2
        ? bx(barrelFront, cabFront, s * 0.74, s * 1.16, BOARD_Z, BOARD_Z + 0.04, F.black)
        : // As deep as the brass edge angle it carries near, whose face its own outer one is.
          box({
            size: [barrelFront - cabFront, 0.42, 0.095],
            at: [(barrelFront + cabFront) / 2, s * 0.95, BOARD_Z - 0.05],
            ...F.black,
            omit: [s > 0 ? 'left' : 'right'],
          }),
      // Drop plate ahead of the drivers: inboard of the main rod's plane (ROD_Y ± 0.03), which
      // it used to fill — the rod drove straight through it.
      bx(
        frontDriver + 0.94,
        frontDriver + 1.06,
        s * 0.74,
        s * (ROD_Y - 0.06),
        1.04,
        BOARD_Z,
        F.black,
      ),
    );
    if (lod === 2)
      m.push(
        farPanel([cabFront, barrelFront], [BOARD_Z - 0.05, BOARD_Z + 0.045], 1.16, s, F.brass),
      );
    else
      m.push(
        // Brass edge angle along the board.
        bx(
          barrelFront + 0.05,
          cabFront,
          s * 1.16,
          s * 1.175,
          BOARD_Z - 0.05,
          BOARD_Z + 0.045,
          F.brass,
        ),
        // Boiler handrail on stanchions, front end bent down to the smokebox.
        ...pipe(
          [
            [cabFront - 0.02, s * (BOILER_R + 0.1), BOILER_Z + 0.3],
            [smokeFront - 0.2, s * (SMOKEBOX_R + 0.1), BOILER_Z + 0.3],
          ],
          0.032,
          F.brass,
          lod === 0 ? 8 : 5,
        ),
      );
    // Stanchions: foot 1 cm into the jacket at its true radius there (wagon-top taper, smokebox),
    // knob on the handrail line (QA connections: feet set at the full barrel radius on the
    // equator stood clear of the jacket 27 cm up, knobs off the sloping rail).
    if (lod < 2)
      // LOD1 keeps the outer two, without their knobs: a rail on nothing hangs in the air.
      for (const i of lod === 0 ? [0, 1, 2, 3, 4] : [0, 4]) {
        const x = cabFront + 0.3 + ((smokeFront - 0.25 - cabFront - 0.3) * i) / 4;
        const foot = Math.sqrt(dmath.pow(jacketRadius(L, x), 2) - 0.27 * 0.27) - 0.01;
        const t = (x - (cabFront - 0.02)) / (smokeFront - 0.2 - (cabFront - 0.02));
        const rail = BOILER_R + 0.1 + (SMOKEBOX_R - BOILER_R) * t;
        m.push(
          beam({
            from: [x, s * foot, BOILER_Z + 0.27],
            to: [x, s * rail, BOILER_Z + 0.3],
            width: 0.022,
            segments: lod === 0 ? 6 : 3,
            ...F.brass,
          }),
        );
        if (lod > 0) continue;
        m.push(
          lath({
            profile: [
              [0.028, -0.02],
              [0.028, 0.02],
              [0, 0.03],
            ],
            segments: 8,
            axis: 'y',
            at: [x, s * rail, BOILER_Z + 0.3],
            ...F.brass,
          }),
        );
      }
  }
  ctx.part('running_boards', merge(m), { parent: 'locomotive' });
}

/** Check valves, feed pipes, injector, sand pipes, whistle cord: LOD0 plumbing. */
export function buildPipework(ctx: BuildContext, L: Layout): void {
  if (L.lod !== 0) return;
  const { cabFront, barrelRear, frontDriver } = L;
  const m: Mesh[] = [];
  const valveX = frontDriver + 0.75;
  for (const s of [1, -1]) {
    const y = s * (BOILER_R - 0.02);
    // Check valve: a brass globe on the boiler side, feed pipe back to the injector under the cab.
    // Its profile runs towards +Y on both sides: run back, a lathe looks inward.
    const globe = (
      [
        [0.05, 0],
        [0.07, 0.03],
        [0.08, 0.08],
        [0.06, 0.13],
        [0.03, 0.16],
      ] as const
    ).map(([r, out]) => [r, s * out] as const);
    m.push(
      translate(
        lath({
          profile: s > 0 ? globe : globe.toReversed(),
          segments: 12,
          axis: 'y',
          caps: true,
          ...F.brass,
        }),
        [valveX, y - s * 0.03, BOILER_Z - 0.18],
      ),
      ...pipe(
        [
          [valveX, s * (BOILER_R + 0.12), BOILER_Z - 0.2],
          [valveX - 0.3, s * (BOILER_R + 0.15), BOILER_Z - 0.45],
          [cabFront + 0.2, s * (BOILER_R + 0.15), BOILER_Z - 0.45],
          [cabFront - 0.2, s * 0.95, DECK_Z - 0.2],
        ],
        0.04,
        F.brass,
      ),
      // Injector body hanging under the deck edge.
      lath({
        profile: [
          [0.03, 0],
          [0.06, 0.05],
          [0.06, 0.3],
          [0.03, 0.35],
        ],
        segments: 10,
        axis: 'x',
        at: [cabFront - 0.55, s * 0.95, DECK_Z - 0.26],
        caps: true,
        ...F.brass,
      }),
      // Steam supply from the backhead turret to the injector.
      ...pipe(
        [
          [cabFront - 0.2, s * 0.95, DECK_Z - 0.2],
          [cabFront - 0.2, s * 0.95, DECK_Z - 0.26],
        ],
        0.04,
        F.brass,
      ),
      // Sand pipes from the sand dome down ahead of the front driver.
      ...pipe(
        [
          [barrelRear + 2.25, s * 0.3, BOILER_Z + BOILER_R * 0.95 - 0.01],
          [barrelRear + 2.25, s * 0.47, BOILER_Z + 0.43],
          [barrelRear + 2.25, s * 0.62, BOILER_Z + 0.22],
          [barrelRear + 2.25, s * (BOILER_R + 0.05), BOILER_Z + 0.1],
          [frontDriver + 0.95, s * (BOILER_R + 0.12), BOARD_Z - 0.05],
          [frontDriver + 0.95, s * 0.74, RAIL_TOP + 0.5],
          [frontDriver + 0.72, s * 0.72, RAIL_TOP + 0.25],
        ],
        0.03,
        F.brass,
      ),
    );
  }
  ctx.part('pipework', merge(m), { parent: 'locomotive' });
}

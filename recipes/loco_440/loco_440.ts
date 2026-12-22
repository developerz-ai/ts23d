// American 4-4-0 "Jupiter" (Schenectady 1868, Central Pacific No. 60) as the 1979 operating replica
// at Golden Spike NHP in its 1994+ Caledonian-blue / vermilion / gold livery: 5 ft 4 in (1.626 m)
// drivers, 16 × 24 in cylinders, 1.435 m gauge; engine + tender ≈ 17.4 m × 2.8 m × 4.6 m over
// the rail (estimated from photos, wheels as ruler). A family over the Whyte arrangement: the
// frame, boiler and rods are laid out from it. Russia-iron jacket, brass domes / cylinders /
// bands, graphite smokebox and stack, one coach enamel on cab, open pilot and tender, polished
// steel rods, weathered ties. Dossier: ./README.md.

import { clear, defineFamily, noOverlap, touches } from '@developerz.ai/ts23d';
import { buildBoiler } from './boiler.ts';
import { buildCab } from './cab.ts';
import { buildBoards, buildHeadlamp, buildPipework } from './fittings.ts';
import { buildPilot } from './pilot.ts';
import { buildFrame, buildRods, buildSplashers, gearOf } from './running-gear.ts';
import { GAUGE, HEAD, layoutOf, mirrored, whenBuilt } from './shared.ts';
import { buildSoot } from './soot.ts';
import { buildTender } from './tender.ts';
import { buildTrack } from './track.ts';
import { FINISHES, worn } from './wear.ts';

interface Params {
  /** Whyte notation; the frame, boiler and rods are laid out from it. */
  readonly arrangement: string;
  readonly number: string;
  readonly name: string;
}

const WIKI = 'https://en.wikipedia.org/wiki/Jupiter_(locomotive)';

const americanFamily = defineFamily<Params>({
  kind: 'vehicle',
  tags: ['rail', 'steam', '19th-century'],
  sources: [
    `${WIKI} (Schenectady 1868, 4-4-0, 5 ft 4 in drivers, 16 × 24 in cylinders, standard gauge; replica O'Connor 1979)`,
    'https://utahrails.net/utahrails/promontory-locomotives.php (1994 repaint from 1868-69 newspaper descriptions; "Pepsi" blue refined to Caledonian blue)',
    'https://home.nps.gov/gosp/learn/historyculture/horse-of-a-different-color.htm (1869: "gleaming in blue and crimson with gold")',
    'https://commons.wikimedia.org/wiki/File:Replica_of_Central_Pacific_Railroad_-_60_steam_locomotive_(4-4-0)_(Golden_Spike_National_Historic_Site,_Utah,_USA)_1_(22825879887).jpg (side 3/4)',
    'https://commons.wikimedia.org/wiki/File:Central_Pacific_Jupiter_01.jpg (front)',
    'https://commons.wikimedia.org/wiki/File:Replica_of_Central_Pacific_Railroad_-_60_steam_locomotive%27s_tender_(Golden_Spike_National_Historic_Site,_Utah,_USA)_(23219999275).jpg (tender side)',
    'https://en.wikipedia.org/wiki/4-4-0 (American type: 2-axle lead truck, 2 coupled axles)',
    'https://en.wikipedia.org/wiki/Standard-gauge_railway (1435 mm)',
  ],
  real: {
    length: 17.4,
    width: 2.8,
    height: 4.9,
    tolerance: 0.05,
    measures: [
      {
        label: 'driver diameter (5 ft 4 in)',
        axis: 'z',
        value: 1.626,
        parts: ['axle_driver_0_wheel_l'],
        source: WIKI,
      },
      {
        label: 'lead truck wheel diameter (30 in, typical; not in the Jupiter infobox)',
        axis: 'z',
        value: 0.762,
        parts: ['axle_lead_0_wheel_l'],
      },
      {
        label: 'rail centres (1435 mm gauge + 72 mm head)',
        axis: 'y',
        value: GAUGE + HEAD,
        between: ['track_rail_l', 'track_rail_r'],
        source: 'https://en.wikipedia.org/wiki/Standard-gauge_railway',
      },
      {
        label: 'driver wheelbase (8 ft, estimated from the reference photo)',
        axis: 'x',
        value: 2.44,
        between: ['axle_driver_0_wheel_l', 'axle_driver_1_wheel_l'],
      },
      {
        label: 'boiler barrel diameter (49 in, typical)',
        axis: 'y',
        value: 1.24,
        parts: ['boiler_barrel'],
      },
      {
        label: 'funnel stack height (scaled from the side photo, lead wheels as ruler: README)',
        axis: 'z',
        value: 1.85,
        parts: ['stack'],
      },
    ],
  },
  // Measured 62.1k / 19.8k / 1.82k: sixteen wheels, a 17 m tender + track, riveted smokebox and
  // tender at LOD0, the big plates split so soot and dust have vertices to live on and cut on the
  // enamel's bands so the paint is at true scale (8k; the class allows 150k); LOD1
  // keeps every wheel spoked and the rods; LOD2 is the silhouette with two-tone wheel discs
  // (eight and ten sides: six read as nuts; the class allows 2k).
  budget: { triangles: [62500, 20000, 1850] },
  // Boiler, tank and frames are plate, not billets: 10 mm mean, 33 t with the length of track.
  // Project strips all weigh as `custom`: here that is the enamel, on iron and steel.
  physics: { shell: 0.01, density: { custom: 7850 } },
  checks: [
    clear('axle_*', 'boiler*'),
    // The stack's funnel leans out over the lamp's roof and chimney.
    clear('headlamp', 'stack', 0.02),
    clear('cab', 'boiler*'),
    noOverlap('axle_driver_*_wheel_l'),
    touches('boiler_barrel', 'frame'),
    touches('cab', 'frame'),
    whenBuilt('crosshead_l', touches('crosshead_l', 'guides')),
    mirrored,
  ],
  finishes: FINISHES,
  // Lower and more side-on than the default 3/4: the 17 m train fills the frame and the worn
  // side (soot off the stack, oil on the motion, dust up the trucks) faces the lens.
  hero: { azDeg: -52, elDeg: 13 },
  defaults: { arrangement: '4-4-0', number: '60', name: 'JUPITER' },
  build(raw, p) {
    const L = layoutOf(raw, p.arrangement);
    buildTrack(raw, L);
    // Every engine and tender part passes through the wear on its way in (soot, oil, dust, lime).
    const ctx = worn(raw, L);

    ctx.group('locomotive');
    const gear = gearOf(ctx);
    buildFrame(ctx, L);
    L.leads.forEach((a, i) => {
      gear.wheelset(`axle_lead_${i}`, a.x, a.radius, 'locomotive', null, 0, ['lead_truck']);
    });
    L.drivers.forEach((a, i) => {
      gear.wheelset(`axle_driver_${i}`, a.x, a.radius, 'locomotive', 0, ctx.pick([16, 8, 0]), [
        'frame',
        'rod_side_l',
        'rod_side_r',
        'rod_main_l',
        'rod_main_r',
      ]);
    });
    buildRods(ctx, L, gear);
    buildSplashers(ctx, L);
    buildBoiler(ctx, L, p.number);
    buildHeadlamp(ctx, L);
    buildBoards(ctx, L);
    buildPilot(ctx, L);
    buildPipework(ctx, L);
    buildCab(ctx, L, p.name);
    buildSoot(ctx, L);

    buildTender(ctx, L, gear, p.name);
  },
});

/** American 4-4-0 in Jupiter colours. */
export const loco_440 = americanFamily.variant({
  name: 'loco_440',
  description:
    'Central Pacific No. 60 "Jupiter" 4-4-0 (1979 Golden Spike replica): funnel stack, brass steam dome and cylinders, Russia-iron boiler, box headlamp, open-barred blue pilot, red spoked drivers with polished rods, lettered tender, track',
});

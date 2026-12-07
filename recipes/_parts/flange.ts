// Weld-neck pipe flange with a bolt circle of nuts. Origin = the gasket face, the neck runs along +Z
// (towards the pipe). Composes hex_nut for the bolts. Real DN100 PN16: Ø 220 mm, 8 × M16 in 18 mm
// holes on a 180 mm PCD, straddling the centrelines, 20 mm thick (EN 1092-1).
// Two builds from one set of params: `flange` (definePart, code: a lathe body with the nuts merged)
// and `cadFlange` (an exact solid from the CAD tier: revolved body, eight holes drilled through,
// filleted hub, chamfered rim; the lathe body is its fallback). definePart's build has no ctx, so
// it cannot ask `ctx.neural`; cadFlange is a plain function a recipe calls with its ctx, and the
// cache entry lives under that recipe (recipes/parts_catalogue/neural/).

import {
  type BuildContext,
  type CadStep,
  cadPart,
  definePart,
  dmath,
  hex,
  type Lod,
  lathe,
  type Mesh,
  merge,
  place,
  type Vec3,
} from '@developerz.ai/ts23d';
import { hex_nut } from './hex_nut.ts';
import { METRIC, METRIC_SIZES, type MetricSize } from './metric.ts';
import { PAINT_GREEN } from './shape.ts';

const params = {
  pipe: 0.114,
  outer: 0.22,
  thickness: 0.02,
  pcd: 0.18,
  bolts: 8,
  boltSize: 'M16' as MetricSize,
};
type FlangeParams = Readonly<typeof params>;

/** Hub radius where it meets the plate, and the hub's top height. */
const hubOf = (p: FlangeParams) => ({
  rp: p.pipe / 2,
  rn: p.pipe / 2 + (p.outer / 2 - p.pipe / 2) * 0.3,
  top: p.thickness * 3,
});

/** Angle of bolt i: holes straddle the centrelines (EN 1092-1), half a pitch off the X axis. */
export const boltAngle = (i: number, bolts: number): number => ((i + 0.5) / bolts) * Math.PI * 2;

/** The code-built body (no holes): the `flange` part's, and `cadFlange`'s fallback. */
export function flangeBody(p: FlangeParams, lod: Lod): Mesh {
  const { rp, rn, top } = hubOf(p);
  const ro = p.outer / 2;
  const t = p.thickness;
  const c = lod === 0 ? t * 0.1 : 0;
  return lathe({
    profile: [
      [rp * 0.86, 0],
      [ro - c, 0],
      [ro, c],
      [ro, t],
      [rn, t],
      [rp, top],
      [rp * 0.86, top],
      [rp * 0.86, 0],
    ],
    segments: [32, 16, 10][lod] ?? 10,
    color: PAINT_GREEN,
    strip: 'steel_painted',
  });
}

/** Nut centres on the plate's back face (part frame). */
export function nutSeats(p: FlangeParams): Vec3[] {
  return Array.from({ length: p.bolts }, (_, i) => {
    const a = boltAngle(i, p.bolts);
    return [(p.pcd / 2) * dmath.cos(a), (p.pcd / 2) * dmath.sin(a), p.thickness - 0.0005];
  });
}

export const flange = definePart({
  name: 'flange',
  description: 'weld-neck pipe flange with a ring of bolts (nuts on the back face)',
  tags: ['pipe', 'industrial', 'hardware'],
  params,
  schema: {
    pipe: { min: 0.01, max: 2, unit: 'm', doc: 'pipe outside diameter it welds to' },
    outer: { min: 0.03, max: 3, unit: 'm', doc: 'flange outside diameter' },
    thickness: { min: 0.004, max: 0.2, unit: 'm' },
    pcd: { min: 0.02, max: 3, unit: 'm', doc: 'bolt circle (pitch circle) diameter' },
    bolts: { min: 0, max: 48, unit: 'count' },
    boltSize: { oneOf: METRIC_SIZES },
  },
  validate: (p) => {
    if (p.outer < p.pipe * 1.3)
      return `outer Ø ${p.outer} m leaves no room round a ${p.pipe} m pipe`;
    const hole = METRIC[p.boltSize].d + 0.002;
    if (p.pcd + hole > p.outer || p.pcd - hole < hubOf(p).rn * 2)
      return `a ${p.pcd} m bolt circle of ${p.boltSize} holes does not fit between the hub and the rim`;
    return undefined;
  },
  build(b, p) {
    const nut = b.mesh(hex_nut, { size: p.boltSize });
    return merge([flangeBody(p, b.lod), ...nutSeats(p).map((at) => place(nut, { at }))]);
  },
});

/** The same flange as a CAD program: holes up to LOD1, hub fillet and rim chamfer at LOD0. */
export function flangeSteps(p: FlangeParams): CadStep[] {
  const { rp, rn, top } = hubOf(p);
  const ro = p.outer / 2;
  const t = p.thickness;
  return [
    {
      op: 'revolve',
      id: 'body',
      profile: [
        [rp * 0.86, 0],
        [ro, 0],
        [ro, t],
        [rn, t],
        [rp, top],
        [rp * 0.86, top],
      ],
    },
    // EN 1092-1 holes: thread + 2 mm (M16 → 18 mm).
    {
      op: 'cylinder',
      id: 'hole',
      r: (METRIC[p.boltSize].d + 0.002) / 2,
      h: t * 3,
      at: [p.pcd / 2, 0, t / 2],
    },
    {
      op: 'pattern',
      id: 'holes',
      of: 'hole',
      polar: { count: p.bolts, start: boltAngle(0, p.bolts) },
    },
    { op: 'subtract', id: 'drilled', a: 'body', b: 'holes', upTo: 1 },
    // The cast hub runs into the plate on a radius (EN 1092-1 type 11: r ≈ 8 mm at DN100).
    {
      op: 'fillet',
      id: 'hub',
      of: 'drilled',
      edges: { by: 'circle', radius: rn, at: t },
      size: 0.008,
      upTo: 0,
    },
    {
      op: 'chamfer',
      id: 'flange',
      of: 'hub',
      edges: { by: 'circle', radius: ro },
      size: 0.002,
      upTo: 0,
    },
    // The raised gasket face is machined bright, the rest painted.
    { op: 'paint', of: 'flange', faces: { by: 'axis', axis: 'z', side: '-' }, strip: 'machined' },
  ];
}

const MACHINED = hex('#b8bcc0');

/**
 * Add the flange as an exact CAD solid `name` (cached `cad` output, else the lathe body) and its
 * nuts as `name_nut_<i>` (code-built, LOD0/1). `at` places the gasket face.
 */
export function cadFlange(
  ctx: BuildContext,
  name: string,
  overrides: Partial<FlangeParams> = {},
  at: Vec3 = [0, 0, 0],
): void {
  const p = flange.params(overrides);
  cadPart(ctx, {
    name,
    steps: flangeSteps(p),
    output: 'flange',
    maxTriangles: 20_000,
    base: { color: PAINT_GREEN, strip: 'steel_painted' },
    paint: { machined: { color: MACHINED, strip: 'steel_galvanised' } },
    fallback: (c) => flangeBody(p, c.lod),
    part: { at },
  });
  const nut = hex_nut.mesh({ size: p.boltSize }, ctx);
  if (nut.indices.length === 0) return;
  nutSeats(p).forEach((s, i) => {
    ctx.part(`${name}_nut_${i}`, nut, { at: [at[0] + s[0], at[1] + s[1], at[2] + s[2]] });
  });
}

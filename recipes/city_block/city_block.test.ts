// The block is the survey: every built footprint matches its OSM polygon (IoU ≥ 0.9, measured on
// the compiled mesh's top-down silhouette, not on the input), every tagged height holds ±5 %,
// neighbours never share a facade colour, and the instanced export validates.

import { describe, expect, it } from 'bun:test';
import {
  cellRect,
  cityPlan,
  cityWindows,
  createRng,
  DEFAULT_SHEET,
  dmath,
  type Mesh,
  ROAD_WIDTH,
  sheetFor,
  stripRect,
  type Vec2,
} from '@developerz.ai/ts23d';
import { sceneManifest, toInstancedGlb } from '@developerz.ai/ts23d/export';
import { compiled } from '@developerz.ai/ts23d/testing';
import { validateBytes } from 'gltf-validator';
import { drawnOut } from '../_lib/surface/drawn.ts';
import { STRIP_INSET } from '../_lib/terrain/strip-inset.ts';
import { STREET_SIZE } from '../_lib/trees/street.ts';
import { BUILDINGS, city_block, OSM, STYLE, scene } from './city_block.ts';
import { clearance } from './clearance.ts';
import { distToLine } from './edges.ts';
import {
  FAR_BRICK,
  FAR_STONE,
  FAR_WALL,
  FAR_WINDOWS,
  STREET_ASPHALT,
  stuccoFar,
} from './materials.ts';
import { plantTrees, VARIANTS } from './trees.ts';

const c0 = compiled(city_block, 0);
const part = (name: string): Mesh | null => c0.parts.find((p) => p.name === name)?.mesh ?? null;

const inPoly = (p: Vec2, ring: readonly Vec2[]): boolean => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i] ?? [0, 0];
    const b = ring[j] ?? [0, 0];
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      c = !c;
  }
  return c;
};

/** Top-down silhouette of a mesh vs a polygon, rasterised at 0.2 m. */
function silhouetteIoU(m: Mesh, ring: readonly Vec2[]): number {
  const P = m.positions;
  const tris: Vec2[][] = [];
  for (let t = 0; t < m.indices.length; t += 3)
    tris.push(
      [0, 1, 2].map((k) => {
        const i = m.indices[t + k] ?? 0;
        return [P[i * 3] ?? 0, P[i * 3 + 1] ?? 0] as Vec2;
      }),
    );
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  let [both, either] = [0, 0];
  for (let x = Math.min(...xs) - 1; x < Math.max(...xs) + 1; x += 0.2)
    for (let y = Math.min(...ys) - 1; y < Math.max(...ys) + 1; y += 0.2) {
      const built = tris.some((t) => inPoly([x, y], t));
      const src = inPoly([x, y], ring);
      if (built && src) both++;
      if (built || src) either++;
    }
  return either ? both / either : 0;
}

async function validate(glb: Uint8Array) {
  const sealed = Math.random;
  let s = 1;
  Math.random = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  try {
    return await validateBytes(glb);
  } finally {
    Math.random = sealed;
  }
}

describe('city_block from the pinned West Village extract', () => {
  it('the extract is the pinned one, credited ODbL', () => {
    expect(OSM.license).toBe('ODbL-1.0');
    expect(city_block.copyright).toContain('OpenStreetMap contributors');
    expect(BUILDINGS.length).toBeGreaterThan(30);
  });

  it('every footprint matches its OSM polygon: IoU ≥ 0.9 on the built silhouette', () => {
    const ious = BUILDINGS.map((b) => {
      const m = part(`b${b.id}`);
      return m ? silhouetteIoU(m, b.ring) : 0;
    });
    expect(Math.min(...ious)).toBeGreaterThanOrEqual(0.9);
  }, 120_000);

  it('every tagged height holds ±5 % (top of the roof band above the base)', () => {
    for (const b of BUILDINGS) {
      if (b.height === null) continue;
      const roof = c0.parts.find((p) => p.name === `b${b.id}_roof`);
      const P = roof?.mesh?.positions ?? new Float32Array();
      let top = 0;
      for (let i = 2; i < P.length; i += 3) top = Math.max(top, (P[i] ?? 0) + (roof?.at[2] ?? 0));
      expect(Math.abs(top - b.height) / b.height).toBeLessThan(0.05);
    }
  });

  it('keeps each cornice the same depth from LOD0 to LOD1 (no LOD-only draw shifts the rng)', () => {
    const c1 = compiled(city_block, 1);
    const plan = (m: Mesh | null | undefined): number[] => {
      const P = m?.positions ?? new Float32Array();
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < P.length; i += 3) {
        b[0] = Math.min(b[0] ?? 0, P[i] ?? 0);
        b[1] = Math.min(b[1] ?? 0, P[i + 1] ?? 0);
        b[2] = Math.max(b[2] ?? 0, P[i] ?? 0);
        b[3] = Math.max(b[3] ?? 0, P[i + 1] ?? 0);
      }
      return b;
    };
    const cornices = c0.parts.filter((p) => p.name.endsWith('_cornice'));
    expect(cornices.length).toBeGreaterThan(5);
    for (const near of cornices) {
      const far = c1.parts.find((p) => p.name === near.name);
      const [a, b] = [plan(near.mesh), plan(far?.mesh)];
      for (let k = 0; k < 4; k++) expect(b[k] ?? 0).toBeCloseTo(a[k] ?? 0, 3);
    }
  });

  it('far, every wall keeps its own colour (mean wear, not its blackened foot and top)', () => {
    const c2 = compiled(city_block, 2);
    const lum = (c: readonly number[]): number =>
      0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);
    let walls = 0;
    for (const p of cityPlan(BUILDINGS, STYLE)) {
      const C = c2.parts.find((q) => q.name === `b${p.id}`)?.mesh?.colors;
      if (!C?.length) continue;
      const mean = [0, 1, 2].map((k) => {
        let s = 0;
        for (let i = k; i < C.length; i += 3) s += C[i] ?? 0;
        return s / (C.length / 3);
      });
      // Stucco is laid on the plain strip far off, with its concrete's tone in the colour.
      const laid = STYLE.walls.indexOf(p.wall) === 5 ? stuccoFar(p.wall) : p.wall;
      expect(lum(mean) / lum(laid)).toBeGreaterThan(0.6);
      walls++;
    }
    expect(walls).toBeGreaterThan(30);
  });

  // LOD2 laid one 2.7 m band of brick over a wall of 15 m: upright planks (6.5 times drawn out).
  it('far, bricks lie level: no wall draws its strip out', () => {
    for (const { name, mesh } of compiled(city_block, 2).parts) {
      if (!mesh || !/^b\d+$/.test(name)) continue;
      const { area, share } = drawnOut(mesh, [FAR_BRICK, FAR_STONE, FAR_WALL, 'concrete']);
      if (area > 0) expect([name, share]).toEqual([name, 0]);
    }
  });

  // Of a bond's 36 courses in a strip's 32 rows only the upright joints were left: bricks on end.
  it('far, no wall shows upright joints', () => {
    const c = compiled(city_block, 2);
    const size = 1024;
    const { albedo } = sheetFor([c], { ...DEFAULT_SHEET, size });
    const row = (v: number): number => Math.floor(v * size);
    // Texel rows the walls sample, but for the painted windows.
    const windows = stripRect(FAR_WINDOWS);
    const rows = new Set<number>();
    for (const { name, mesh } of c.parts) {
      if (!mesh || !/^b\d+$/.test(name)) continue;
      for (let t = 0; t < mesh.indices.length; t += 3) {
        const vs = [0, 1, 2].map((k) => mesh.uvs[(mesh.indices[t + k] ?? 0) * 2 + 1] ?? 0);
        const [low, high] = [Math.min(...vs), Math.max(...vs)];
        // Walls run up their whole strip; roofs, bands and doors lie in a part of one.
        if (high - low < 0.7 / 64 || high - low > 1 / 64) continue;
        if (low >= windows.v0 && high <= windows.v1) continue;
        for (let y = row(low) + 1; y < row(high); y++) rows.add(y);
      }
    }
    expect(rows.size).toBeGreaterThan(8);
    for (const y of rows) {
      let step = 0;
      for (let x = 0; x + 1 < size; x++) {
        const [a = 0, b = 0] = [x, x + 1].map((i) => albedo[(y * size + i) * 4 + 1]);
        step += Math.abs(a - b) / 255 / size;
      }
      expect([y, step < 0.004]).toEqual([y, true]);
    }
  });

  // Stains up to 3.2 m long ran on from the wall over the panes of the window below, like torn paper.
  it('no sill stain hangs over a pane', () => {
    let stains = 0;
    for (const p of cityPlan(BUILDINGS, STYLE)) {
      const m = part(`b${p.id}_windows`);
      if (!m) continue;
      for (let v = 0; v < m.positions.length / 3; v++) {
        // Sashes are cells, above the strips; what else ends between a sill and a head is a stain.
        if ((m.uvs[v * 2 + 1] ?? 0) >= cellRect('window_sash').v0) continue;
        const storey = ((m.positions[v * 3 + 2] ?? 0) / p.floorHeight) % 1;
        expect([p.id, storey > 0.27 && storey < 0.81]).toEqual([p.id, false]);
        stains++;
      }
    }
    expect(stains).toBeGreaterThan(1000);
  });

  // A storey was one dark band from corner to corner, and tenements became offices.
  it('far, a storey shows as many windows as it has', () => {
    const { v0, v1 } = stripRect(FAR_WINDOWS);
    let all = 0;
    for (const p of cityPlan(BUILDINGS, STYLE)) {
      const m = compiled(city_block, 2).parts.find((q) => q.name === `b${p.id}_windows`)?.mesh;
      const slots = cityWindows(p);
      let painted = 0;
      for (let t = 0; m && t < m.indices.length; t += 6) {
        const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
        if (ids.some((v) => (m.uvs[v * 2 + 1] ?? 0) < v0 || (m.uvs[v * 2 + 1] ?? 0) > v1)) continue;
        const u = ids.map((v) => m.uvs[v * 2] ?? 0);
        // Eight to the strip.
        painted += (Math.max(...u) - Math.min(...u)) * 8;
      }
      // Those of the ground floor stand behind shopfronts, and a wall under 3 m stays bare.
      const upper = slots.filter((w) => w.at[2] > p.base + p.floorHeight).length;
      expect([p.id, painted > upper - 0.01, painted < slots.length + 0.01]).toEqual([
        p.id,
        true,
        true,
      ]);
      all += painted;
    }
    expect(all).toBeGreaterThan(1500);
  });

  it('two neighbours are never identical', () => {
    const plans = cityPlan(BUILDINGS, STYLE);
    const byId = new Map(plans.map((p) => [p.id, p]));
    let pairs = 0;
    for (const p of plans)
      for (const n of p.neighbours) {
        pairs++;
        expect(byId.get(n)?.wall).not.toEqual(p.wall);
      }
    expect(pairs).toBeGreaterThan(20);
  });

  it('the windows export as GPU instances that validate, counted by the manifest', async () => {
    const s = scene();
    const m = sceneManifest(s);
    expect(m.instances).toBeGreaterThan(500);
    expect(m.uniqueMeshes).toBe(1);
    const report = await validate(toInstancedGlb(s));
    const msgs = (report.issues as { messages: { severity: number; code: string }[] }).messages;
    expect(msgs.filter((x) => x.severity <= 1).map((x) => x.code)).toEqual([]);
  });
});

describe('street trees', () => {
  const plans = cityPlan(BUILDINGS, STYLE);
  const pts = plans.flatMap((p) => p.ring);
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const extent = [
    Math.min(...xs) - 4,
    Math.min(...ys) - 4,
    Math.max(...xs) + 4,
    Math.max(...ys) + 4,
  ] as const;
  const site = { rings: plans.map((p) => p.ring), extent, roads: OSM.roads };
  const planted = plantTrees(site, createRng(5));
  /** Every planted trunk of a compiled block, with the highest leaf within 2.5 m of it. */
  const standing = (lod: 0 | 1 | 2): { at: Vec2; top: number }[] => {
    const c = compiled(city_block, lod);
    const mesh = (name: string): Float32Array =>
      c.parts.find((p) => p.name === name)?.mesh?.positions ?? new Float32Array();
    const [wood, leaves] = [mesh('trees'), mesh('tree_leaves')];
    const trunks: Vec2[] = [];
    for (let i = 0; i < wood.length; i += 3) {
      if ((wood[i + 2] ?? 1) > 1e-4) continue;
      const p: Vec2 = [wood[i] ?? 0, wood[i + 1] ?? 0];
      if (!trunks.some((t) => dmath.hypot(t[0] - p[0], t[1] - p[1]) < 2)) trunks.push(p);
    }
    return trunks.map((at) => {
      let top = 0;
      for (let i = 0; i < leaves.length; i += 3)
        if (dmath.hypot((leaves[i] ?? 0) - at[0], (leaves[i + 1] ?? 0) - at[1]) < 2.5)
          top = Math.max(top, leaves[i + 2] ?? 0);
      return { at, top };
    });
  };

  it('stand clear of every wall, carriageway and each other', () => {
    expect(planted.length).toBeGreaterThan(40);
    for (const [k, t] of planted.entries()) {
      const p: Vec2 = [t.at.at[0], t.at.at[1]];
      const reach = STREET_SIZE.radius * (t.at.scale[0] ?? 1);
      for (const ring of site.rings)
        expect(distToLine(p, [...ring, ring[0] ?? p])).toBeGreaterThan(reach);
      for (const o of planted.slice(0, k))
        expect(dmath.hypot(o.at.at[0] - p[0], o.at.at[1] - p[1])).toBeGreaterThanOrEqual(5);
    }
  });

  // Failure first: measured at its corners, a limb could go right through a house or lie on a street.
  it('a limb counts where it passes, not only where it ends', () => {
    const limb = (...p: readonly (readonly [number, number, number])[]): Mesh =>
      ({ positions: new Float32Array(p.flat()), indices: Uint32Array.of(0, 1, 2) }) as Mesh;
    const house: readonly Vec2[] = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ];
    const street = [
      {
        line: [
          [10, -20],
          [10, 20],
        ] as const,
        half: 3,
      },
    ];
    const through = clearance(limb([-2, 1, 3], [6, 1, 3], [6, 1.2, 3]), [house], street);
    expect(through.deepest).toBeWithin(0.9, 1.3);
    // Past the corner, by less than the points a triangle is looked at in are apart.
    const nick = clearance(limb([-1, 0.96, 3], [0.96, -1, 3], [-1, -1, 3]), [house], []);
    expect(nick.deepest).toBe(0);
    const nicked = clearance(limb([-1, 1.03, 3], [1.03, -1, 3], [-1, -1, 3]), [house], []);
    expect(nicked.deepest).toBeGreaterThan(0);
    const post: readonly Vec2[] = [
      [0.02, 0.01],
      [0.03, 0.01],
      [0.03, 0.02],
      [0.02, 0.02],
    ];
    const under = clearance(limb([0, 0, 3], [0.08, 0, 3], [0, 0.05, 3]), [post], []);
    expect(under.deepest).toBeGreaterThan(0);
    const across = clearance(limb([6, 0, 4], [14, 0, 0.4], [6, 0.2, 4]), [], street);
    expect(across.over).toBe(1);
    expect(across.lowest).toBeWithin(0.8, 1);
    // At the kerb, x = 13, its edge is 1.99 m up; the nearest of points 10 cm apart was over 2 m.
    const dip = clearance(limb([6, 0, 3.74], [14, 0, 1.74], [6, 0.125, 3.74]), [], street);
    expect(dip.lowest).toBeCloseTo(1.99, 6);
    expect(clearance(limb([-2, 1, 3], [-1, 1, 3], [-1, 2, 3]), [house], street)).toEqual({
      deepest: 0,
      lowest: Infinity,
      over: 0,
    });
  });

  // The planting rule above never sees a crown: its limbs, its turn and what each LOD draws of it.
  it('as built, no limb is in a wall and nothing hangs low over a carriageway', () => {
    const roads = OSM.roads.flatMap((o) => {
      const width = ROAD_WIDTH[o.highway];
      return width ? [{ line: o.line, half: width / 2 }] : [];
    });
    for (const lod of [0, 1, 2] as const) {
      const { parts } = compiled(city_block, lod);
      let over = 0;
      for (const [name, inWall] of [
        ['trees', 0],
        // The clear margin of a leaf card may reach into the brick.
        ['tree_leaves', 0.3],
      ] as const) {
        const m = parts.find((p) => p.name === name)?.mesh;
        if (!m) throw new Error(`no part '${name}'`);
        const seen = clearance(m, site.rings, roads);
        expect(seen.deepest, `${name} in a wall, LOD${lod}`).toBeLessThanOrEqual(inWall);
        // Over the roof of a car.
        expect(seen.lowest, `${name} over a street, LOD${lod}`).toBeGreaterThan(2);
        over += seen.over;
      }
      // Street trees do reach over the kerb: the check has seen them there.
      expect(over).toBeGreaterThan(20);
    }
  }, 120_000);

  it('no two alike side by side: species, turn, size and green all vary', () => {
    expect(new Set(planted.map((t) => t.variant)).size).toBe(VARIANTS.length);
    expect(new Set(planted.map((t) => JSON.stringify([t.at.yaw, t.at.scale, t.green]))).size).toBe(
      planted.length,
    );
  });

  it('leaves are cut-out cards on limbs, not solid lumps', () => {
    for (const lod of [0, 1, 2] as const) {
      const leaves = compiled(city_block, lod).parts.find((p) => p.name === 'tree_leaves');
      expect(leaves?.surface).toBe('cutout');
      const cell = cellRect('foliage_birch');
      const V = leaves?.mesh?.uvs ?? new Float32Array();
      for (let i = 1; i < V.length; i += 2) expect(V[i] ?? 0).toBeGreaterThanOrEqual(cell.v0);
    }
  });

  // Failure first: LOD0 drew a side lobe's dice from the shared tree stream and LOD1 did not, so
  // every tree after the first lobed one changed height and crown between LOD0 and LOD1.
  it('every tree keeps its place and height at every LOD', () => {
    const apart = (a: Vec2, b: Vec2): number => dmath.hypot(a[0] - b[0], a[1] - b[1]);
    const near = standing(0);
    // Closer than this a taller neighbour's crown hangs over the trunk and would be measured instead.
    const clear = near.filter((t) => near.every((o) => o === t || apart(o.at, t.at) > 8));
    expect(near.length).toBeGreaterThan(40);
    expect(clear.length).toBeGreaterThan(30);
    for (const lod of [1, 2] as const) {
      const far = standing(lod);
      expect(far.length).toBe(near.length);
      for (const t of near) expect(far.some((o) => apart(o.at, t.at) < 0.7)).toBe(true);
      for (const t of clear) {
        const same = far.find((o) => apart(o.at, t.at) < 0.7);
        expect(Math.abs((same?.top ?? 0) - t.top)).toBeLessThan(1);
      }
    }
  });
});

describe('carriageways', () => {
  it('show the asphalt at one scale: no face draws a band out into a streak', () => {
    const m = part('streets');
    const r = stripRect(STREET_ASPHALT);
    if (!m) throw new Error('no streets');
    let faces = 0;
    let area = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const at = [0, 1, 2].map((k) => {
        const i = m.indices[t + k] ?? 0;
        return [
          m.positions[i * 3] ?? 0,
          m.positions[i * 3 + 1] ?? 0,
          m.uvs[i * 2 + 1] ?? 0,
          m.positions[i * 3 + 2] ?? 0,
        ] as const;
      });
      const [a, b, c] = at;
      // The tops lie 4 cm up; paint and kerbs stand higher, the bare edges below.
      if (!a || !b || !c || at.some((p) => Math.abs(p[3] - 0.04) > 1e-5)) continue;
      expect(at.every((p) => p[2] >= r.v0 && p[2] <= r.v1)).toBe(true);
      const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      area += det / 2;
      if (Math.abs(det) < 0.02) continue;
      const dv = ((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / det;
      const metres = Math.abs(((r.v1 - r.v0) * (1 - 2 * STRIP_INSET)) / dv);
      expect(metres).toBeGreaterThan(3.9);
      expect(metres).toBeLessThan(4.1);
      faces++;
    }
    expect(area).toBeGreaterThan(2400);
    expect(faces).toBeGreaterThan(50);
  });
});

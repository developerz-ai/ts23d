// The two loads on the finish demo's pallet, built here rather than from the parts kit so each can
// carry its own detail and LOD policy: a battened pine crate (plank faces with seams, lid boards,
// diagonal braces, nail heads) and a coopered oak cask (28 faceted staves in varied tones, a
// recessed head inside the chime, four iron hoops, a bung). Origin of each = base centre.

import {
  beam,
  box,
  cylinder,
  dmath,
  hex,
  lathe,
  type Mesh,
  merge,
  place,
  type Rng,
  stripRect,
  text,
  type Vec2,
} from '@developerz.ai/ts23d';
import { STRIP_INSET } from '../_lib/terrain/strip-inset.ts';
import { staved } from '../_lib/wood/long-boards.ts';

const PLANK = hex('#a8783f');
const BATTEN = hex('#7d5a34');
const CORE = hex('#2e2216');
const NAIL = hex('#55534f');
const BATTEN_FAR = hex('#4e3820');
const MUD = hex('#4a3d2f');
const STENCIL = hex('#2a2622');
// Seasoned cask oak: greyer and less saturated than fresh-sawn timber.
const OAK = hex('#a49d93');
/** The same oak on the staves' own strip, which is near white. */
const STAVE = hex('#8d6c49');
const HEAD = hex('#b6aea3');
const HOOP = hex('#c9c3bb');
const BUNG = hex('#6b4a2c');

type Lod = 0 | 1 | 2;
type Face = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';
const FACES: readonly Face[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];
/** A decal or a far quad keeps one face: 2 triangles. */
export const only = (face: Face): Face[] => FACES.filter((f) => f !== face);

/** Crate X × Y × Z: inner core, plank faces, edge battens, lid boards; braces LOD0/1, nails LOD0. */
export function crateMesh(lod: Lod, [X, Y, Z]: readonly [number, number, number]): Mesh {
  const w = 0.06; // batten width
  const bt = 0.02; // batten thickness, proud of the planks
  const t = 0.02; // plank thickness
  const gap = 0.005; // plank seam
  if (lod === 2) {
    // A box of the plank faces, the four corner battens (their faces inside the box left out) and
    // the top and bottom battens as quads, all a deep shade so the frame reads at distance.
    const out: Mesh[] = [
      box({
        size: [X - 2 * bt, Y - 2 * bt, Z - bt],
        color: PLANK,
        strip: 'wood',
        omit: ['bottom'],
      }),
    ];
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        out.push(
          box({
            size: [w, w, Z],
            at: [(sx * (X - w)) / 2, (sy * (Y - w)) / 2, 0],
            color: BATTEN_FAR,
            strip: 'wood',
            omit: ['bottom', sx > 0 ? 'back' : 'front', sy > 0 ? 'right' : 'left'],
          }),
        );
    for (const z of [0, Z - bt - w])
      for (const s of [-1, 1])
        out.push(
          box({
            size: [0.002, Y - 2 * w, w],
            at: [s * (X / 2 - bt + 0.001), 0, z],
            color: BATTEN_FAR,
            strip: 'wood',
            omit: only(s > 0 ? 'front' : 'back'),
          }),
          box({
            size: [X - 2 * w, 0.002, w],
            at: [0, s * (Y / 2 - bt + 0.001), z],
            color: BATTEN_FAR,
            strip: 'wood',
            omit: only(s > 0 ? 'left' : 'right'),
          }),
        );
    return merge(out);
  }
  const bev = lod === 0 ? 0.004 : 0;
  const out: Mesh[] = [
    box({
      size: [X - 2 * bt - 2 * t, Y - 2 * bt - 2 * t, Z - bt - 2 * t],
      at: [0, 0, t],
      color: CORE,
      strip: 'wood',
    }),
  ];
  // Three horizontal planks per face, seams 5 mm apart over the dark core.
  const ph = (Z - bt - 2 * gap) / 3;
  for (let i = 0; i < 3; i++) {
    const z = i * (ph + gap);
    for (const s of [-1, 1]) {
      out.push(
        box({
          size: [t, Y - 2 * bt - 2 * t, ph],
          at: [s * (X / 2 - bt - t / 2), 0, z],
          color: PLANK,
          strip: 'wood',
          bevel: bev,
        }),
        box({
          size: [X - 2 * bt, t, ph],
          at: [0, s * (Y / 2 - bt - t / 2), z],
          color: PLANK,
          strip: 'wood',
          bevel: bev,
        }),
      );
    }
  }
  // Lid: four boards across Y, flush with the top of the face planks.
  const lw = (X - 2 * bt - 3 * gap) / 4;
  for (let i = 0; i < 4; i++)
    out.push(
      box({
        size: [lw, Y - 2 * bt, t],
        at: [-(X / 2 - bt) + lw / 2 + i * (lw + gap), 0, Z - bt - t],
        color: PLANK,
        strip: 'wood',
        bevel: bev,
      }),
    );
  const bat = (size: [number, number, number], at: [number, number, number]): Mesh =>
    box({ size, at, color: BATTEN, strip: 'wood', bevel: bev });
  // Corner battens; the front one on +X −Y took a forklift knock: its top 9 cm split off and
  // hangs skewed out from the corner (still nailed at its foot).
  const knock = 0.09;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const at: [number, number, number] = [(sx * (X - w)) / 2, (sy * (Y - w)) / 2, 0];
      if (sx > 0 && sy < 0) {
        out.push(bat([w, w, Z - knock], at));
        const chunk = bat([w, w, knock - 0.004], [0, 0, 0]);
        out.push(
          place(chunk, {
            pitch: -0.12,
            roll: -0.09,
            at: [at[0], at[1], Z - knock - 0.01],
          }),
        );
      } else out.push(bat([w, w, Z], at));
    }
  for (const z of [0, Z - w])
    for (const s of [-1, 1]) {
      out.push(bat([bt, Y - 2 * w, w], [s * (X / 2 - bt / 2), 0, z]));
      out.push(bat([X - 2 * w, bt, w], [0, s * (Y / 2 - bt / 2), z]));
    }
  // Top rim battens around the lid.
  for (const s of [-1, 1]) {
    out.push(bat([X - 2 * w, w, bt], [0, s * (Y / 2 - bt - w / 2), Z - bt]));
  }
  // Diagonal braces on the two long faces (±Y) and the two ends (±X).
  for (const s of [-1, 1]) {
    out.push(
      beam({
        from: [-(X / 2 - w), s * (Y / 2 - bt / 2), w],
        to: [X / 2 - w, s * (Y / 2 - bt / 2), Z - w],
        width: w * 0.8,
        height: bt,
        up: [0, s, 0],
        color: BATTEN,
        strip: 'wood',
      }),
      beam({
        from: [s * (X / 2 - bt / 2), -(Y / 2 - w), w],
        to: [s * (X / 2 - bt / 2), Y / 2 - w, Z - w],
        width: w * 0.8,
        height: bt,
        up: [s, 0, 0],
        color: BATTEN,
        strip: 'wood',
      }),
    );
  }
  // Mud and damp splashed up the bottom batten and boards of every face, 1 mm proud, fading out
  // toward its top edge (its upper corners half-way back to the plank colour).
  const splash = (m: Mesh): Mesh => {
    const colors = new Float32Array(m.colors);
    for (let v = 0; v < colors.length / 3; v++)
      if ((m.positions[v * 3 + 2] ?? 0) > 0.05)
        for (let c = 0; c < 3; c++)
          colors[v * 3 + c] = 0.45 * (MUD[c] ?? 0) + 0.55 * (PLANK[c] ?? 0);
    return { ...m, colors };
  };
  for (const s of [-1, 1])
    out.push(
      splash(
        box({
          size: [0.001, Y - 2 * w, 0.14],
          at: [s * (X / 2 + 0.0005), 0, 0],
          color: MUD,
          strip: 'wood',
          omit: only(s > 0 ? 'front' : 'back'),
        }),
      ),
      splash(
        box({
          size: [X - 2 * w, 0.001, 0.14],
          at: [0, s * (Y / 2 + 0.0005), 0],
          color: MUD,
          strip: 'wood',
          omit: only(s > 0 ? 'left' : 'right'),
        }),
      ),
    );
  if (lod === 0) {
    // Stencilled handling mark on the long face the camera sees (−Y), above the brace.
    out.push(
      text('FRAGILE', {
        origin: [-X / 2 + w + 0.02, -(Y / 2 - bt + 0.0005), Z - w - 0.075],
        along: [1, 0, 0],
        up: [0, 0, 1],
        height: 0.045,
        maxWidth: X / 2 - 0.02,
        color: STENCIL,
        font: 'sans',
      }),
    );
    // Two nail heads where each horizontal batten crosses a corner batten.
    const nail = (at: [number, number, number], axis: 'x' | 'y'): Mesh =>
      cylinder({ radius: 0.005, length: 0.004, segments: 6, color: NAIL, at, axis });
    for (const z of [w / 2, Z - w / 2])
      for (const s of [-1, 1])
        for (const e of [-1, 1]) {
          // The knocked corner's top nails went with the split-off chunk.
          const top = z > Z / 2;
          if (!(top && s > 0 && e < 0))
            out.push(nail([s * (X / 2 + 0.001), e * (Y / 2 - w / 2), z], 'x'));
          if (!(top && s < 0 && e > 0))
            out.push(nail([e * (X / 2 - w / 2), s * (Y / 2 + 0.001), z], 'y'));
        }
  }
  return merge(out);
}

/** Oak cask: height h, head radius r, bilge radius rb; staves toned one by one with `rng`. */
export function caskMesh(lod: Lod, h: number, r: number, rb: number, rng: Rng): Mesh {
  const staves = [28, 16, 12][lod] ?? 12;
  const rows = [12, 6, 3][lod] ?? 3;
  const rAt = (z: number): number => r + (rb - r) * dmath.sin((Math.PI * z) / h);
  const chime = 0.012; // stave wall at the chime
  const croze = 0.025; // head recessed this far below the stave ends
  const side: Vec2[] = Array.from({ length: rows + 1 }, (_, i): Vec2 => {
    const z = (i / rows) * h;
    return [rAt(z), z];
  });
  // LOD2: the side and a top cap only (the bottom stands on the pallet, never seen).
  const profile: Vec2[] =
    lod === 2
      ? [...side, [0, h]]
      : [
          [0, croze],
          [r - chime, croze],
          [r - chime, 0],
          ...side,
          [r - chime, h],
          [r - chime, h - croze],
          [0, h - croze],
        ];
  const body = staved(
    lathe({
      profile,
      segments: staves,
      faceted: true,
      color: OAK,
      strip: 'oak',
      uv: 'metres',
    }),
    staves,
    (2 * Math.PI * rb) / staves,
  );
  // Each stave its own tone (oak varies board to board); heads a touch lighter.
  const colors = new Float32Array(body.colors);
  const tone = Array.from({ length: staves }, () => rng.range(0.72, 1.12));
  const triCount = body.indices.length / 3;
  for (let tIdx = 0; tIdx < triCount; tIdx++) {
    let cx = 0;
    let cy = 0;
    let z0 = Number.POSITIVE_INFINITY;
    let z1 = Number.NEGATIVE_INFINITY;
    for (let k = 0; k < 3; k++) {
      const v = body.indices[tIdx * 3 + k] ?? 0;
      cx += body.positions[v * 3] ?? 0;
      cy += body.positions[v * 3 + 1] ?? 0;
      const z = body.positions[v * 3 + 2] ?? 0;
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    // Flat in z: a head or a chime ring, not a stave.
    const head = z1 - z0 < 1e-6;
    const a = (dmath.atan2(cy, cx) + 2 * Math.PI) % (2 * Math.PI);
    const k = head ? 1 : (tone[Math.floor((a / (2 * Math.PI)) * staves) % staves] ?? 1);
    const base = head ? HEAD : STAVE;
    for (let c = 0; c < 3; c++) {
      const v = body.indices[tIdx * 3 + c] ?? 0;
      colors[v * 3] = base[0] * k;
      colors[v * 3 + 1] = base[1] * k;
      colors[v * 3 + 2] = base[2] * k;
    }
  }
  const out: Mesh[] = [headBoards({ ...body, colors })];
  // Iron hoops: two pairs, each a flat band driven onto the taper. Sized from the side the lathe
  // emits (straight between rows), not the smooth curve: a coarse body sits inside that curve.
  const rSide = (z: number): number => {
    const k = Math.min(rows - 1, Math.max(0, Math.floor((z / h) * rows)));
    const [r0, z0] = side[k] ?? [r, 0];
    const [r1, z1] = side[k + 1] ?? [r, h];
    return r0 + ((r1 - r0) * (z - z0)) / (z1 - z0);
  };
  // LOD2 keeps the two inner hoops (the ones that read at distance).
  for (const f of lod === 2 ? [0.24, 0.76] : [0.07, 0.24, 0.76, 0.93]) {
    const z = f * h;
    const ring: Vec2[] =
      lod === 2
        ? [
            [rSide(z - 0.022) + 0.003, z - 0.022],
            [rSide(z + 0.022) + 0.003, z + 0.022],
          ]
        : [
            [rSide(z - 0.024) - 0.002, z - 0.024],
            [rSide(z - 0.02) + 0.005, z - 0.02],
            [rSide(z + 0.02) + 0.005, z + 0.02],
            [rSide(z + 0.024) - 0.002, z + 0.024],
          ];
    out.push(
      lathe({ profile: ring, segments: staves, faceted: true, color: HOOP, strip: 'iron_rust' }),
    );
    // Two rivets close each hoop's lap joint, on the side facing the viewer (LOD0).
    if (lod === 0)
      for (const dx of [-0.014, 0.014])
        out.push(
          box({
            size: [0.012, 0.004, 0.012],
            at: [dx, -(rSide(z) + 0.0055), z - 0.006],
            color: NAIL,
            strip: 'iron',
          }),
        );
  }
  if (lod < 2)
    // The top head is four boards: three dark joints across it (along Y, the boards' grain).
    for (const x of [-0.25, 0, 0.25].map((f) => f * (r - chime) * 2)) {
      const chord = 2 * Math.sqrt((r - chime) * (r - chime) - x * x);
      out.push(
        box({
          size: [0.005, chord, 0.001],
          at: [x, 0, h - croze],
          color: [HEAD[0] * 0.4, HEAD[1] * 0.4, HEAD[2] * 0.4],
          strip: 'oak',
          omit: ['front', 'back', 'left', 'right', 'bottom'],
        }),
      );
    }
  if (lod < 2) {
    // The bung: an oak plug in the bilge stave, facing the viewer (−Y).
    out.push(
      cylinder({
        radius: 0.024,
        length: 0.02,
        segments: lod === 0 ? 10 : 6,
        color: BUNG,
        strip: 'oak',
        at: [0, -(rb + 0.002), h / 2],
        axis: 'y',
      }),
    );
  }
  return merge(out);
}

/**
 * The heads and chime rings (every triangle flat in z) mapped planar onto the oak strip: U along
 * the head boards (Y) at true metres, V across them (X) over the strip's painted interior, so a
 * 0.5 m head shows three or four straight boards. The lathe's U runs round the axis, which drew
 * the strip's grain as a swirl on the disc. Corners shared with a stave are split first.
 */
function headBoards(m: Mesh): Mesh {
  const r = stripRect('oak');
  const lo = Math.min(r.v0, r.v1);
  const hi = Math.max(r.v0, r.v1);
  const n = m.positions.length / 3;
  const z = (v: number): number => m.positions[v * 3 + 2] ?? 0;
  const flat = (t: number): boolean => {
    const zs = [0, 1, 2].map((k) => z(m.indices[t + k] ?? 0));
    return Math.max(...zs) - Math.min(...zs) < 1e-6;
  };
  // Which vertices flat and sloped triangles use; a vertex both use gets a copy for the flat one.
  const use = new Uint8Array(n);
  for (let t = 0; t < m.indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const v = m.indices[t + k] ?? 0;
      use[v] = (use[v] ?? 0) | (flat(t) ? 1 : 2);
    }
  const src: number[] = Array.from({ length: n }, (_, i) => i);
  const copy = new Int32Array(n).fill(-1);
  const indices = new Uint32Array(m.indices);
  for (let t = 0; t < indices.length; t += 3) {
    if (!flat(t)) continue;
    for (let k = 0; k < 3; k++) {
      const v = indices[t + k] ?? 0;
      if (use[v] !== 3) continue;
      if ((copy[v] ?? -1) < 0) {
        copy[v] = src.length;
        src.push(v);
      }
      indices[t + k] = copy[v] ?? v;
    }
  }
  const planar = new Uint8Array(src.length);
  for (let t = 0; t < indices.length; t += 3)
    if (flat(t)) for (let k = 0; k < 3; k++) planar[indices[t + k] ?? 0] = 1;
  const take = (a: Float32Array, w: number): Float32Array => {
    const out = new Float32Array(src.length * w);
    src.forEach((v, i) => {
      for (let k = 0; k < w; k++) out[i * w + k] = a[v * w + k] ?? 0;
    });
    return out;
  };
  const positions = take(m.positions, 3);
  const uvs = take(m.uvs, 2);
  const span = Math.max(1e-6, ...src.map((v) => Math.abs(m.positions[v * 3] ?? 0))) * 2;
  for (let i = 0; i < src.length; i++) {
    if (!planar[i]) continue;
    const x = positions[i * 3] ?? 0;
    const y = positions[i * 3 + 1] ?? 0;
    // Centred on a 0.64 m stretch of the strip with no butt joint across any of its boards.
    uvs[i * 2] = r.u0 + ((y + 1.1) / r.metres) * (r.u1 - r.u0);
    uvs[i * 2 + 1] = lo + (hi - lo) * (STRIP_INSET + (0.5 + x / span) * (1 - 2 * STRIP_INSET));
  }
  return {
    ...m,
    positions,
    normals: take(m.normals, 3),
    colors: take(m.colors, 3),
    uvs,
    indices,
  };
}

/** Where the bung sits, in the cask's frame: the wine weeps down from here. */
export const bungAt = (h: number, rb: number): [number, number, number] => [
  0,
  -(rb + 0.004),
  h / 2,
];

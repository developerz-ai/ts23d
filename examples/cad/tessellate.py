# One LOD of a CAD solid as a closed mesh, kernel-neutral: the backend meshes each B-rep face at the
# LOD's chord (mm) and angle (outward winding, per-face vertices); here every corner is welded to
# one position per 1 µm cell (faces share their boundary nodes exactly; ADR 018 asks ≤ 10 µm), so
# the shell closes by position, zero-area triangles left by the weld are dropped, normals are
# averaged inside each face only (crisp edges between faces), triangles are grouped by trim-sheet
# strip, and the largest distance from the triangles to their face's exact surface (centroid and
# edge midpoints, per face) is the LOD's measured chord deviation. Millimetres in, metres out.
WELD = 1e-3  # mm


def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def _mid(*ps):
    n = len(ps)
    return tuple(sum(p[k] for p in ps) / n for k in range(3))


def _deviation(dist, pts, tris):
    worst, seen = 0.0, set()
    for t in tris:
        samples = [_mid(*(pts[i] for i in t))]
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            e = (a, b) if a < b else (b, a)
            if e not in seen:
                seen.add(e)
                samples.append(_mid(pts[a], pts[b]))
        for p in samples:
            d = dist(p)
            if d is not None and d > worst:
                worst = d
    return worst


def lod_mesh(k, shape, strips, chord_m, angle):
    """→ (groups [(strip, positions m, normals, tris)], stats {triangles, vertices, deviation,
    volume}) for one LOD; `strips` is the per-face strip list (faces() order)."""
    meshed = k.mesh_faces(shape, chord_m * 1000.0, angle)
    faces = k.faces(shape)
    canon = {}
    groups = {}
    deviation = 0.0
    volume6 = 0.0
    tri_count = 0
    for (pts, tris), (face, _), strip in zip(meshed, faces, strips):
        if not tris:
            continue
        snapped = []
        for p in pts:
            key = (round(p[0] / WELD), round(p[1] / WELD), round(p[2] / WELD))
            snapped.append(canon.setdefault(key, (key, p))[0])
        live = [t for t in tris if len({snapped[t[0]], snapped[t[1]], snapped[t[2]]}) == 3]
        if not live:
            continue
        dist = k.projector(face)
        if dist is not None:
            deviation = max(deviation, _deviation(dist, pts, live))
        g = groups.setdefault(strip, {"pos": [], "acc": [], "tris": []})
        local = {}  # a face owns its vertices: normals stay crisp across face edges
        for t in live:
            corners = []
            for i in t:
                key = snapped[i]
                if key not in local:
                    local[key] = len(g["pos"])
                    g["pos"].append(canon[key][1])
                    g["acc"].append([0.0, 0.0, 0.0])
                corners.append(local[key])
            a, b, c = (g["pos"][j] for j in corners)
            n = _cross(_sub(b, a), _sub(c, a))
            volume6 += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) \
                + a[2] * (b[0] * c[1] - b[1] * c[0])
            for j in corners:
                acc = g["acc"][j]
                acc[0] += n[0]
                acc[1] += n[1]
                acc[2] += n[2]
            g["tris"].append(tuple(corners))
            tri_count += 1
    flip = volume6 < 0
    out = []
    for strip in sorted(groups, key=lambda s: (s is None, s or "")):
        g = groups[strip]
        normals = []
        for acc in g["acc"]:
            l = (acc[0] ** 2 + acc[1] ** 2 + acc[2] ** 2) ** 0.5 or 1.0
            s = -1.0 / l if flip else 1.0 / l
            normals.append((acc[0] * s, acc[1] * s, acc[2] * s))
        tris = [(t[0], t[2], t[1]) for t in g["tris"]] if flip else g["tris"]
        out.append((strip, [(p[0] / 1000.0, p[1] / 1000.0, p[2] / 1000.0) for p in g["pos"]],
                    normals, tris))
    stats = {
        "triangles": tri_count,
        "vertices": sum(len(g["pos"]) for g in groups.values()),
        "deviation": deviation / 1000.0,
        "volume": abs(volume6) / 6.0 / 1e9,
        "flipped": flip,
    }
    return out, stats

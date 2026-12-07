# The smallest glTF 2.0 binary writer the CAD job needs (pure Python, struct only): one node per LOD
# (`lod0`, `lod1`, `lod2`), each a mesh with one primitive per trim-sheet strip (POSITION, NORMAL,
# indices). The mesh's `extras.strips[k]` names primitive k's strip (null: no paint step coloured
# those faces). Positions arrive in ts23d's frame (metres, Z up, +X front) and are written in glTF's
# (Y up, +Z front): gltf (x, y, z) = ts23d (y, z, x), a rotation, so importGlb's defaults read it.
# A triangle with area that float32 storage flattens to none (a thin part far from the origin) is
# refused: the GLB would hold fewer faces than the report counts, and an open shell.
import json
import struct


def _pad(b: bytes, fill: bytes) -> bytes:
    return b + fill * ((4 - len(b) % 4) % 4)


def to_gltf(p):
    return (p[1], p[2], p[0])


def _area2(v, t):
    """4 × the squared area of triangle t over the flat xyz list v (zero: degenerate)."""
    a, b, c = (v[3 * i : 3 * i + 3] for i in t)
    u = [b[k] - a[k] for k in range(3)]
    w = [c[k] - a[k] for k in range(3)]
    n = (u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])
    return n[0] * n[0] + n[1] * n[1] + n[2] * n[2]


def _refuse_flattened(exact, stored, tris):
    lost = sum(1 for t in tris if _area2(exact, t) > 0 and _area2(stored, t) == 0)
    if lost:
        raise ValueError(
            f"{lost} of {len(tris)} triangles lose all area as float32 positions (a part too thin for "
            "its distance from the origin); fix: model the part near the origin and place it in the recipe"
        )


def write_glb(path, lods):
    """lods: [(name, [(strip, positions[(x,y,z)], normals[(x,y,z)], tris[(a,b,c)])...])...]."""
    blob = bytearray()
    views, accessors, meshes, nodes = [], [], [], []

    def view(data: bytes, target: int) -> int:
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target})
        blob.extend(data)
        return len(views) - 1

    def vec3(points, tris=None) -> int:
        flat = [c for p in points for c in to_gltf(p)]
        data = struct.pack(f"<{len(flat)}f", *flat)
        # min/max of the float32 values actually stored (glTF requires them for POSITION)
        stored = struct.unpack(f"<{len(flat)}f", data)
        if tris is not None:
            _refuse_flattened(flat, stored, tris)
        lo = [min(stored[k::3]) for k in range(3)]
        hi = [max(stored[k::3]) for k in range(3)]
        accessors.append({"bufferView": view(data, 34962), "componentType": 5126, "count": len(points),
                          "type": "VEC3", "min": lo, "max": hi})
        return len(accessors) - 1

    def index(tris) -> int:
        flat = [i for t in tris for i in t]
        data = struct.pack(f"<{len(flat)}I", *flat)
        accessors.append({"bufferView": view(data, 34963), "componentType": 5125, "count": len(flat),
                          "type": "SCALAR", "min": [min(flat)], "max": [max(flat)]})
        return len(accessors) - 1

    for name, groups in lods:
        prims, strips = [], []
        for strip, pos, nrm, tris in groups:
            p = vec3(pos, tris)
            n = vec3(nrm)
            del accessors[n]["min"], accessors[n]["max"]
            prims.append({"attributes": {"POSITION": p, "NORMAL": n}, "indices": index(tris), "mode": 4})
            strips.append(strip)
        meshes.append({"name": name, "primitives": prims, "extras": {"strips": strips}})
        nodes.append({"name": name, "mesh": len(meshes) - 1})
    doc = {
        "asset": {"version": "2.0", "generator": "ts23d examples/cad"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(_pad(bytes(blob), b"\0"))}],
    }
    js = _pad(json.dumps(doc, separators=(",", ":"), sort_keys=True).encode(), b" ")
    bin_ = _pad(bytes(blob), b"\0")
    total = 12 + 8 + len(js) + 8 + len(bin_)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        fh.write(struct.pack("<II", len(bin_), 0x004E4942) + bin_)

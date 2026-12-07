# build123d backend of the CAD job (OpenCascade through the OCP wheels): the kernel calls behind
# each `t3d-cad-steps/1` op, plus edge/face descriptions for cad_select.py, per-face tessellation
# and surface distance for tessellate.py. Everything is in millimetres (ts23d_cad_job.py scales the
# program): OCCT's tolerances are absolute in model units. Primitives are made along +Z at the
# origin; the job turns and moves them. Angles arrive in radians.
import math

import build123d as bd
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRepTools import BRepTools
from OCP.GeomAbs import GeomAbs_Circle, GeomAbs_Line, GeomAbs_Plane
from OCP.GeomAPI import GeomAPI_ProjectPointOnSurf
from OCP.gp import gp_Pnt
from OCP.IGESControl import IGESControl_Reader
from OCP.TopAbs import TopAbs_REVERSED
from OCP.TopLoc import TopLoc_Location

NAME = "build123d"
VERSION = bd.__version__


def kernel():
    try:
        from importlib.metadata import version

        ocp = version("cadquery-ocp-novtk")
    except Exception:  # noqa: BLE001 - another OCP wheel: the build123d version still keys the cache
        ocp = "unknown"
    return f"build123d {VERSION} (OCP {ocp})"


def _v(p):
    return bd.Vector(*p)


def _solid(shape):
    """A boolean of one solid comes back as a compound of one: unwrap it."""
    solids = shape.solids()
    return solids[0] if len(solids) == 1 else shape


def box(size):
    return bd.Solid.make_box(*size).moved(bd.Location(_v((-size[0] / 2, -size[1] / 2, -size[2] / 2))))


def cylinder(r, h):
    return bd.Solid.make_cylinder(r, h).moved(bd.Location(_v((0, 0, -h / 2))))


def cone(r0, r1, h):
    return bd.Solid.make_cone(r0, r1, h).moved(bd.Location(_v((0, 0, -h / 2))))


def sphere(r):
    return bd.Solid.make_sphere(r)


def torus(major, minor):
    return bd.Solid.make_torus(major, minor)


def _face(outline, holes=()):
    outer = bd.Wire.make_polygon([_v(p) for p in outline], close=True)
    inner = [bd.Wire.make_polygon([_v(p) for p in h], close=True) for h in holes]
    return bd.Face(outer, inner) if inner else bd.Face(outer)


def revolve(points, axis, angle):
    return _solid(bd.Solid.revolve(_face(points), math.degrees(angle), bd.Axis((0, 0, 0), axis)))


def extrude(outline, holes, depth):
    return bd.Solid.extrude(_face(outline, holes), (0, 0, depth))


def loft(sections):
    return bd.Solid.make_loft([bd.Wire.make_polygon([_v(p) for p in s], close=True) for s in sections])


def sweep(profile, path):
    wire = bd.Wire.make_polygon([_v(p) for p in path], close=False)
    return bd.Solid.sweep(_face(profile), wire, transition=bd.Transition.RIGHT)


def union(a, b):
    return _solid(a.fuse(b).clean())


def subtract(a, b):
    return _solid(a.cut(b).clean())


def intersect(a, b):
    return _solid(a.intersect(b).clean())


def fuse_all(shapes):
    return _solid(shapes[0].fuse(*shapes[1:]).clean()) if len(shapes) > 1 else shapes[0]


def rotate(shape, axis, angle):
    return shape.rotate(bd.Axis((0, 0, 0), axis), math.degrees(angle))


def translate(shape, v):
    return shape.moved(bd.Location(_v(v)))


def fillet(shape, edges, size):
    return _solid(shape.fillet(size, edges))


def chamfer(shape, edges, size):
    return _solid(shape.chamfer(size, None, edges))


def shell(shape, faces, thickness):
    return _solid(bd.offset(shape, amount=-thickness, openings=faces, kind=bd.Kind.ARC))


def import_file(path, ext):
    if ext == "step":
        return _solid(bd.import_step(path))
    if ext == "iges":
        reader = IGESControl_Reader()
        if reader.ReadFile(path) != 1:
            raise ValueError(f"could not read IGES {path}")
        reader.TransferRoots()
        return _solid(bd.Compound(reader.OneShape()))
    raise ValueError(f"build123d cannot import .{ext}: use the FreeCAD adapter for FCStd files")


def problem(shape):
    """Why `shape` is not a usable solid, or None."""
    if shape is None or shape.wrapped is None or shape.wrapped.IsNull():
        return "made no shape"
    if not shape.solids():
        return "made no solid (an empty boolean or an open sweep)"
    if not BRepCheck_Analyzer(shape.wrapped).IsValid():
        return "made an invalid solid (OCCT BRepCheck)"
    if shape.volume <= 0:
        return "made a solid with no volume"
    return None


def _xyz(p):
    return (p.X, p.Y, p.Z)


def edges(shape):
    out = []
    for e in shape.edges():
        c = BRepAdaptor_Curve(e.wrapped)
        info = {"kind": "other", "mass": _xyz(e.center(bd.CenterOf.MASS))}
        if c.GetType() == GeomAbs_Line:
            d = c.Line().Direction()
            info.update(kind="line", dir=(d.X(), d.Y(), d.Z()))
        elif c.GetType() == GeomAbs_Circle:
            circ = c.Circle()
            d, o = circ.Axis().Direction(), circ.Location()
            info.update(kind="circle", radius=circ.Radius(), normal=(d.X(), d.Y(), d.Z()),
                        centre=(o.X(), o.Y(), o.Z()))
        out.append((e, info))
    return out


def faces(shape):
    out = []
    for f in shape.faces():
        planar = f.geom_type == bd.GeomType.PLANE
        info = {"planar": planar, "mass": _xyz(f.center(bd.CenterOf.MASS))}
        if planar:
            info["normal"] = _xyz(f.normal_at())
        out.append((f, info))
    return out


def solid_info(shape):
    bb = shape.bounding_box()
    return {"solids": len(shape.solids()), "faces": len(shape.faces()), "edges": len(shape.edges()),
            "volume": shape.volume, "area": shape.area,
            "min": _xyz(bb.min), "max": _xyz(bb.max)}


def mesh_faces(shape, chord, angle):
    """Per face (faces() order): (points, triangles) wound outward. OCCT keeps a triangulation
    on the shape and reuses it, so drop it first or every LOD would be the first one."""
    BRepTools.Clean_s(shape.wrapped)
    BRepMesh_IncrementalMesh(shape.wrapped, chord, False, angle, False)
    out = []
    for f in shape.faces():
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(f.wrapped, loc)
        if tri is None:
            out.append(([], []))
            continue
        trsf = loc.Transformation()
        pts = []
        for i in range(1, tri.NbNodes() + 1):
            p = tri.Node(i).Transformed(trsf)
            pts.append((p.X(), p.Y(), p.Z()))
        flip = f.wrapped.Orientation() == TopAbs_REVERSED
        tris = []
        for i in range(1, tri.NbTriangles() + 1):
            a, b, c = tri.Triangle(i).Get()
            tris.append((a - 1, c - 1, b - 1) if flip else (a - 1, b - 1, c - 1))
        out.append((pts, tris))
    return out


def projector(face):
    """distance(point) from `face`'s surface (within its UV box), or None for a plane."""
    from OCP.BRepAdaptor import BRepAdaptor_Surface

    if BRepAdaptor_Surface(face.wrapped).GetType() == GeomAbs_Plane:
        return None
    surf = BRep_Tool.Surface_s(face.wrapped)
    u0, u1, v0, v1 = BRepTools.UVBounds_s(face.wrapped)
    proj = GeomAPI_ProjectPointOnSurf()
    proj.Init(surf, u0, u1, v0, v1)

    def distance(p):
        proj.Perform(gp_Pnt(*p))
        return proj.LowerDistance() if proj.NbPoints() > 0 else None

    return distance

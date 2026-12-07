# FreeCAD backend of the CAD job (`freecadcmd`, FreeCAD's Part and MeshPart modules, its own OCCT):
# the same functions as backend_build123d.py on the same program, plus FCStd import. Millimetres
# (FreeCAD's unit); angles arrive in radians. Shapes are moved by copy + rotate/translate, so every
# value stays immutable like build123d's. The mesh comes from MeshPart once per LOD with one
# segment per B-rep face (Segments=True), so the faces share their boundary nodes and stay apart.
import math

import FreeCAD
import MeshPart
import Part

V = FreeCAD.Vector
NAME = "freecad"
VERSION = ".".join(FreeCAD.Version()[:3])


def kernel():
    return f"FreeCAD {VERSION} (OCCT {Part.OCC_VERSION})"


def _solid(shape):
    return shape.Solids[0] if len(shape.Solids) == 1 else shape


def _wire(points, close=True):
    pts = [V(*p) for p in points]
    return Part.makePolygon(pts + pts[:1] if close else pts)


def _face(outline, holes=()):
    wires = [_wire(outline)] + [_wire(h) for h in holes]
    return Part.makeFace(wires, "Part::FaceMakerBullseye") if holes else Part.Face(wires[0])


def box(size):
    return Part.makeBox(size[0], size[1], size[2], V(-size[0] / 2, -size[1] / 2, -size[2] / 2))


def cylinder(r, h):
    return Part.makeCylinder(r, h, V(0, 0, -h / 2))


def cone(r0, r1, h):
    return Part.makeCone(r0, r1, h, V(0, 0, -h / 2))


def sphere(r):
    return Part.makeSphere(r)


def torus(major, minor):
    return Part.makeTorus(major, minor)


def revolve(points, axis, angle):
    return _solid(_face(points).revolve(V(0, 0, 0), V(*axis), math.degrees(angle)))


def extrude(outline, holes, depth):
    return _solid(_face(outline, holes).extrude(V(0, 0, depth)))


def loft(sections):
    return _solid(Part.makeLoft([_wire(s) for s in sections], True, False))


def sweep(profile, path):
    return _solid(_wire(path, close=False).makePipeShell([_wire(profile)], True, False, 1))


def union(a, b):
    return _solid(a.fuse(b).removeSplitter())


def subtract(a, b):
    return _solid(a.cut(b).removeSplitter())


def intersect(a, b):
    return _solid(a.common(b).removeSplitter())


def fuse_all(shapes):
    return _solid(shapes[0].multiFuse(shapes[1:]).removeSplitter()) if len(shapes) > 1 else shapes[0]


def rotate(shape, axis, angle):
    s = shape.copy()
    s.rotate(V(0, 0, 0), V(*axis), math.degrees(angle))
    return s


def translate(shape, v):
    s = shape.copy()
    s.translate(V(*v))
    return s


def fillet(shape, edges, size):
    return _solid(shape.makeFillet(size, edges))


def chamfer(shape, edges, size):
    return _solid(shape.makeChamfer(size, edges))


def shell(shape, faces, thickness):
    return _solid(shape.makeThickness(faces, -thickness, 1e-3))


def import_file(path, ext):
    if ext in ("step", "iges"):
        return _solid(Part.read(path))
    if ext == "fcstd":
        doc = FreeCAD.openDocument(path)
        try:
            # A top-level solid: nothing but plain groups (folders) holds it; a solid a feature or
            # body consumes is an intermediate step and stays out. A group is never a root itself
            # (FreeCAD 26 gives it a Shape: the compound of its members, counted once here).
            def group(o):
                return o.isDerivedFrom("App::DocumentObjectGroup")

            roots = [o.Shape for o in doc.Objects
                     if not group(o) and hasattr(o, "Shape") and o.Shape.Solids
                     and all(group(p) for p in o.InList)]
        finally:
            FreeCAD.closeDocument(doc.Name)
        if not roots:
            raise ValueError(f"{path} has no top-level solid")
        return fuse_all(roots)
    raise ValueError(f"FreeCAD cannot import .{ext}")


def problem(shape):
    if shape is None or shape.isNull():
        return "made no shape"
    if not shape.Solids:
        return "made no solid (an empty boolean or an open sweep)"
    if not shape.isValid():
        return "made an invalid solid (OCCT BRepCheck)"
    if shape.Volume <= 0:
        return "made a solid with no volume"
    return None


def _xyz(p):
    return (p.x, p.y, p.z)


def edges(shape):
    out = []
    for e in shape.Edges:
        info = {"kind": "other", "mass": _xyz(e.CenterOfMass)}
        c = e.Curve
        if isinstance(c, (Part.Line, Part.LineSegment)):
            d = e.Vertexes[-1].Point - e.Vertexes[0].Point
            info.update(kind="line", dir=_xyz(d.normalize()))
        elif isinstance(c, Part.Circle):
            info.update(kind="circle", radius=c.Radius, normal=_xyz(c.Axis), centre=_xyz(c.Center))
        out.append((e, info))
    return out


def faces(shape):
    out = []
    for f in shape.Faces:
        planar = isinstance(f.Surface, Part.Plane)
        info = {"planar": planar, "mass": _xyz(f.CenterOfMass)}
        if planar:
            u0, u1, v0, v1 = f.ParameterRange
            info["normal"] = _xyz(f.normalAt((u0 + u1) / 2, (v0 + v1) / 2))
        out.append((f, info))
    return out


def solid_info(shape):
    bb = shape.BoundBox
    return {"solids": len(shape.Solids), "faces": len(shape.Faces), "edges": len(shape.Edges),
            "volume": shape.Volume, "area": shape.Area,
            "min": (bb.XMin, bb.YMin, bb.ZMin), "max": (bb.XMax, bb.YMax, bb.ZMax)}


def mesh_faces(shape, chord, angle):
    """Per face (faces() order): (points, triangles) wound outward. A fresh copy carries no cached
    triangulation, so each LOD is meshed at its own tolerance."""
    s = shape.copy()
    m = MeshPart.meshFromShape(Shape=s, LinearDeflection=chord, AngularDeflection=angle,
                               Relative=False, Segments=True)
    if m.countSegments() != len(s.Faces):
        raise ValueError(f"MeshPart made {m.countSegments()} segments for {len(s.Faces)} faces")
    points, facets = m.Topology
    out = []
    for i in range(m.countSegments()):
        local, pts, tris = {}, [], []
        for fi in m.getSegment(i):
            tri = []
            for vi in facets[fi]:
                if vi not in local:
                    local[vi] = len(pts)
                    pts.append(_xyz(points[vi]))
                tri.append(local[vi])
            tris.append(tuple(tri))
        out.append((pts, tris))
    return out


def projector(face):
    """distance(point) from `face`'s surface, or None for a plane."""
    if isinstance(face.Surface, Part.Plane):
        return None
    surf = face.Surface

    def distance(p):
        u, v = surf.parameter(V(*p))
        return (surf.value(u, v) - V(*p)).Length

    return distance

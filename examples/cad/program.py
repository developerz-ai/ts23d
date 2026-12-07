# Runs a checked `t3d-cad-steps/1` program on a backend (backend_build123d.py, backend_freecad.py),
# kernel-neutral: millimetre scaling, `upTo` LOD gates, primitive orientation, placement, patterns,
# sweep frames and selectors live here so both kernels read the program the same way. The program
# was checked by ts23d (cad-steps.ts); a kernel failure raises StepError naming the step.
import math

from cad_select import AXES, edge_matches, face_matches, pick

MM = 1000.0
# Fields that are not lengths (everything else numeric is metres → millimetres).
NOT_LENGTH = {"angle", "start", "count", "rotate", "upTo"}
# The program rounds floats to 1e-6 (canonicalJson): a full turn arrives as round(2π, 6) exactly.
FULL_TURN = round(2 * math.pi, 6)  # rad
# Ops that, dropped at a LOD, pass their first solid on under their own id (cad-step-order.ts).
PASS_THROUGH = {"fillet", "chamfer", "shell", "union", "subtract", "intersect"}


class StepError(Exception):
    def __init__(self, step, op, message):
        super().__init__(message)
        self.step, self.op = step, op


def to_mm(v, key=None):
    if key in NOT_LENGTH:
        return v
    if isinstance(v, bool) or isinstance(v, str) or v is None:
        return v
    if isinstance(v, (int, float)):
        return v * MM
    if isinstance(v, list):
        return [to_mm(x) for x in v]
    if isinstance(v, dict):
        return {k: to_mm(x, k) for k, x in v.items()}
    return v


def applies(step, lod):
    return "upTo" not in step or lod <= step["upTo"]


def plan(steps, output, lod):
    """Indices of the steps to run at `lod` (only what the output needs) and id → built id."""
    alias, made_by = {}, {}
    for i, s in enumerate(steps):
        sid = s.get("id")
        if sid is None:
            continue
        if applies(s, lod):
            if "a" in s and alias.get(s["a"]) == alias.get(s["b"]):
                # ts23d refuses this too (cad-step-order.ts); a hand-written program may not.
                raise StepError(i, s["op"], f"takes '{alias.get(s['a'])}' twice at LOD{lod}: "
                                f"'{s['a']}' and '{s['b']}' are both it there")
            alias[sid], made_by[sid] = sid, i
        elif s["op"] in PASS_THROUGH:
            alias[sid] = alias.get(s.get("of", s.get("a")))
    need, todo = set(), [alias.get(output)]
    while todo:
        sid = todo.pop()
        if sid is None:
            raise StepError(None, "output", f"'{output}' is not built at LOD{lod}")
        if sid in need:
            continue
        need.add(sid)
        s = steps[made_by[sid]]
        todo.extend(alias.get(s[k]) for k in ("of", "a", "b") if k in s)
    return sorted(made_by[sid] for sid in need), alias


def _orient(k, shape, axis):
    """Turn a +Z-made primitive to run along `axis`."""
    if axis == "x":
        return k.rotate(shape, AXES["y"], math.pi / 2)
    if axis == "y":
        return k.rotate(shape, AXES["x"], -math.pi / 2)
    return shape


def _revolve_point(axis, r, h):
    # Radial direction: the next axis round (z → x, x → y, y → z).
    return {"z": (r, 0.0, h), "x": (h, r, 0.0), "y": (0.0, h, r)}[axis]


def _sweep_frame(path):
    a, b = path[0], path[1]
    d = [b[i] - a[i] for i in range(3)]
    n = math.sqrt(sum(c * c for c in d))
    d = [c / n for c in d]
    # x: the world axis least along d (first wins a tie), made perpendicular to d; y = d × x.
    ref = min((AXES["x"], AXES["y"], AXES["z"]), key=lambda e: abs(sum(e[i] * d[i] for i in range(3))))
    t = sum(ref[i] * d[i] for i in range(3))
    x = [ref[i] - t * d[i] for i in range(3)]
    n = math.sqrt(sum(c * c for c in x))
    x = [c / n for c in x]
    y = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]]
    return a, x, y


def _place(k, shape, rotate, at):
    for axis, angle in zip(("x", "y", "z"), rotate):
        if angle:
            shape = k.rotate(shape, AXES[axis], angle)
    return k.translate(shape, at) if any(at) else shape


def make(k, s, solids, files):
    op = s["op"]
    at = s.get("at", [0, 0, 0])
    if op == "box":
        return _place(k, k.box(s["size"]), (0, 0, 0), at)
    if op in ("cylinder", "cone", "torus"):
        base = (k.cylinder(s["r"], s["h"]) if op == "cylinder"
                else k.cone(s["r0"], s["r1"], s["h"]) if op == "cone"
                else k.torus(s["major"], s["minor"]))
        return _place(k, _orient(k, base, s["axis"]), (0, 0, 0), at)
    if op == "sphere":
        return _place(k, k.sphere(s["r"]), (0, 0, 0), at)
    if op == "revolve":
        pts = [_revolve_point(s["axis"], r, h) for r, h in s["profile"]]
        # 6.283185 (2π as sent) must close, not leave a 3 µm slit; 6.28318 is an opening.
        angle = 2 * math.pi if s["angle"] == FULL_TURN else s["angle"]
        return k.revolve(pts, AXES[s["axis"]], angle)
    if op == "extrude":
        flat = lambda poly: [(x, y, 0.0) for x, y in poly]  # noqa: E731
        return k.extrude(flat(s["profile"]), [flat(h) for h in s.get("holes", [])], s["depth"])
    if op == "loft":
        return k.loft([[(x, y, sec["z"]) for x, y in sec["profile"]] for sec in s["sections"]])
    if op == "sweep":
        o, x, y = _sweep_frame(s["path"])
        pts = [tuple(o[i] + u * x[i] + v * y[i] for i in range(3)) for u, v in s["profile"]]
        return k.sweep(pts, s["path"])
    if op in ("union", "subtract", "intersect"):
        return getattr(k, op)(solids[s["a"]], solids[s["b"]])
    if op == "pattern":
        base = solids[s["of"]]
        if "polar" in s:
            p = s["polar"]
            turn = 2 * math.pi / p["count"]
            copies = [k.rotate(base, AXES[p.get("axis", "z")], p.get("start", 0) + i * turn)
                      for i in range(p["count"])]
        else:
            step = s["linear"]["step"]
            copies = [k.translate(base, [c * i for c in step]) if i else base
                      for i in range(s["linear"]["count"])]
        return k.fuse_all(copies)
    if op in ("fillet", "chamfer"):
        edges = pick(k.edges(solids[s["of"]]), s["edges"], edge_matches, "edge")
        return getattr(k, op)(solids[s["of"]], edges, s["size"])
    if op == "shell":
        faces = pick(k.faces(solids[s["of"]]), s["faces"], face_matches, "face")
        return k.shell(solids[s["of"]], faces, s["thickness"])
    if op == "place":
        return _place(k, solids[s["of"]], s["rotate"], s["at"])
    if op == "import":
        name = files[s["file"]]
        return k.import_file(name, name.rsplit(".", 1)[-1].lower())
    raise ValueError(f"unknown op {op!r}")


def build(k, steps, output, lod, files):
    """The output solid at `lod` (millimetres)."""
    order, alias = plan(steps, output, lod)
    solids = {}
    for i in order:
        s = steps[i]
        # Only this step's references: a chain of N steps stays O(N), not O(N²).
        view = {s[k]: solids[alias[s[k]]] for k in ("of", "a", "b") if k in s}
        try:
            shape = make(k, s, view, files)
            why = k.problem(shape)
        except Exception as e:  # noqa: BLE001 - the kernel's own message is what the agent needs
            raise StepError(i, s["op"], f"{type(e).__name__}: {e} (kernel lengths in mm)") from e
        if why:
            raise StepError(i, s["op"], why)
        solids[s["id"]] = shape
    return solids[alias[output]]


def paints(k, steps, shape, lod):
    """Strip per face of `shape` (faces() order): the last paint step selecting it, else None."""
    faces = k.faces(shape)
    strips = [None] * len(faces)
    index = {id(h): n for n, (h, _) in enumerate(faces)}
    for i, s in enumerate(steps):
        if s["op"] != "paint" or not applies(s, lod):
            continue
        try:
            for h in pick(faces, s["faces"], face_matches, "face"):
                strips[index[id(h)]] = s["strip"]
        except Exception as e:  # noqa: BLE001
            raise StepError(i, "paint", str(e)) from e
    return strips

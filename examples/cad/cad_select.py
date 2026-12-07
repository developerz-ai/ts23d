# Edge and face selectors of the `t3d-cad-steps/1` program, kernel-neutral: each backend describes
# its edges and faces as plain dicts (below) and this module picks them, so build123d and FreeCAD
# select the same ones. Lengths are in the job's model units (millimetres) and match within EPS.
#   edge: {"kind": "line" | "circle" | "other", "dir": unit vec (line), "radius", "normal": unit
#          vec (circle axis), "centre" (circle), "mass": centre of mass}
#   face: {"planar": bool, "normal": outward unit vec (planar), "mass": centre of mass}
import json

EPS = 0.01  # mm = 1e-5 m, the program's length tolerance
PARALLEL = 1 - 1e-6
AXES = {"x": (1.0, 0.0, 0.0), "y": (0.0, 1.0, 0.0), "z": (0.0, 0.0, 1.0)}
SLOT = {"x": 0, "y": 1, "z": 2}


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def dist(a, b):
    return ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) ** 0.5


def edge_matches(sel, e):
    by = sel["by"]
    if by == "all":
        return True
    if by == "near":
        return dist(e["mass"], sel["point"]) <= sel["radius"] + EPS
    if by == "axis":
        return e["kind"] == "line" and abs(dot(e["dir"], AXES[sel["axis"]])) >= PARALLEL
    if by == "circle":
        axis = sel.get("axis", "z")
        if e["kind"] != "circle" or abs(e["radius"] - sel["radius"]) > EPS:
            return False
        if abs(dot(e["normal"], AXES[axis])) < PARALLEL:
            return False
        return "at" not in sel or abs(e["centre"][SLOT[axis]] - sel["at"]) <= EPS
    raise ValueError(f"unknown edge selector {by!r}")


def face_matches(sel, f):
    by = sel["by"]
    if by == "all":
        return True
    if by == "near":
        return dist(f["mass"], sel["point"]) <= sel["radius"] + EPS
    if by == "axis":
        if not f["planar"]:
            return False
        d = dot(f["normal"], AXES[sel["axis"]])
        side = sel.get("side")
        return d >= PARALLEL if side == "+" else d <= -PARALLEL if side == "-" else abs(d) >= PARALLEL
    raise ValueError(f"unknown face selector {by!r}")


def pick(items, sel, matches, what):
    """items: [(handle, info)] → the matching handles; none matching is the step's error."""
    out = [h for h, info in items if matches(sel, info)]
    if not out:
        raise ValueError(f"the {what} selector {json_of(sel)} matches no {what} (of {len(items)})")
    return out


def json_of(sel):
    return json.dumps(sel, sort_keys=True, separators=(",", ":"))

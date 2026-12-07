# ts23d CAD job (contract `t3d-cad/1`), spawned by src/neural/cad-adapter.ts (build123d, a Python
# with build123d installed) or freecad-adapter.ts (`freecadcmd`):
#   python ts23d_cad_job.py <job.json>
# job.json: {contract, backend: "build123d" | "freecad", program: <file of t3d-cad-steps/1 JSON>,
# files: {sha256: file} (import steps), output, tolerance: {lod0..2: {chord m, angle rad}}}, all
# files beside it. Per LOD it builds the output solid from the steps that apply there (`upTo`), in
# millimetres, tessellates it (tessellate.py) and writes out.glb (nodes lod0..2, metres, glTF frame)
# and, last, report.json (`t3d-cad-report/1`): {ok, kernel, outputs, lods: {lodN: {triangles,
# vertices, deviation (m), chord, angle, volume (m³), solid}}, error?: {step, op, message}}.
# Exit 0 when ok, 3 when the report says why not. No clocks, no randomness: same job, same bytes.
import json
import os
import sys
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from glb import write_glb  # noqa: E402
from program import StepError, build, paints, to_mm  # noqa: E402
from tessellate import lod_mesh  # noqa: E402

CONTRACT = "t3d-cad/1"
REPORT = "t3d-cad-report/1"
LODS = ("lod0", "lod1", "lod2")


def _round(v):
    if isinstance(v, float):
        return round(v, 12)
    if isinstance(v, (list, tuple)):
        return [_round(x) for x in v]
    if isinstance(v, dict):
        return {k: _round(x) for k, x in v.items()}
    return v


def run(job, work):
    if job.get("contract") != CONTRACT:
        raise ValueError(f"job contract is {job.get('contract')!r}, want {CONTRACT}")
    backend = job.get("backend")
    if backend == "build123d":
        import backend_build123d as k
    elif backend == "freecad":
        import backend_freecad as k
    else:
        raise ValueError(f"unknown backend {backend!r}")
    with open(os.path.join(work, job["program"]), encoding="utf-8") as fh:
        program = json.load(fh)
    steps = to_mm(program["steps"])
    files = {sha: os.path.join(work, name) for sha, name in job.get("files", {}).items()}
    report = {"kernel": k.kernel(), "lods": {}}
    lods = []
    for n, lod in enumerate(LODS):
        tol = job["tolerance"][lod]
        shape = build(k, steps, job["output"], n, files)
        groups, stats = lod_mesh(k, shape, paints(k, steps, shape, n), tol["chord"], tol["angle"])
        info = k.solid_info(shape)
        solid = {"solids": info["solids"], "faces": info["faces"], "edges": info["edges"],
                 "volume": info["volume"] / 1e9, "area": info["area"] / 1e6,
                 "min": [c / 1000 for c in info["min"]], "max": [c / 1000 for c in info["max"]]}
        report["lods"][lod] = {**stats, "chord": tol["chord"], "angle": tol["angle"], "solid": solid}
        lods.append((lod, groups))
    write_glb(os.path.join(work, "out.glb"), lods)
    report["outputs"] = ["out.glb"]
    return report


def main(argv):
    job_path = os.path.abspath(argv[-1] if len(argv) > 1 else "job.json")
    work = os.path.dirname(job_path)
    report = {"contract": REPORT, "ok": False}
    try:
        with open(job_path, encoding="utf-8") as fh:
            job = json.load(fh)
        report.update(run(job, work))
        report["ok"] = True
    except StepError as e:
        report["error"] = {"step": e.step, "op": e.op, "message": str(e)}
    except Exception as e:  # noqa: BLE001 - written to the report, the adapter raises it
        traceback.print_exc()
        report["error"] = {"step": None, "op": None, "message": f"{type(e).__name__}: {e}"}
    with open(os.path.join(work, "report.json"), "w", encoding="utf-8") as fh:
        json.dump(_round(report), fh, sort_keys=True, separators=(",", ":"))
    return 0 if report["ok"] else 3


if __name__ == "__main__":
    sys.exit(main(sys.argv))

"""What a type checker would say first about Python that nothing else in CI runs: every file compiles and
uses no name that it never defines, and every plug-in can be imported and constructed. The standard
library alone, so any python3 (3.11 on) runs it: `python3 -I check_sources.py [folder]`. One line per
problem, exit 1 on any. sources.test.ts runs it in the gate."""

from __future__ import annotations

import ast
import builtins
import os
import symtable
import sys
from collections.abc import Iterator
from pathlib import Path

HERE = Path(__file__).resolve().parent
GIVEN = {*dir(builtins), "__file__", "__annotations__", "__conditional_annotations__"}
SKIP = {".venv", "node_modules", "__pycache__"}


def _scopes(table: symtable.SymbolTable) -> Iterator[symtable.SymbolTable]:
    yield table
    for child in table.get_children():
        yield from _scopes(child)


def undefined(source: str, name: str) -> list[str]:
    """`file:line: name` for every global name that is read and that the file never binds."""
    compile(source, name, "exec")  # also finds what the parser lets through: a `return` in no function
    top = symtable.symtable(source, name, "exec")
    scopes = list(_scopes(top))
    known = GIVEN | {s.get_name() for s in top.get_symbols() if s.is_assigned() or s.is_imported()}
    known |= {s.get_name() for t in scopes for s in t.get_symbols() if s.is_declared_global() and s.is_assigned()}
    read = {s.get_name() for t in scopes for s in t.get_symbols() if s.is_referenced() and (t is top or s.is_global())}
    names = [n for n in ast.walk(ast.parse(source, name)) if isinstance(n, ast.Name)]
    # Annotations are strings here, which the symbol table does not look into.
    bound = known | {n.id for n in names if not isinstance(n.ctx, ast.Load)}
    bound |= {s.get_name() for t in scopes for s in t.get_symbols()}
    missing = {n for n in read if n not in known} | {n.id for n in names if n.id not in bound}
    return [f"{name}:{n.lineno}: '{n.id}' is not defined" for n in names if n.id in missing]


def unusable() -> list[str]:
    """Plug-ins that cannot be constructed, or not say whether they can run here."""
    sys.path.insert(0, str(HERE))  # `-I` leaves this folder out
    from registry import discover

    problems = []
    for name, cls in discover().items():
        try:
            cls({}).available()
        except Exception as e:  # noqa: BLE001 - each one is a line of the report
            problems.append(f"plug-in '{name}' cannot be constructed: {type(e).__name__}: {e}")
    return problems


def main() -> int:
    root = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE
    files = []
    for folder, below, names in os.walk(root):
        below[:] = sorted(set(below) - SKIP)  # not walked through: an environment has 100 000 files
        files += [Path(folder, n) for n in sorted(names) if n.endswith(".py")]
    problems = []
    for p in files:
        try:
            problems += undefined(p.read_text(encoding="utf-8"), str(p))
        except SyntaxError as e:
            problems.append(f"{p}:{e.lineno}: {e.msg}")
    problems += unusable()
    print("\n".join(problems) or f"{len(files)} files")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())

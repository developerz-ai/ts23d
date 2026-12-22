"""A program that a plug-in runs, settled once: the file that is asked for its version is the file that
does the job."""

from __future__ import annotations

import os
import re
import shutil
from pathlib import Path

from plugins import _proc
from plugins.base import PluginError


class Program:
    def __init__(self, exe: str | Path | None) -> None:
        """`exe`: a path (relative to where the server was started) or a name to look up in PATH."""
        found = shutil.which(str(exe)) if exe else None  # past files that cannot be executed
        self.path = os.path.abspath(found) if found else None  # a job runs in a directory of its own
        self.asked = str(exe)
        self._known: tuple[object, str] | None = None

    def version(self, args: list[str], pattern: re.Pattern[str]) -> str:
        """What it says it is, asked again only when another file is at its path. (A module upgraded
        inside the same Python is not seen here.)"""
        if self.path is None:
            raise PluginError(f"'{self.asked}' is not an executable")
        try:
            stats = [os.lstat(self.path), os.stat(self.path)]
        except OSError as e:
            raise PluginError(f"{self.path} is gone: {e}") from e
        file = [(s.st_dev, s.st_ino, s.st_size, s.st_ctime_ns) for s in stats]
        if self._known is None or self._known[0] != file:
            r = _proc.execute([self.path, *args], 120)
            m = pattern.search(f"{r.stdout}\n{r.stderr}")
            if not m:
                raise PluginError(f"{self.path} printed no version")
            self._known = (file, m[1].strip())
        return self._known[1]

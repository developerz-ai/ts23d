"""A program that a plug-in runs, settled when the server starts: the file that is asked for its version
is the file that does every job. Another file at its path is refused, also one that says the same
version: the result would be cached as the first one's."""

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
        self.path = str(Path(found).absolute()) if found else None  # a job runs in a directory of its own
        self.asked = str(exe)
        self._file = self._identity() if self.path else None
        self._version: str | None = None

    def _identity(self) -> object:
        try:
            stats = [os.lstat(str(self.path)), os.stat(str(self.path))]
        except OSError as e:
            raise PluginError(f"{self.path} is gone: {e}") from e
        return [(s.st_dev, s.st_ino, s.st_size, s.st_ctime_ns) for s in stats]

    def version(self, args: list[str], pattern: re.Pattern[str]) -> str:
        """What it says it is, asked once. (A module upgraded inside the same Python is not seen here.)"""
        if self.path is None:
            raise PluginError(f"'{self.asked}' is not an executable")
        if self._identity() != self._file:
            raise PluginError(f"{self.path} changed after this server started: restart the server, then run again")
        if self._version is None:
            r = _proc.execute([self.path, *args], 120)
            m = pattern.search(f"{r.stdout}\n{r.stderr}")
            if not m:
                raise PluginError(f"{self.path} printed no version")
            self._version = m[1].strip()
        return self._version

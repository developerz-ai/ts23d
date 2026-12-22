"""install.py downloads against a server that cuts replies short: a partial file is never installed."""

from __future__ import annotations

import hashlib
import http.server
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

import install

BODY = bytes(range(256)) * 400
SHA = hashlib.sha256(BODY).hexdigest()


class Handler(http.server.BaseHTTPRequestHandler):
    cut = 0  # replies still to be ended half way
    ranges: list[str | None] = []

    def do_GET(self) -> None:
        cls = type(self)
        wanted = self.headers.get("Range")
        cls.ranges.append(wanted)
        start = int(wanted.removeprefix("bytes=").rstrip("-")) if wanted else 0
        if start >= len(BODY):
            self.send_response(416)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        rest = BODY[start:]
        self.send_response(206 if wanted else 200)
        self.send_header("Content-Length", str(len(rest)))
        self.end_headers()
        if cls.cut:
            cls.cut -= 1
            rest = rest[: len(rest) // 2]
        self.wfile.write(rest)

    def log_message(self, *_: Any) -> None:
        pass


@pytest.fixture()
def url() -> Iterator[str]:
    Handler.cut, Handler.ranges = 0, []
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_port}/tool"
    srv.shutdown()
    srv.server_close()


def ctx(home: Path) -> install.Ctx:
    return install.Ctx(home, "uv", {}, home / "log")


def test_a_reply_cut_short_is_not_installed_and_the_rerun_resumes(url: str, tmp_path: Path) -> None:
    c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool"}
    Handler.cut = 1
    with pytest.raises(install.StepError, match="ended early"):
        install.download(c, step)
    assert not install.done(c, step)
    install.download(c, step)
    assert (tmp_path / "bin/tool").read_bytes() == BODY
    assert Handler.ranges == [None, f"bytes={len(BODY) // 2}-"]


def test_a_part_that_was_already_complete_is_used(url: str, tmp_path: Path) -> None:
    """Stopped between the last byte and the rename: the server has no more bytes to send (HTTP 416)."""
    c = ctx(tmp_path)
    step = {"id": "t", "kind": "download", "url": url, "sha256": SHA, "dest": "bin/tool"}
    (tmp_path / "dl/t").mkdir(parents=True)
    (tmp_path / "dl/t/file.part").write_bytes(BODY)
    install.download(c, step)
    assert (tmp_path / "bin/tool").read_bytes() == BODY


def test_an_unpinned_part_nobody_can_check_is_fetched_again(url: str, tmp_path: Path) -> None:
    c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool"}
    (tmp_path / "dl/t").mkdir(parents=True)
    (tmp_path / "dl/t/file.part").write_bytes(b"x" * (len(BODY) + 5))
    install.download(c, step)
    assert (tmp_path / "bin/tool").read_bytes() == BODY


def test_a_file_that_is_not_the_pinned_one_is_dropped(url: str, tmp_path: Path) -> None:
    c = ctx(tmp_path)
    step = {"id": "t", "kind": "download", "url": url, "sha256": "0" * 64, "dest": "bin/tool"}
    with pytest.raises(install.StepError, match="!= pinned"):
        install.download(c, step)
    assert not (tmp_path / "bin/tool").exists() and not (tmp_path / "dl/t/file.part").exists()


def test_stopped_while_the_file_is_put_in_place_it_does_not_count_as_installed(
    url: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool", "executable": True}

    def stopped(src: Path, dst: Path) -> None:
        Path(dst).write_bytes(BODY[:10])
        raise KeyboardInterrupt

    with monkeypatch.context() as m:
        m.setattr(install.shutil, "copyfile", stopped)
        with pytest.raises(KeyboardInterrupt):
            install.download(c, step)
    assert not install.done(c, step)
    install.download(c, step)
    assert (tmp_path / "bin/tool").stat().st_mode & 0o111

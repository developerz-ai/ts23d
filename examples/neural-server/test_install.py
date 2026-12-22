"""install.py downloads against a server that cuts replies short or changes the file meanwhile: a partial
or spliced file is never installed. Two setups at once take turns."""

from __future__ import annotations

import hashlib
import http.server
import subprocess
import sys
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

import install

BODY = bytes(range(256)) * 400
SHA = hashlib.sha256(BODY).hexdigest()


class Handler(http.server.BaseHTTPRequestHandler):
    body = BODY
    cut = 0  # replies still to be ended half way
    ranges: list[str | None] = []
    strong = True  # an ETag that names the exact bytes
    shift = 0  # a 206 that starts this many bytes after what was asked
    slice = 0  # a 206 of at most this many bytes
    delay = 0.0

    def do_GET(self) -> None:
        cls = type(self)
        wanted = self.headers.get("Range")
        cls.ranges.append(wanted)
        body = cls.body
        etag = '"%s"' % hashlib.sha256(body).hexdigest()[:16] if cls.strong else 'W/"any"'
        if self.headers.get("If-Range") not in (None, etag):
            wanted = None  # another file by now: all of it (RFC 9110 13.1.5)
        start = int(wanted.removeprefix("bytes=").rstrip("-")) if wanted else 0
        if start >= len(body):
            self.send_response(416)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        start += cls.shift if wanted else 0
        rest = body[start:][: cls.slice or None] if wanted else body
        self.send_response(206 if wanted else 200)
        self.send_header("ETag", etag)
        if wanted:
            self.send_header("Content-Range", f"bytes {start}-{start + len(rest) - 1}/{len(body)}")
        self.send_header("Content-Length", str(len(rest)))
        self.end_headers()
        if cls.cut:
            cls.cut -= 1
            rest = rest[: len(rest) // 2]
        time.sleep(cls.delay)
        self.wfile.write(rest)

    def log_message(self, *_: Any) -> None:
        pass


@pytest.fixture()
def url() -> Iterator[str]:
    Handler.body, Handler.cut, Handler.ranges, Handler.strong = BODY, 0, [], True
    Handler.shift, Handler.slice, Handler.delay = 0, 0, 0.0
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


def half(c: install.Ctx, step: dict[str, Any]) -> None:
    Handler.cut = 1
    with pytest.raises(install.StepError, match="ended early"):
        install.download(c, step)


def test_a_file_that_changed_while_the_download_was_stopped_is_not_spliced(url: str, tmp_path: Path) -> None:
    """Unpinned (NVIDIA publishes no sha256): nothing after the download would notice."""
    new = bytes(reversed(BODY))
    for strong in (True, False):  # a server whose ETag cannot tell versions apart is asked for all of it
        Handler.body, Handler.strong = BODY, strong
        name = f"tool-{strong}"
        c, step = ctx(tmp_path), {"id": name, "kind": "download", "url": url, "dest": name}
        half(c, step)
        Handler.body = new
        install.download(c, step)
        assert (tmp_path / name).read_bytes() == new


def test_a_reply_with_another_range_than_asked_starts_the_download_again(url: str, tmp_path: Path) -> None:
    c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool"}
    half(c, step)
    Handler.shift = 7
    install.download(c, step)
    assert (tmp_path / "bin/tool").read_bytes() == BODY


def test_a_reply_with_part_of_the_rest_is_not_the_end(url: str, tmp_path: Path) -> None:
    c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool"}
    half(c, step)
    Handler.slice = 1000
    with pytest.raises(install.StepError, match="bytes short"):
        install.download(c, step)
    assert not install.done(c, step)


def test_two_setups_at_once_take_turns(url: str, tmp_path: Path) -> None:
    profile = tmp_path / "p.toml"
    profile.write_text(
        '[profile]\nname = "p"\n[[step]]\nid = "t"\nkind = "download"\n'
        f'url = "{url}"\nsha256 = "{SHA}"\ndest = "bin/tool"\n'
    )
    Handler.delay = 1.0
    cmd = [sys.executable, install.__file__, "--profile", str(profile), "--home", str(tmp_path / "home")]
    runs = [subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) for _ in range(2)]
    ends = [(*r.communicate(timeout=60), r.returncode) for r in runs]
    assert [(err, code) for _, err, code in ends] == [("", 0), ("", 0)]
    assert (tmp_path / "home/bin/tool").read_bytes() == BODY
    assert Handler.ranges == [None]  # the second found it done
    assert sum("another t3d setup" in out for out, _, _ in ends) == 1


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

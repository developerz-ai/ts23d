"""install.py downloads against a server that cuts replies short or changes the file meanwhile: a partial
or spliced file is never installed. Two setups at once take turns."""

from __future__ import annotations

import hashlib
import http.server
import subprocess
import sys
import threading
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
    unasked = False  # answers 206, from byte 0, though no range was asked for
    etag: str | None = None  # the ETag of every file; default: one per content
    gate: threading.Event | None = None  # a reply waits for it
    moved: str | None = None  # where /tool redirects to
    later: str | None = None  # the ETag of a 206, when the file changed since `If-Range` was looked at

    def do_GET(self) -> None:
        cls = type(self)
        if cls.moved and self.path == "/tool":
            self.send_response(302)
            self.send_header("Location", cls.moved)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        wanted = self.headers.get("Range")
        cls.ranges.append(wanted)
        body = cls.body
        if self.path == "/other":
            body = bytes(reversed(body))
        etag = '"%s"' % hashlib.sha256(body).hexdigest()[:16] if cls.strong else 'W/"any"'
        etag = cls.etag or etag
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
        part = bool(wanted) or cls.unasked
        self.send_response(206 if part else 200)
        self.send_header("ETag", cls.later if part and cls.later else etag)
        if part:
            self.send_header("Content-Range", f"bytes {start}-{start + len(rest) - 1}/{len(body)}")
        self.send_header("Content-Length", str(len(rest)))
        self.end_headers()
        if cls.cut:
            cls.cut -= 1
            rest = rest[: len(rest) // 2]
        if cls.gate:
            cls.gate.wait(30)
        self.wfile.write(rest)

    def log_message(self, *_: Any) -> None:
        pass


@pytest.fixture()
def url() -> Iterator[str]:
    Handler.body, Handler.cut, Handler.ranges, Handler.strong = BODY, 0, [], True
    Handler.shift, Handler.slice, Handler.unasked = 0, 0, False
    Handler.etag, Handler.gate, Handler.moved, Handler.later = None, None, None, None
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


def test_a_part_of_another_url_is_not_gone_on_from(url: str, tmp_path: Path) -> None:
    """The profile moved the step to another file, and its server gives both the same ETag."""
    Handler.etag = '"v1"'
    c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool"}
    half(c, step)
    install.download(c, {**step, "url": url.replace("/tool", "/other")})
    assert (tmp_path / "bin/tool").read_bytes() == bytes(reversed(BODY))


def test_a_url_that_redirects_to_another_file_by_now_is_fetched_again(url: str, tmp_path: Path) -> None:
    """`latest` moved on, and the server gives both files the same ETag and size."""
    Handler.etag, Handler.moved = '"v1"', "/one"
    c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool"}
    half(c, step)
    Handler.moved = "/other"
    install.download(c, step)
    assert (tmp_path / "bin/tool").read_bytes() == bytes(reversed(BODY))


def test_a_part_that_came_with_another_etag_is_not_appended(url: str, tmp_path: Path) -> None:
    c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool"}
    half(c, step)
    Handler.later = '"another"'
    install.download(c, step)
    assert (tmp_path / "bin/tool").read_bytes() == BODY
    assert Handler.ranges[-1] is None  # all of it was asked for again


def test_a_signed_address_is_not_written_down(url: str, tmp_path: Path) -> None:
    Handler.etag, Handler.moved = '"v1"', "/one?sig=signed-value"
    c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool"}
    half(c, step)
    assert "signed-value" not in (tmp_path / "dl/t/file.from").read_text()
    install.download(c, step)
    assert Handler.ranges[-1] == f"bytes={len(BODY) // 2}-"


def test_an_error_and_the_note_never_hold_a_signed_address():
    url = "https://me:pw@cdn.example/a/tool.bin?X-Signature=abc"
    assert install._shown(url) == "https://cdn.example/…"
    assert install._shown("https://[::1/x") == "(not a URL)"
    plan = install.cmds(ctx(Path("/tmp")), {"id": "t", "kind": "download", "url": url, "dest": "x"})
    assert "X-Signature" not in str(plan) and "tool.bin" not in str(plan)
    e = install.urllib.error.URLError(OSError("cannot reach " + url))
    assert install._reason(e) == "OSError"
    assert "abc" not in install._digest(url)


def test_a_note_that_says_nothing_is_no_note(url: str, tmp_path: Path) -> None:
    for note in ("null", "[]", "{", '{"url": "%s", "etag": "x"}' % install._digest(url)):
        c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool"}
        half(c, step)
        (tmp_path / "dl/t/file.from").write_text(note)
        install.download(c, step)
        assert (tmp_path / "bin/tool").read_bytes() == BODY
        (tmp_path / "bin/tool").unlink()


def test_a_part_of_the_file_nobody_asked_for_is_not_appended(url: str, tmp_path: Path) -> None:
    Handler.strong = False  # so the part cannot be gone on from, and all of the file is asked for
    c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool"}
    half(c, step)
    Handler.unasked = True
    with pytest.raises(install.StepError, match="where all of it was asked for"):
        install.download(c, step)
    assert not install.done(c, step) and not (tmp_path / "dl/t/file.part").exists()
    Handler.unasked = False
    install.download(c, step)
    assert (tmp_path / "bin/tool").read_bytes() == BODY


def test_a_file_of_another_size_than_before_is_fetched_again(url: str, tmp_path: Path) -> None:
    Handler.etag = '"v1"'  # a server that keeps its ETag though the file grew
    c, step = ctx(tmp_path), {"id": "t", "kind": "download", "url": url, "dest": "bin/tool"}
    half(c, step)
    Handler.body = bytes(reversed(BODY)) + b"more"
    install.download(c, step)
    assert (tmp_path / "bin/tool").read_bytes() == Handler.body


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
    # The first download is held until the other setup says that it waits: which one comes first, and
    # how fast, does not matter then.
    gate = Handler.gate = threading.Event()
    cmd = [sys.executable, install.__file__, "--profile", str(profile), "--home", str(tmp_path / "home")]
    runs = [subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) for _ in range(2)]
    said: list[str] = []

    def read(r: subprocess.Popen[str]) -> None:
        for line in r.stdout or ():
            said.append(line)
            if "another t3d setup" in line:
                gate.set()

    readers = [threading.Thread(target=read, args=(r,)) for r in runs]
    for t in readers:
        t.start()
    for t in readers:
        t.join(60)
    assert [(r.wait(10), r.stderr and r.stderr.read()) for r in runs] == [(0, ""), (0, "")]
    assert (tmp_path / "home/bin/tool").read_bytes() == BODY
    assert Handler.ranges == [None]  # the second found it done
    assert sum("another t3d setup" in line for line in said) == 1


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

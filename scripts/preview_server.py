#!/usr/bin/env python3
"""Minimal local-only static preview server for I Don't Want to Train!

Binds strictly to 127.0.0.1, serves only built game assets (index.html, style.css,
dist/*), and sends Cache-Control: no-store so playtest reloads always pick up fresh builds.
"""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import argparse
import os

ROOT = Path(__file__).resolve().parent.parent
ALLOWED_EXACT = {"/", "/index.html", "/style.css", "/favicon.ico"}
ALLOWED_PREFIXES = ("/dist/", "/assets/")


class PreviewHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def _is_allowed(self, raw_path: str) -> bool:
        path = urlsplit(raw_path).path
        if ".." in path.split("/"):
            return False
        if path in ALLOWED_EXACT:
            return True
        return any(path.startswith(prefix) for prefix in ALLOWED_PREFIXES)

    def do_GET(self) -> None:
        if not self._is_allowed(self.path):
            self.send_error(404, "Not Found")
            return
        super().do_GET()

    def do_HEAD(self) -> None:
        if not self._is_allowed(self.path):
            self.send_error(404, "Not Found")
            return
        super().do_HEAD()

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()


def main() -> None:
    parser = argparse.ArgumentParser(description="Local preview server for IDWTT")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    os.chdir(ROOT)
    server = ThreadingHTTPServer((args.host, args.port), PreviewHandler)
    print(f"Serving IDWTT preview at http://{args.host}:{args.port}/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

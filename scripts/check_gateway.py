"""Exercise the access boundary with a disposable local HTTP Basic challenge.

Run after deployment. Uses a separate loopback port, a one-off test identity and
the deployed Caddy configuration, without changing the running origin or tunnel.
"""

import base64
import json
import secrets
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


def docker(*args, stdin=None):
    return subprocess.check_output(["docker", *args], input=stdin, text=True).strip()


def fetch(url, credential=None, post=False):
    request = Request(url, data=b"" if post else None)
    if credential:
        request.add_header("Authorization", "Basic " + credential)
    try:
        with urlopen(request, timeout=5) as response:
            return response.status, response.read()
    except HTTPError as error:
        return error.code, b""


def main():
    compose = (Path.home() / "agarisnap-prod/current/compose.yaml").resolve()
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "access.caddy"
        secret = secrets.token_hex(24)
        identity = base64.b64encode(("test:" + secret).encode()).decode()
        args = ["compose", "-p", "agarisnap", "-f", str(compose), "run", "--rm", "--no-deps"]
        hashed = docker(*args, "-T", "web", "caddy", "hash-password", stdin=secret + "\n")
        path.write_text("basic_auth {\n  test " + hashed + "\n}\n")
        container = docker(
            *args,
            "-d",
            "-p",
            "127.0.0.1::80",
            "-v",
            str(path) + ":/etc/caddy/access.caddy:ro",
            "web",
        )
        try:
            base = "http://" + docker("port", container, "80/tcp")
            assert base.startswith("http://127.0.0.1:")
            for _ in range(20):
                try:
                    if fetch(base + "/")[0] == 401:
                        break
                except URLError:
                    pass
                time.sleep(0.3)
            assert fetch(base + "/")[0] == 401
            assert fetch(base + "/api/recognize", post=True)[0] == 401
            assert fetch(base + "/", identity)[0] == 200
            status, payload = fetch(base + "/api/health", identity)
            assert status == 200 and json.loads(payload)["recognition_ready"]
            assert fetch(base + "/api/recognize", identity, True)[0] == 415
            assert fetch(base + "/api/recognize", post=True)[0] == 401
            print("Temporary Caddy challenge: login, denial and missing credentials OK")
        finally:
            docker("stop", container)


if __name__ == "__main__":
    main()

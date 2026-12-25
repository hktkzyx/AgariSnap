"""Exercise the access boundary with a disposable local HTTP Basic challenge.

Run after deployment. Uses a separate loopback port, a one-off test identity and
the deployed Caddy configuration, without changing the running origin or tunnel.
"""

import base64
import json
import os
import secrets
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


def docker(*args, stdin=None):
    return subprocess.check_output(["docker", *args], input=stdin, text=True).strip()


def fetch(url, credential=None, post=False, host=None):
    request = Request(url, data=b"" if post else None)
    if host:
        request.add_header("Host", host)
    if credential:
        request.add_header("Authorization", "Basic " + credential)
    try:
        with urlopen(request, timeout=5) as response:
            return response.status, response.read()
    except HTTPError as error:
        return error.code, b""


def check_pages_client(base, identity):
    origin = "https://test-client.example"
    headers = {"Authorization": "Basic " + identity, "Origin": origin}
    with urlopen(Request(base + "/api/health", headers=headers), timeout=5) as r:
        assert r.headers.get("Access-Control-Allow-Origin") == origin
        assert r.headers.get("Access-Control-Allow-Credentials") == "true"
    with urlopen(Request(base + "/", headers=headers), timeout=5) as r:
        assert "Access-Control-Allow-Origin" not in r.headers
    preflight = Request(base + "/api/feedback", headers=headers, method="OPTIONS")
    preflight.add_header("Access-Control-Request-Method", "POST")
    preflight.add_header("Access-Control-Request-Headers", "X-AgariSnap-Feedback")
    with urlopen(preflight, timeout=5) as r:
        assert r.status == 204
        assert r.headers.get("Access-Control-Allow-Origin") == origin
        assert r.headers.get("Access-Control-Allow-Headers") == "X-AgariSnap-Feedback"

    # Empty bodies only. A trusted form should reach media type validation (415).
    def post(path, request_headers, status):
        try:
            with urlopen(Request(base + path, data=b"", headers=request_headers), timeout=5):
                raise AssertionError("Empty form accepted")
        except HTTPError as error:
            assert error.code == status, error.code
            return error.headers

    cors = {**headers, "Sec-Fetch-Mode": "cors"}
    r = post("/api/recognize", cors, 415)
    assert r.get("AgariSnap-Feedback-Mode") == "trusted-origin"
    assert r.get("Access-Control-Expose-Headers") == "AgariSnap-Feedback-Mode"
    post("/api/feedback", cors, 415)
    post("/api/feedback", {"Origin": origin, "Sec-Fetch-Mode": "cors"}, 401)
    post("/api/feedback", {**cors, "Origin": origin + ".invalid"}, 403)
    post("/api/feedback", {**cors, "Sec-Fetch-Mode": "navigate"}, 403)
    post("/api/feedback", headers, 403)
    headers["Origin"] = origin + ".invalid"
    with urlopen(Request(base + "/api/health", headers=headers), timeout=5) as r:
        assert "Access-Control-Allow-Origin" not in r.headers
    print("Pages API: exact origin, authentication, fetch mode and feedback preflight OK")


def main():
    compose = (Path.home() / "agarisnap-prod/current/compose.yaml").resolve()
    # Simulate the Host forwarded by the tunnel, without sending credentials or photos.
    host = os.environ.get("AGARISNAP_TEST_HOST", "localhost")
    origin = "http://" + docker(
        "compose", "-p", "agarisnap", "-f", str(compose), "port", "web", "80"
    )
    assert origin.startswith("http://127.0.0.1:")
    assert fetch(origin + "/", host=host)[0] == 200
    status, health = fetch(origin + "/api/health", host=host)
    assert status == 200 and json.loads(health)["recognition_ready"]
    assert fetch(origin + "/api/recognize", post=True, host=host)[0] == 415
    assert fetch(origin + "/api/feedback", post=True, host=host)[0] == 403
    assert fetch(origin + "/api/feedback", host=host)[0] == 405
    assert fetch(origin + "/", host=host + ".invalid")[0] == 403
    assert fetch(origin + "/api/health", host="outside.invalid")[0] == 403
    print("Gateway accepts", host, "and rejects unrelated hosts")
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "access.caddy"
        secret = secrets.token_hex(24)
        identity = base64.b64encode(("test:" + secret).encode()).decode()
        args = ["compose", "-p", "agarisnap", "-f", str(compose), "run", "--rm", "--no-deps"]
        hashed = docker(*args, "-T", "web", "caddy", "hash-password", stdin=secret + "\n")
        path.write_text(
            "basic_auth {\n  test "
            + hashed
            + "\n}\nimport pages_client https://test-client.example\n"
        )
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
                except (URLError, ConnectionResetError):
                    # Docker may accept the connection before Caddy has bound its socket.
                    pass
                time.sleep(0.3)
            assert fetch(base + "/")[0] == 401
            assert fetch(base + "/api/recognize", post=True)[0] == 401
            assert fetch(base + "/api/feedback", post=True)[0] == 401
            assert fetch(base + "/", identity)[0] == 200
            status, payload = fetch(base + "/api/health", identity)
            assert status == 200 and json.loads(payload)["recognition_ready"]
            assert fetch(base + "/api/recognize", identity, True)[0] == 415
            check_pages_client(base, identity)
            assert fetch(base + "/api/feedback", identity, True)[0] == 403
            assert fetch(base + "/api/recognize", post=True)[0] == 401
            print("Temporary Caddy challenge: login, denial and missing credentials OK")
        finally:
            docker("stop", container)


if __name__ == "__main__":
    main()
